// @spec-source → 俘虜處理系統（POW_Record、四選一處置）；PROG-2-12399「先選再按確定」新畫面
/**
 * PrisonerDisposalController — 戰後俘虜處置畫面（prisoner-disposal）的流程（純邏輯，不依賴 cc）
 *
 * 和舊的 PrisonerPopupController 差別只在操作方式：
 *   - 先點選一個處置（四選一），再按下方金色「確定」才真的執行；點選項不會立刻處置。
 *   - 開畫面預設選「勸降」（標「選這個」）；勸降失敗後選擇清空，不自動改選花錢那項，
 *     金鈕變成灰的「先選一個」，要玩家自己再挑。
 *   - 處置完顯示結果頁（加入／入獄／放走），再按「處置下一位」或「回大廳」。
 * 處置規則、機率、花費全部沿用 GameSession.resolvePrisoner／PrisonerOfWar，這裡不改任何數字。
 *
 * 所有 texts / actives / enabled 的 key 等於 prisoner-disposal-main(.portrait).json 的節點 id（測試會逐一比對）。
 * 文案走 i18n ID（ui.pow.disp.*），找不到譯文時用 fallback 中文。
 */
import { PRISONER_GIFT_AFFECTION } from '../../core/systems/PrisonerGift';
import { seasonFullGiftLine, seasonPartialGiftLine } from './SeasonGiftLines';
import { withSavesHeld } from '../../core/systems/SavesHeld';
import { rosterFactionDisplayName } from './FactionDisplay';
import { settleEpiphanyOffer } from './PrisonerEpiphanyAsk';
import { prisonerGiftFailLine, prisonerGiftLine, PRISONER_GIFT_GOLD, type PrisonerGiftResult } from '../../core/systems/PrisonerGift';
import type { MilitaryReserve } from '../../core/systems/MilitaryReserve';
import {
    powResultLine,
    prisonCapacityOf,
    type PendingPrisoner,
    type PowDecision,
    type PowResolution,
    type PrisonState,
} from '../../core/systems/PrisonerOfWar';
import { toPower } from '../../core/systems/StatLayers';

export type DisposalPhase = 'choose' | 'result';

export const DISPOSAL_OPTIONS: readonly PowDecision[] = ['persuade', 'recruit', 'imprison', 'release'];

/** 節點 id 後綴：persuade → Persuade */
const cap = (d: PowDecision): string => d.charAt(0).toUpperCase() + d.slice(1);

export interface PrisonerDisposalView {
    targetUid: string | null;
    phase: DisposalPhase;
    /** 目前選到的處置；沒選為 null */
    selected: PowDecision | null;
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export interface PrisonerDisposalDeps {
    session: {
        readonly prison: PrisonState;
        readonly military: MilitaryReserve;
        readonly territoryLevel?: number;
        resolvePrisoner(targetUid: string, decision: PowDecision, options?: { gold?: number; askEpiphany?: boolean }): Promise<(PowResolution & { epiphanyOffer?: { cost: number } }) | null>;
        giftPrisoner(targetUid: string, gold: number): Promise<PrisonerGiftResult | null>;
        /** 本季還能加多少好感（每季上限） */
        seasonFriendshipRoom?(targetUid: string): number;
        acceptReleaseEpiphany?(supplies: number): Promise<{ suppliesSpent: number } | null>;
    };
    wallet: {
        gold(): number;
        spendGold(amount: number): boolean;
    };
    /** 放走後的頓悟小卡：回 true＝按「學」；沒給就維持舊行為（直接頓悟扣款） */
    askEpiphany?: (offer: { cost: number; gold: number }) => Promise<boolean>;
    onEpiphanyNothing?: () => void;
    /** i18n 查詢（key, fallback, ...args）；沒給就直接用 fallback */
    translate?: (key: string, fallback: string, ...args: (string | number)[]) => string;
}

interface OptionState {
    enabled: boolean;
    /** 不能選的原因（寫在選項小字）；可選時為 null */
    blockedKey: string | null;
}

export class PrisonerDisposalController {
    /** 已提示過「這次只會加 N」的對象 */
    private _partialAsked: string | null = null;
    private _targetUid: string | null = null;
    private _phase: DisposalPhase = 'choose';
    private _selected: PowDecision | null = null;
    private _speech = '';
    private _result: { resolution: PowResolution; line: string } | null = null;

