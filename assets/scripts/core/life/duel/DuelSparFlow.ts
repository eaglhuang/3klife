/**
 * DuelSparFlow.ts — 玩家切磋的流程（選模式→選己方→結算→演出→結果），純邏輯，不依賴 cc（PROG-2-10231，?qduel=1）
 *
 * 畫面由 SparFlowView 注入：Cocos 端用 ui/kit 彈窗與 DuelStageView，測試用假 view。
 * 進行中狀態放在 SparFlowRunner（由畫面實例持有）；畫面銷毀時 reset()，舊流程的後續步驟全部失效、不再寫入。
 * 連按不重複：流程進行中再呼叫 run 會回 null。寫回：目前沒有寫回通道，結果只看勝負。
 */
import type { DuelMode } from '../../../shared/presentation/duel/DuelTypes';
import type { DuelQuotaPort } from './DuelInvite';
import type { GeneralStage } from '../../systems/GeneralStage';
import { settleSpar, type SparGeneral, type SparSettleOutcome } from './DuelSpar';

export interface SparCandidate {
    general: SparGeneral;
    name: string;
}

/** 演出要畫的兩人（武將 id 與顯示名）。 */
export interface SparPair {
    ownId: string;
    oppId: string;
    ownName: string;
    oppName: string;
}

export interface SparFlowView {
    /** null＝玩家取消 */
    pickMode(): Promise<DuelMode | null>;
    /** 回傳己方武將 id；null＝取消 */
    pickOwn(candidates: readonly SparCandidate[]): Promise<string | null>;
    /** 播完才呼叫 done（演出結束後釋放）；畫面被銷毀時也要呼叫 done */
    playStage(outcome: SparSettleOutcome, pair: SparPair, done: () => void): void;
    showText(text: string): Promise<void>;
}

/** 流程狀態：一個畫面實例一份。reset() 讓進行中的流程作廢（Promise 會以 null 結束）。 */
export class SparFlowRunner {
    private gen = 0;
    private active = false;

    get running(): boolean { return this.active; }

    /** 開始一輪；已有進行中的回 null（連按）。回傳這一輪的世代號。 */
    begin(): number | null {
        if (this.active) return null;
        this.active = true;
        return this.gen;
    }

    /** 這一輪是否仍有效（未被 reset）。 */
    isCurrent(g: number): boolean { return this.gen === g; }

    end(g: number): void {
        if (this.gen === g) this.active = false;
    }

    /** 畫面銷毀或離開時呼叫：作廢進行中的流程。 */
    reset(): void {
        this.gen += 1;
        this.active = false;
    }
}

export interface SparFlowDeps {
    view: SparFlowView;
    runner: SparFlowRunner;
    own: readonly SparCandidate[];
    opp: SparCandidate;
    quota: DuelQuotaPort;
    quarter: number;
    atArena: boolean;
    /** 對方對所選己方武將的友誼（0～100）→ 接受率 */
    affinityOf: (ownId: string) => number;
    seedFor: () => number;
    t: (key: string, ...args: string[]) => string;
    /** 切磋真的完成（有對戰結果、未被取消或重設）時呼叫一次，帶己方武將 id；拒絕、被擋、取消都不呼叫 */
    onCompleted?: (ownId: string) => void;
}

/** 名冊武將的最小欄位（GeneralConfig 結構相容）。 */
export interface SparSourceGeneral {
    id: string;
    name: string;
    str?: number;
    int?: number;
    age?: number;
    /** 家族登記為子嗣／養子女（呼叫端用 sparFamilyChild 從家族登記判定）；免傷 */
    isChild?: boolean;
}

/** 名冊武將 → 切磋候選：武力＝str、智力＝int（缺值給 50），階段由年齡推。 */
export function sparCandidateOf(g: SparSourceGeneral, deriveStage: (age: number) => GeneralStage): SparCandidate {
    return {
        name: g.name,
        general: {
            id: g.id,
            force: g.str ?? 50,
            intellect: g.int ?? 50,
            stage: g.age === undefined ? 'adult' : deriveStage(Math.max(0, g.age)),
            isChild: g.isChild === true,
        },
    };
}

