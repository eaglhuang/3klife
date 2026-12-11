// @spec-source → 學府培育受傷與負面狀態提示（flow 總覽 38 號：操練扭傷，PM 提案數值，待校準）
/**
 * AcademyInjury — 學府受傷（扭傷）的純邏輯（不依賴 cc）。
 *
 * - 操練時由呼叫端擲骰（0～1，走確定性亂數），命中 triggerPct 就扭傷，持續 durationTurns 回合。
 * - 受傷期間：訓練失敗率加 failBonusPct（百分點）；指定屬性（growthStat）成長乘 growthMulPct%。
 * - 保健室歇息：本回合不訓練並立即痊癒（restClearsInjury）。硬撐則不呼叫本模組的歇息函式。
 * - 與「通用負面狀態」（negativeStatuses，療養只清情緒類）分開存放：療養不處理受傷。
 *
 * 只做判定與數值結算，回傳新物件，不修改傳入的 state；不接畫面、不改 AcademyTrainingEngine。
 * 數值全在 assets/resources/data/academy-injury.json。
 */
import injuryJson from '../../../../resources/data/academy-injury.json';
import { ACADEMY_STAT_KEYS, type AcademyInjuryState, type AcademyStatKey } from './AcademyTypes';

export interface AcademyInjuryRules {
    schemaVersion: number;
    sprain: {
        triggerPct: number;
        durationTurns: number;
        failBonusPct: number;
        growthStat: AcademyStatKey;
        growthMulPct: number;
    };
    restClearsInjury: boolean;
}

/** 受傷數值，來自 academy-injury.json。 */
export const ACADEMY_INJURY_RULES: AcademyInjuryRules = injuryJson as unknown as AcademyInjuryRules;

export type { AcademyInjuryState } from './AcademyTypes';

export interface InjuryRollResult {
    readonly state: AcademyInjuryState;
    /** 這次擲骰是否新造成受傷（已受傷時不會重複計） */
    readonly injuredNow: boolean;
}

export interface InjuryRestResult {
    readonly ok: boolean;
    readonly state: AcademyInjuryState;
    /** 歇息後本回合不訓練（ok 為 false 時一律 false） */
    readonly trainingSkipped: boolean;
    readonly cured: boolean;
    readonly reason?: 'not-injured' | 'rest-disabled';
}

export interface InjuryTickResult {
    readonly state: AcademyInjuryState;
    /** 本回合結束時傷勢痊癒 */
    readonly healed: boolean;
}

/** 建立無傷狀態。 */
export function createInjury(): AcademyInjuryState {
    return { kind: 'none', turnsLeft: 0 };
}

/** 讀取快照欄位：缺值、非物件或無法辨識時視為無傷（舊存檔不補傷）。 */
export function readAcademyInjury(raw: unknown): AcademyInjuryState {
    if (!raw || typeof raw !== 'object') return createInjury();
    const r = raw as { kind?: unknown; turnsLeft?: unknown };
    if (r.kind !== 'sprain') return createInjury();
    const left = typeof r.turnsLeft === 'number' && Number.isInteger(r.turnsLeft) && r.turnsLeft > 0 ? r.turnsLeft : 0;
    if (left === 0) return createInjury();
    return { kind: 'sprain', turnsLeft: left };
}

/** 目前是否受傷。 */
export function isInjured(state: AcademyInjuryState): boolean {
    return state.kind !== 'none' && state.turnsLeft > 0;
}

/**
 * 操練擲骰：roll 為呼叫端給的 0～1 亂數（不是 0～100）。已受傷時不重複扭傷。
 * roll < triggerPct/100 即扭傷。roll 非有限數或超出 0～1 時丟錯，避免靜默判錯。
 */
export function rollSprain(state: AcademyInjuryState, roll: number): InjuryRollResult {
    if (!Number.isFinite(roll) || roll < 0 || roll >= 1) {
        throw new RangeError(`受傷擲骰必須在 [0, 1) 之間，收到 ${roll}`);
    }
    if (isInjured(state)) return { state, injuredNow: false };
    const hit = roll < ACADEMY_INJURY_RULES.sprain.triggerPct / 100;
    if (!hit) return { state, injuredNow: false };
    return { state: { kind: 'sprain', turnsLeft: ACADEMY_INJURY_RULES.sprain.durationTurns }, injuredNow: true };
}

/** 受傷造成的訓練失敗率加成（百分點）；無傷為 0。 */
export function injuryFailBonusPct(state: AcademyInjuryState): number {
    return isInjured(state) ? ACADEMY_INJURY_RULES.sprain.failBonusPct : 0;
}

/** 指定屬性的成長倍率（百分比，100 = 不變）；只有受傷且是 growthStat 時才打折。 */
export function injuryGrowthMulPct(state: AcademyInjuryState, stat: AcademyStatKey): number {
    if (!isInjured(state)) return 100;
    if (!ACADEMY_STAT_KEYS.includes(stat)) return 100;
    return stat === ACADEMY_INJURY_RULES.sprain.growthStat ? ACADEMY_INJURY_RULES.sprain.growthMulPct : 100;
}

/**
 * 保健室歇息：本回合不訓練；若規則允許即刻痊癒。沒有傷勢時回 ok:false，狀態不變。
 */
export function restAtInfirmary(state: AcademyInjuryState): InjuryRestResult {
    if (!isInjured(state)) {
        return { ok: false, state, trainingSkipped: false, cured: false, reason: 'not-injured' };
    }
    if (!ACADEMY_INJURY_RULES.restClearsInjury) {
        return { ok: false, state, trainingSkipped: false, cured: false, reason: 'rest-disabled' };
    }
    return { ok: true, state: createInjury(), trainingSkipped: true, cured: true };
}

/**
 * 每個回合結束推進一回合：剩餘回合減 1，減到 0 即痊癒。無傷時原樣回傳。
 */
export function tickInjuryTurn(state: AcademyInjuryState): InjuryTickResult {
    if (!isInjured(state)) return { state, healed: false };
    const left = state.turnsLeft - 1;
    if (left <= 0) return { state: createInjury(), healed: true };
    return { state: { kind: state.kind, turnsLeft: left }, healed: false };
}