    /** 處置或送禮進行中：連按不能接著處置到下一位 */
    private _busy = false;
    /** 頓悟詢問還沒回答：先不處置下一位，免得前一個詢問被蓋掉 */
    private _asking = false;
    private _epiphany: Promise<void> = Promise.resolve();

    constructor(private readonly _deps: PrisonerDisposalDeps) {}

    /** 放走後的頓悟詢問與扣款完成（沒有提議時立即完成） */
    whenEpiphanySettled(): Promise<void> { return this._epiphany; }

    pending(): PendingPrisoner[] {
        return this._deps.session.prison.pending;
    }

    hasPending(): boolean {
        return this.pending().length > 0;
    }

    get phase(): DisposalPhase { return this._phase; }
    get selected(): PowDecision | null { return this._selected; }
    get targetUid(): string | null { return this._resolve()?.record.targetUid ?? null; }
    /** 結果頁「看看他」要開的武將 id（只有加入麾下才有） */
    get joinedGeneralId(): string | null {
        return this._phase === 'result' && this._result?.resolution.joined ? this._result.resolution.record.targetUid : null;
    }

    open(): void {
        this._phase = 'choose';
        this._result = null;
        this._speech = '';
        this._selected = this._defaultSelection();
    }

    /** 上一位／下一位（只在選擇頁；換人後預設選項重算） */
    cycle(step = 1): void {
        const list = this.pending();
        if (this._busy || list.length < 2 || this._phase !== 'choose') return;
        const current = list.findIndex((p) => p.record.targetUid === this.targetUid);
        const base = current < 0 ? 0 : current;
        this._targetUid = list[(((base + step) % list.length) + list.length) % list.length].record.targetUid;
        this._speech = '';
        this._selected = this._defaultSelection();
    }

    /** 點選一個處置；不能選的（錢不夠、監獄滿、勸降已失敗）忽略。只改選擇，不執行。 */
    select(decision: PowDecision): boolean {
        if (this._busy || this._phase !== 'choose') return false;
        const current = this._resolve();
        if (!current || !this._optionState(current, decision).enabled) return false;
        this._selected = decision;
        return true;
    }

    /**
     * 按「確定」：執行目前選到的處置。沒選回 null、不動作。
     * 勸降失敗：留在選擇頁、選擇清空（不代選花錢那項），說「寧死不降」。
     * 其他失敗（錢不夠等）：留在選擇頁、保留選擇，說明原因。
     * 成功：進結果頁。
     */
    async confirm(): Promise<PowResolution | null> {
        if (this._busy || this._asking) return null;
        this._busy = true;
        try {
            return await this._confirm();
        } finally {
            this._busy = false;
        }
    }

    private async _confirm(): Promise<PowResolution | null> {
        const current = this._resolve();
        if (this._phase !== 'choose' || !current || !this._selected) return null;
        const decision = this._selected;
        if (!this._optionState(current, decision).enabled) return null;
        // 效果和扣款寫在同一筆
        const resolution = await withSavesHeld(this._deps.session, async () => {
            const done = await this._deps.session.resolvePrisoner(current.record.targetUid, decision, { gold: this._deps.wallet.gold(), askEpiphany: !!this._deps.askEpiphany });
            if (done && done.goldSpent > 0) this._deps.wallet.spendGold(done.goldSpent);
            return done;
        });
        if (!resolution) return null;
        const line = powResultLine(resolution);
        if (resolution.ok) {
            this._phase = 'result';
            this._result = { resolution, line };
            this._selected = null;
            this._speech = line;
        } else {
            this._speech = line;
            this._selected = resolution.reasons.includes('PERSUADE_FAILED') ? null : decision;
        }
        // 先出放走結果再問要不要學：這裡不等玩家回答，否則整頁停在原畫面像卡死
        this._asking = !!resolution.epiphanyOffer;
        this._epiphany = settleEpiphanyOffer(this._deps, resolution.epiphanyOffer)
            .then(() => undefined, (error) => { console.warn('[PrisonerDisposal] 頓悟結算失敗', error); })
            .then(() => { this._asking = false; });
        return resolution;
    }