/** 選將列表分頁：第 page 頁（從 0 起）的項目範圍與總頁數；page 會被夾回有效範圍。 */
export function sparPickPage(total: number, page: number, size: number): { from: number; to: number; pages: number; page: number } {
    const pages = Math.max(1, Math.ceil(total / size));
    const p = Math.min(pages - 1, Math.max(0, page));
    return { from: p * size, to: Math.min(total, (p + 1) * size), pages, page: p };
}

/** 切磋入口開關：正式環境（PREVIEW）＋網址 ?qduel=1 才開，預設關（與其他預覽開關同寫法）。 */
export function qDuelEnabled(isPreview: boolean, search: string | null | undefined): boolean {
    return isPreview === true && new URLSearchParams(search ?? '').get('qduel') === '1';
}

/** 寫回決定（純函式）：已結算的一場才寫；輕傷寫進任務服務的受傷期（休養 1 季，重傷 2 季）；主角、未成年、子嗣不寫傷。 */
export interface SparWriteBack {
    injure: { generalId: string; seasons: number } | null;
    friendship: boolean;
}

/** 切磋受傷要不要寫進存檔：使用者還沒同意，先關（關著時輸贏與好感照舊，只是不受傷） */
export const SPAR_INJURY_WRITE_ON: boolean = false;

export function sparWriteBack(o: SparSettleOutcome | null, injuryOn: boolean = SPAR_INJURY_WRITE_ON): SparWriteBack {
    if (!o || !o.started || !o.result) return { injure: null, friendship: false };
    if (!injuryOn || !o.injury || o.exempted) return { injure: null, friendship: true };
    return { injure: { generalId: o.injury.targetId, seasons: o.injury.level === 'severe' ? 2 : 1 }, friendship: true };
}

export function sparBlockKey(reason: string | undefined): string {
    return `life.qduel.block.${reason ?? 'capReached'}`;
}

/** 結果文字：只看勝負（沒有寫回通道，傷勢與好感不寫）。 */
export function sparResultText(o: SparSettleOutcome, own: SparCandidate, opp: SparCandidate, t: SparFlowDeps['t']): string {
    const rounds = String(o.result?.rounds ?? 0);
    const head = o.winner === 'a'
        ? t('life.qduel.result.win', own.name, rounds)
        : o.winner === 'b'
            ? t('life.qduel.result.win', opp.name, rounds)
            : t('life.qduel.result.draw', rounds);
    return `${head}\n${t('life.qduel.result.note')}`;
}

/** 切磋全流程。回傳結算結果；取消、連按或中途被 reset 回 null。 */
export async function runSparFlow(d: SparFlowDeps): Promise<SparSettleOutcome | null> {
    const g = d.runner.begin();
    if (g === null) return null;
    try {
        const mode = await d.view.pickMode();
        if (!d.runner.isCurrent(g) || !mode) return null;
        const ownId = await d.view.pickOwn(d.own);
        if (!d.runner.isCurrent(g) || !ownId) return null;
        const own = d.own.find((c) => c.general.id === ownId);
        if (!own) return null;
        const outcome = settleSpar(
            { own: own.general, opp: d.opp.general, mode, seed: d.seedFor(), quarter: d.quarter, atArena: d.atArena, affinity: d.affinityOf(own.general.id) },
            d.quota,
        );
        if (!outcome.started) {
            await d.view.showText(d.t(sparBlockKey(outcome.reason)));
            return d.runner.isCurrent(g) ? outcome : null;
        }
        const pair: SparPair = { ownId: own.general.id, oppId: d.opp.general.id, ownName: own.name, oppName: d.opp.name };
        await new Promise<void>((resolve) => d.view.playStage(outcome, pair, resolve));
        if (!d.runner.isCurrent(g)) return null;
        await d.view.showText(sparResultText(outcome, own, d.opp, d.t));
        const current = d.runner.isCurrent(g);
        if (current && outcome.result) d.onCompleted?.(own.general.id);
        return current ? outcome : null;
    } finally {
        d.runner.end(g);
    }
}
