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
import { ACADEMY_MOOD_STAGES, moodInjuryChanceMul } from './AcademyMood';
import { ACADEMY_V66 } from './AcademyGrowthRules';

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
    /** 依練習前精力分級的基礎受傷機率（開關開啟時才用） */
    energyTiers: { minEnergy: number[]; triggerPct: number[] };
    /** 受傷風險標籤門檻（百分比） */
    riskLevel: { midFromPct: number; highFromPct: number };
}

/** 受傷數值，來自 academy-injury.json。 */
export const ACADEMY_INJURY_RULES: AcademyInjuryRules = injuryJson as unknown as AcademyInjuryRules;

/** 網址參數開關名：?academyInjuryEnergy=1 才開（預設關；其餘值、缺值一律關） */
export const ACADEMY_INJURY_ENERGY_URL_PARAM = 'academyInjuryEnergy' as const;

export function isAcademyInjuryEnergyUrlOn(search: string | null | undefined): boolean {
    if (typeof search !== 'string' || search === '') return false;
    try {
        return new URLSearchParams(search).get(ACADEMY_INJURY_ENERGY_URL_PARAM) === '1';
    } catch {
        return false;
    }
}

function readInjuryEnergyUrl(): boolean {
    try {
        return typeof location !== 'undefined' && isAcademyInjuryEnergyUrlOn(location.search);
    } catch {
        return false;
    }
}

/**
 * 受傷依練習前精力的舊獨立開關（總PM 12/29 裁定）：預設關。保留舊網址 ?academyInjuryEnergy=1 相容用。
 * 實際判定看 injuryEnergyOn()：v66 總開關（?academyV66=1）開啟時一併開啟，兩者為「或」的關係。
 */
export const ACADEMY_INJURY_ENERGY: { enabled: boolean } = { enabled: readInjuryEnergyUrl() };

/**
 * 受傷依精力是否生效：v66 總開關開啟，或舊開關開啟即為真。
 * 關閉時受傷機率完全沿用 sprain.triggerPct（8%）；開啟時以練習前精力查 energyTiers 取基礎機率，心情倍率照舊再乘。
 */
export function injuryEnergyOn(): boolean {
    return ACADEMY_V66.enabled || ACADEMY_INJURY_ENERGY.enabled;
}

/** 受傷風險標籤等級（練習鈕旁顯示用） */
export type AcademyInjuryRiskLevel = 'low' | 'mid' | 'high';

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
export function rollSprain(state: AcademyInjuryState, roll: number, triggerPct: number = ACADEMY_INJURY_RULES.sprain.triggerPct): InjuryRollResult {
    if (!Number.isFinite(roll) || roll < 0 || roll >= 1) {
        throw new RangeError(`受傷擲骰必須在 [0, 1) 之間，收到 ${roll}`);
    }
    if (isInjured(state)) return { state, injuredNow: false };
    const hit = roll < triggerPct / 100;
    if (!hit) return { state, injuredNow: false };
    return { state: { kind: 'sprain', turnsLeft: ACADEMY_INJURY_RULES.sprain.durationTurns }, injuredNow: true };
}

/**
 * 練習前精力對應的基礎受傷機率（百分比）。開關關閉時一律回 sprain.triggerPct（8）。
 * 精力非有限數時視為 0（最低檔，機率最高）。
 */
export function injuryBaseTriggerPctOf(energy: number): number {
    if (!injuryEnergyOn()) return ACADEMY_INJURY_RULES.sprain.triggerPct;
    const { minEnergy, triggerPct } = ACADEMY_INJURY_RULES.energyTiers;
    const e = Number.isFinite(energy) ? energy : 0;
    let idx = 0;
    for (let i = 0; i < minEnergy.length; i++) {
        if (e >= minEnergy[i]) idx = i;
    }
    return triggerPct[idx];
}

/**
 * 練習當下的受傷機率（百分比，含心情倍率，上限 100）。引擎擲骰與練習鈕標籤共用此函式。
 * 心情倍率只在五段心情開啟時套用（與引擎一致）。
 */
export function injuryTriggerChancePct(energy: number, mood: number | undefined): number {
    const mul = ACADEMY_MOOD_STAGES.enabled ? moodInjuryChanceMul(mood) : 1;
    return Math.min(100, injuryBaseTriggerPctOf(energy) * mul);
}

/** 受傷風險等級：< midFromPct 低；midFromPct～highFromPct（含）中；> highFromPct 高 */
export function injuryRiskLevelOf(chancePct: number): AcademyInjuryRiskLevel {
    const r = ACADEMY_INJURY_RULES.riskLevel;
    if (chancePct < r.midFromPct) return 'low';
    if (chancePct <= r.highFromPct) return 'mid';
    return 'high';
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