    /** 結果頁按「處置下一位」：還有待處置回 true 並回到選擇頁；沒有了回 false（呼叫端關畫面回大廳） */
    next(): boolean {
        this._result = null;
        this._phase = 'choose';
        this._speech = '';
        this._targetUid = null;
        this._selected = this._defaultSelection();
        return this.hasPending();
    }

    /** 對女俘虜送禮（沿用舊流程；黃金由這裡從錢包扣） */
    async gift(): Promise<PrisonerGiftResult | null> {
        if (this._busy) return null;
        this._busy = true;
        try {
            return await this._gift();
        } finally {
            this._busy = false;
        }
    }

    private async _gift(): Promise<PrisonerGiftResult | null> {
        const current = this._resolve();
        if (!current || this._phase !== 'choose') return null;
        const room = this._deps.session.seasonFriendshipRoom?.(current.record.targetUid) ?? PRISONER_GIFT_AFFECTION;
        if (room > 0 && room < PRISONER_GIFT_AFFECTION && this._partialAsked !== current.record.targetUid) {
            this._partialAsked = current.record.targetUid;
            this._speech = seasonPartialGiftLine(room);
            return null;
        }
        this._partialAsked = null;
        const result = await withSavesHeld(this._deps.session, async () => {
            const done = await this._deps.session.giftPrisoner(current.record.targetUid, this._deps.wallet.gold());
            if (done?.ok) this._deps.wallet.spendGold(done.goldSpent);
            return done;
        });
        if (!result) return null;
        if (result.ok) {
            this._speech = prisonerGiftLine(current.record.targetName, result.affectionGained);
        } else {
            this._speech = result.reason === 'SEASON_FULL' ? seasonFullGiftLine() : result.reason === 'GOLD_SHORT' ? this._t('prisonerDisposal.blocked.gold', '黃金不足') : prisonerGiftFailLine(current.record.targetName);
        }
        return result;
    }

