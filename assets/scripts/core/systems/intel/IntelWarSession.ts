/**
 * IntelWarSession — 情報戰接到遊戲的唯一入口（純邏輯，還沒有任何呼叫端）。
 *
 * 做四件事：決定這一場要不要開情報戰、組輸入、讓敵方 AI 出手並產生軍師提醒、戰後記下「看過的軍師」。
 * 「看過的軍師」目前只放記憶體（重開遊戲就忘）；之後要存檔時，換一個 SeenStrategistStore 實作，
 * 或用 snapshot() 寫出、createMemorySeenStrategistStore(紀錄) 讀回。開新局與讀檔時要 clear()。
 *
 * 呼叫端要給的智力一律是百分制；season 一律是累計季數（totalSeasonsElapsed），不是 1～4 的當季。
 * 回傳 status 'off' 時本模組不介入：不判定、不清掉待發動的場景戰法，由呼叫端照現有流程處理。
 * 回傳的 input 含敵方軍師智力，不可整包放進開戰參數、戰鬥紀錄或畫面資料。
 */
import { BattleTactic } from '../../../shared/CommonEnums';
import { resolveSceneGambit } from '../HallSceneGambit';
import { loadIntelWarTuning, type IntelWarTuning, type SchemeId } from './IntelWarConfig';
import {
    answerIntelWar, resolveIntelWar,
    type CounterResponse, type IntelWarAwaiting, type IntelWarCommand, type IntelWarInput, type IntelWarResolved, type IntelWarSide,
} from './IntelWar';
import { enemyAiWarning, loadEnemyAiTuning, resolveAgainstEnemyAi, type EnemyAiTuning, type OpponentRecord } from './EnemyGambitAi';
import type { StrategistWarning } from './StrategistWarning';
import type { WorldIntellect } from './IntelWarRates';
import type { BattlefieldView, SchemeBlock } from './SchemePicker';

/** 超過這麼多季沒交手就當沒看過（暫定） */
export const SEEN_STRATEGIST_SEASONS = 8;
/** 已通關少於這個數：整個情報戰關閉（暫定） */
export const NEWBIE_OFF_BELOW = 2;
/** 已通關少於這個數：敵方用謹慎性格（暫定） */
export const NEWBIE_CAUTIOUS_BELOW = 4;

export interface SeenStrategistRecord {
    /** null＝看過而且沒帶軍師 */
    readonly strategistInt: number | null;
    /** 寫入時的累計季數 */
    readonly season: number;
}

export interface SeenStrategistStore {
    read(enemyGeneralId: string, season: number): OpponentRecord;
    write(enemyGeneralId: string, record: SeenStrategistRecord): void;
    snapshot(): Record<string, SeenStrategistRecord>;
    clear(): void;
}

function assertSeason(season: number): void {
    if (!Number.isInteger(season) || season < 0) throw new Error(`[IntelWar] 累計季數不合法：${season}`);
}

function checkedRecord(record: SeenStrategistRecord): SeenStrategistRecord {
    const { strategistInt, season } = record;
    assertSeason(season);
    if (strategistInt !== null && !(Number.isFinite(strategistInt) && strategistInt >= 0)) {
        throw new Error(`[IntelWar] 軍師智力不合法：${strategistInt}`);
    }
    return { strategistInt, season };
}

export function createMemorySeenStrategistStore(initial: Readonly<Record<string, SeenStrategistRecord>> = {}): SeenStrategistStore {
    let records: Record<string, SeenStrategistRecord> = Object.create(null);
    const write = (id: string, record: SeenStrategistRecord): void => {
        if (!id) throw new Error('[IntelWar] 敵將 id 是空的');
        records[id] = checkedRecord(record);
    };
    for (const id of Object.keys(initial)) write(id, initial[id]);
    return {
        read(id, season) {
            assertSeason(season);
            const found = records[id];
            // 紀錄比現在還新（讀了舊檔卻沒清掉）也當沒看過
            if (!found || found.season > season || season - found.season > SEEN_STRATEGIST_SEASONS) return 'unseen';
            return { strategistInt: found.strategistInt };
        },
        write,
        snapshot() {
            const out: Record<string, SeenStrategistRecord> = {};
            for (const id of Object.keys(records).sort()) out[id] = { ...records[id] };
            return out;
        },
        clear() { records = Object.create(null); },
    };
}

export interface IntelWarGateInput {
    readonly tutorial: boolean;
    /** 進這一場之前已通關的關卡數 */
    readonly clearedBefore: number;
    /** 關卡設定的固定戰法；沒有或 normal 都算沒有 */
    readonly fixedTactic?: BattleTactic | null;
}

export type IntelWarOffReason = 'tutorial' | 'newbie' | 'fixed-tactic';

export function intelWarOffReason(gate: IntelWarGateInput): IntelWarOffReason | null {
    if (gate.tutorial) return 'tutorial';
    if (!Number.isInteger(gate.clearedBefore) || gate.clearedBefore < 0) throw new Error(`[IntelWar] 通關數不合法：${gate.clearedBefore}`);
    if (gate.clearedBefore < NEWBIE_OFF_BELOW) return 'newbie';
    if (gate.fixedTactic && gate.fixedTactic !== BattleTactic.Normal) return 'fixed-tactic';
    return null;
}

/** 「年-季-關卡」的固定種子（FNV-1a，32 位元）。同一季重打同一關會得到同一個值 */
export function intelWarSeedOf(season: number, encounterId: string): number {
    assertSeason(season);
    const text = `${season}|${encounterId}`;
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return hash;
}