    getView(): PrisonerDisposalView {
        const list = this.pending();
        const current = this._resolve();
        const prison = this._deps.session.prison;
        const military = this._deps.session.military;
        const slots = prisonCapacityOf(this._deps.session.territoryLevel ?? 1);
        const resultRecord = this._result?.resolution.record ?? null;
        const shown = current?.record ?? resultRecord;
        const position = current ? list.findIndex((p) => p.record.targetUid === current.record.targetUid) + 1 : 0;

        const texts: Record<string, string> = {
            dispTitle: this._t('prisonerDisposal.title', '戰後俘虜'),
            btnDispBackLabel: this._t('prisonerDisposal.back', '‹ 回大廳'),
            dispGold: this._t('prisonerDisposal.gold', '黃金 {0}', this._deps.wallet.gold()),
            dispTroops: this._t('prisonerDisposal.troops', '兵源 {0}', military.cityTroops),
            dispPager: list.length > 0 ? this._t('prisonerDisposal.pager', '第 {0} 位，共 {1} 位', Math.max(1, position), list.length) : '',
            dispPrison: this._t('prisonerDisposal.prison', '監獄 {0}／{1}', prison.prisoners.length, slots),
            dispEmptyHint: this._t('prisonerDisposal.empty', '目前沒有待處置的俘虜。'),
            dispName: shown?.targetName ?? '',
            dispMeta: '',
            dispSpeech: this._speech,
            btnDispGiftLabel: this._t('prisonerDisposal.gift', '送禮（{0} 金）', PRISONER_GIFT_GOLD),
            btnDispSecondaryLabel: '',
            btnDispPrimaryLabel: '',
            dispResultTitle: '',
            dispResultText: '',
        };
        const actives: Record<string, boolean> = {
            dispChoosePanel: false,
            dispResultPanel: false,
            dispEmptyHint: !current && !this._result,
            btnDispGift: false,
            btnDispSecondary: true,
        };
        const enabled: Record<string, boolean> = {
            btnDispBack: true,
            btnDispGift: false,
            btnDispSecondary: false,
            btnDispPrimary: false,
        };
        for (const d of DISPOSAL_OPTIONS) {
            texts[`opt${cap(d)}Title`] = '';
            texts[`opt${cap(d)}Sub`] = '';
            actives[`opt${cap(d)}Badge`] = false;
            actives[`opt${cap(d)}Sel`] = false;
            enabled[`btnOpt${cap(d)}`] = false;
        }

        if (this._phase === 'result' && this._result) {
            const res = this._result.resolution;
            actives.dispResultPanel = true;
            texts.dispResultTitle = this._resultTitle(res);
            texts.dispResultText = this._resultText(res);
            const more = this.hasPending();
            texts.btnDispPrimaryLabel = more ? this._t('prisonerDisposal.next_one', '處置下一位') : this._t('prisonerDisposal.done', '回大廳');
            enabled.btnDispPrimary = true;
            actives.btnDispSecondary = res.joined;
            enabled.btnDispSecondary = res.joined;
            texts.btnDispSecondaryLabel = this._t('prisonerDisposal.view', '看看{0}', res.record.targetName);
            return { targetUid: res.record.targetUid, phase: 'result', selected: null, texts, actives, enabled };
        }

        if (!current) {
            return { targetUid: null, phase: 'choose', selected: null, texts, actives, enabled };
        }

        const record = current.record;
        const target = current.target as { faction?: string; str?: number; lea?: number; gender?: string };
        texts.dispMeta = [target.faction ? rosterFactionDisplayName(target.faction) : '', typeof target.str === 'number' ? this._t('prisonerDisposal.str', '武力 {0}', toPower(target.str)) : '', typeof target.lea === 'number' ? this._t('prisonerDisposal.lea', '統率 {0}', toPower(target.lea)) : ''].filter(Boolean).join('  ');
        actives.dispChoosePanel = true;
        if (!this._speech) texts.dispSpeech = this._t('prisonerDisposal.ask', '這一仗抓到{0}。要怎麼處置？', record.targetName);

        const subs: Record<PowDecision, string> = {
            persuade: this._t('prisonerDisposal.sub.persuade', '成功 {0}%　失敗就不能再勸', record.options.persuadeRate),
            recruit: this._t('prisonerDisposal.sub.recruit', '黃金 {0}、城市兵源 {1}', record.options.recruitCost.gold, record.options.recruitCost.troops),
            imprison: this._t('prisonerDisposal.sub.imprison', '每季情報 {0}、資源 {1}', record.options.prisonYield.intel, record.options.prisonYield.resource),
            release: this._t('prisonerDisposal.sub.release', '名聲 +{0}', record.options.releaseFame),
        };
        const titles: Record<PowDecision, string> = {
            persuade: this._t('prisonerDisposal.opt.persuade', '勸降'),
            recruit: this._t('prisonerDisposal.opt.recruit', '花錢招募'),
            imprison: this._t('prisonerDisposal.opt.imprison', '關進監獄'),
            release: this._t('prisonerDisposal.opt.release', '放走'),
        };
        const confirmLabels: Record<PowDecision, string> = {
            persuade: this._t('prisonerDisposal.go.persuade', '就勸降'),
            recruit: this._t('prisonerDisposal.go.recruit', '就花錢招募'),
            imprison: this._t('prisonerDisposal.go.imprison', '就關進監獄'),
            release: this._t('prisonerDisposal.go.release', '就放走'),
        };
        for (const d of DISPOSAL_OPTIONS) {
            const st = this._optionState(current, d);
            texts[`opt${cap(d)}Title`] = titles[d];
            texts[`opt${cap(d)}Sub`] = st.blockedKey ? this._blockedText(st.blockedKey) : subs[d];
            enabled[`btnOpt${cap(d)}`] = st.enabled;
            const on = this._selected === d;
            actives[`opt${cap(d)}Sel`] = on;
            actives[`opt${cap(d)}Badge`] = on;
        }
        texts.optPersuadeBadge = texts.optRecruitBadge = texts.optImprisonBadge = texts.optReleaseBadge = this._t('prisonerDisposal.badge', '選這個');
        texts.btnDispSecondaryLabel = this._t('prisonerDisposal.next', '下一位 ›');
        enabled.btnDispSecondary = list.length > 1;
        actives.btnDispSecondary = list.length > 1;
        texts.btnDispPrimaryLabel = this._selected ? confirmLabels[this._selected] : this._t('prisonerDisposal.pick_one', '先選一個');
        enabled.btnDispPrimary = this._selected !== null;
        // 只有女俘虜有禮可送；勸降失敗後翻臉，不能再送
        actives.btnDispGift = target.gender === '女';
        enabled.btnDispGift = actives.btnDispGift && record.decision === null && this._deps.wallet.gold() >= PRISONER_GIFT_GOLD;
        return { targetUid: record.targetUid, phase: 'choose', selected: this._selected, texts, actives, enabled };
    }

    // ── 內部 ──────────────────────────────────────────────

    private _defaultSelection(): PowDecision | null {
        const current = this._resolve();
        return current && this._optionState(current, 'persuade').enabled ? 'persuade' : null;
    }

    private _optionState(p: PendingPrisoner, decision: PowDecision): OptionState {
        const record = p.record;
        const prison = this._deps.session.prison;
        const military = this._deps.session.military;
        const slots = prisonCapacityOf(this._deps.session.territoryLevel ?? 1);
        const persuadeFailed = record.decision === 'persuade';
        const open = record.decision === null || persuadeFailed;
        if (decision === 'persuade') {
            return persuadeFailed ? { enabled: false, blockedKey: 'persuade' } : { enabled: record.decision === null, blockedKey: null };
        }
        if (!open) return { enabled: false, blockedKey: null };
        if (decision === 'recruit') {
            if (this._deps.wallet.gold() < record.options.recruitCost.gold) return { enabled: false, blockedKey: 'gold' };
            if (military.cityTroops < record.options.recruitCost.troops) return { enabled: false, blockedKey: 'troops' };
        }
        if (decision === 'imprison' && prison.prisoners.length >= slots) return { enabled: false, blockedKey: 'full' };
        return { enabled: true, blockedKey: null };
    }

    private _blockedText(key: string): string {
        switch (key) {
            case 'persuade': return this._t('prisonerDisposal.blocked.persuade', '不肯投降，不能再勸了');
            case 'gold': return this._t('prisonerDisposal.blocked.gold', '黃金不足');
            case 'troops': return this._t('prisonerDisposal.blocked.troops', '城市兵源不足');
            default: return this._t('prisonerDisposal.blocked.full', '監獄已滿');
        }
    }

    private _resultTitle(res: PowResolution): string {
        const name = res.record.targetName;
        if (res.joined) return this._t('prisonerDisposal.res.joined', '{0}加入了', name);
        if (res.imprisoned) return this._t('prisonerDisposal.res.imprisoned', '{0}關進監獄了', name);
        return this._t('prisonerDisposal.res.released', '{0}走了', name);
    }

    private _resultText(res: PowResolution): string {
        if (res.joined) return this._t('prisonerDisposal.res.joined_sub', '已經放進武將名冊，可以出征。');
        if (res.imprisoned) return this._t('prisonerDisposal.res.imprisoned_sub', '每季會帶來情報和資源。');
        return this._t('prisonerDisposal.res.released_sub', '名聲 +{0}。', res.fameGained);
    }

    private _t(key: string, fallback: string, ...args: (string | number)[]): string {
        const base = this._deps.translate ? this._deps.translate(key, fallback, ...args) : fallback;
        return base.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
    }

    private _resolve(): PendingPrisoner | null {
        const list = this.pending();
        if (list.length === 0) return null;
        const found = list.find((p) => p.record.targetUid === this._targetUid);
        if (found) return found;
        this._targetUid = list[0].record.targetUid;
        return list[0];
    }
}