export interface IntelWarSessionRequest extends IntelWarGateInput {
    /** 累計季數 */
    readonly season: number;
    readonly encounterId: string;
    /** 實際開戰的敵將 id */
    readonly enemyGeneralId: string;
    readonly world: WorldIntellect;
    /** ally＝玩家 */
    readonly field: BattlefieldView;
    readonly player: IntelWarSide;
    readonly enemy: IntelWarSide;
    /** 玩家待發動的場景戰法：併成指定的計。出征編制取消勾選（disarmed）時傳 null */
    readonly pendingScheme?: SchemeId | null;
    /** 'ask'＝識破敵計時停下來問玩家；還沒有畫面前用 'auto' */
    readonly playerResponse: 'auto' | 'ask';
    readonly enemyStyleId?: string;
}

export interface IntelWarReady {
    readonly status: 'ready';
    readonly input: IntelWarInput;
    readonly warning: StrategistWarning;
    readonly commands: Readonly<Record<'ally' | 'foe', IntelWarCommand>>;
    readonly outcome: IntelWarResolved | IntelWarAwaiting;
    /** 待發動的計這一場用不了時的原因（含現有的智力、情報門檻）；有值時 pending 要保留 */
    readonly pendingBlocked: SchemeBlock | 'int' | 'intel' | null;
    /** true＝待發動的計這次用掉了，呼叫端要清掉並存檔 */
    readonly consumePending: boolean;
}

export type PreparedIntelWar = IntelWarReady | { readonly status: 'off'; readonly reason: IntelWarOffReason };

/**
 * 開戰前算一次：軍師提醒和敵方指令讀同一份「看過的軍師」，兩邊不會不一致。
 * 呼叫端在開偵查面板之前呼叫，把結果留到組開戰參數時用。
 */
export function prepareIntelWar(
    request: IntelWarSessionRequest, store: SeenStrategistStore,
    tuning: IntelWarTuning = loadIntelWarTuning(), ai: EnemyAiTuning = loadEnemyAiTuning(),
): PreparedIntelWar {
    const reason = intelWarOffReason(request);
    if (reason) return { status: 'off', reason };
    const input: IntelWarInput = {
        seed: intelWarSeedOf(request.season, request.encounterId),
        world: request.world,
        field: request.field,
        ally: { ...request.player },
        foe: { ...request.enemy },
    };
    const observed = store.read(request.enemyGeneralId, request.season);
    const style = request.clearedBefore < NEWBIE_CAUTIOUS_BELOW ? 'cautious' : request.enemyStyleId;
    const mine = (scheme: SchemeId | 'none'): IntelWarCommand => ({ scheme, response: request.playerResponse });
    const run = (scheme: SchemeId | 'none') => resolveAgainstEnemyAi(input, 'foe', mine(scheme), observed, style, tuning, ai);

    const pending = request.pendingScheme ?? null;
    // 場景戰法原有的門檻照舊：主將智力或情報不到就不擲、保留到下一場（roll 給 0 只看有沒有被擋）
    const gate = pending ? resolveSceneGambit(pending, request.player.commanderInt, request.player.intel, 0) : null;
    let pendingBlocked: IntelWarReady['pendingBlocked'] = gate?.kind === 'blocked' ? gate.reason : null;
    let attempt = run(pendingBlocked ? 'none' : pending ?? 'none');
    if (attempt.outcome.status === 'rejected' && attempt.outcome.side === 'ally') {
        pendingBlocked = attempt.outcome.reason;
        attempt = run('none');
    }
    const outcome = attempt.outcome;
    if (outcome.status === 'rejected') throw new Error(`[IntelWar] 指令被拒：${outcome.side} ${outcome.reason}`);
    return {
        status: 'ready',
        input,
        warning: enemyAiWarning(input, 'foe', observed, style, tuning, ai),
        commands: attempt.commands,
        outcome,
        pendingBlocked,
        consumePending: pending !== null && pendingBlocked === null,
    };
}

/** 玩家回答破解或將計就計之後續算 */
export function answerPreparedIntelWar(prepared: IntelWarReady, response: CounterResponse, tuning: IntelWarTuning = loadIntelWarTuning()): IntelWarReady {
    if (prepared.outcome.status !== 'awaiting-response') throw new Error('[IntelWar] 這一場沒有在等回答');
    const next = answerIntelWar(prepared.input, prepared.commands, prepared.outcome, response, tuning);
    if (next.outcome.status === 'rejected') throw new Error(`[IntelWar] 指令被拒：${next.outcome.reason}`);
    return { ...prepared, commands: next.commands, outcome: next.outcome };
}

export interface SeenStrategistReport {
    readonly enemyGeneralId: string | null | undefined;
    /** 玩家這一場實際帶的軍師智力（名冊變動之前讀）；沒帶傳 null */
    readonly strategistInt: number | null;
    readonly season: number;
    readonly tutorial: boolean;
    readonly clearedBefore: number;
    /** 極速決戰：敵方沒看到 */
    readonly offBoard?: boolean;
}

/** 戰鬥結算時呼叫。固定戰法的關卡照記（敵方還是看到了）。回傳有沒有寫入 */
export function recordSeenStrategist(store: SeenStrategistStore, report: SeenStrategistReport): boolean {
    if (!report.enemyGeneralId || report.offBoard) return false;
    if (intelWarOffReason({ tutorial: report.tutorial, clearedBefore: report.clearedBefore }) !== null) return false;
    store.write(report.enemyGeneralId, { strategistInt: report.strategistInt, season: report.season });
    return true;
}
