/**
 * AcademyInspirationFlash — 學府「靈感閃光」（稀有爆發，純邏輯，不依賴 cc）。
 *
 * 訓練時有低機率觸發；觸發後當次訓練成長乘上倍率（預設 x2）並帶一句專屬台詞。
 * 設定在 assets/resources/data/academy-inspiration-flash.json（機率、條件、倍率、四語系台詞）。
 *
 * 與彩圈分開：
 * - 本檔不讀、不寫彩圈計數（rainbowTotalCount、rainbowLastTurn 等），也不用彩圈的亂數標籤。
 * - 亂數種子由呼叫端給，本檔再以專用標籤 `inspiration-flash` 推導一次，和彩圈的種子不會重疊。
 * - 因此彩圈每局 6～10 次的規則完全不受影響。
 *
 * 不寫存檔、不接畫面；呼叫端自己決定是否套用倍率並保存結果。
 */
import rawConfig from '../../../../resources/data/academy-inspiration-flash.json';
import { DeterministicRngSession, deriveRngSeed } from '../../../shared/foundation/DeterministicRng';

export type AcademyInspirationLang = 'zh-TW' | 'zh-CN' | 'ja' | 'en';

export type AcademyInspirationCondition =
    | { readonly id: string; readonly type: 'moodAtLeast'; readonly min: number; readonly bonusPermille: number }
    | { readonly id: string; readonly type: 'bondAtLeast'; readonly min: number; readonly bonusPermille: number }
    | { readonly id: string; readonly type: 'sameStatStreakAtLeast'; readonly min: number; readonly bonusPermille: number };

export interface AcademyInspirationConfig {
    readonly schemaVersion: number;
    readonly baseChancePermille: number;
    readonly maxChancePermille: number;
    readonly growthMultiplierPct: number;
    readonly conditions: readonly AcademyInspirationCondition[];
    readonly lineKey: string;
    readonly line: Readonly<Record<AcademyInspirationLang, string>>;
}

/** 本次訓練的判定輸入（呼叫端從快照算好） */
export interface AcademyInspirationState {
    /** 心情 0～100 */
    readonly mood: number;
    /** 這位教官（或本學府）目前最高羈絆值 0～100 */
    readonly bondMax: number;
    /** 同一科目連續訓練的回合數（含本回合） */
    readonly sameStatStreak: number;
}

export interface AcademyInspirationChance {
    /** 千分比機率（0～1000） */
    readonly chancePermille: number;
    /** 這次達成的條件 id */
    readonly appliedConditionIds: readonly string[];
}

export interface AcademyInspirationResult extends AcademyInspirationChance {
    readonly triggered: boolean;
    /** 成長倍率（百分比）；未觸發為 100 */
    readonly growthMultiplierPct: number;
    /** 觸發時的台詞鍵；未觸發為 null */
    readonly lineKey: string | null;
}

export const ACADEMY_INSPIRATION_CONFIG = rawConfig as unknown as AcademyInspirationConfig;

const NEUTRAL_PCT = 100;
const ROLL_SALT = 'inspiration-flash';
const SEED_LABEL = 'inspiration-flash';

function conditionMet(cond: AcademyInspirationCondition, state: AcademyInspirationState): boolean {
    switch (cond.type) {
        case 'moodAtLeast': return state.mood >= cond.min;
        case 'bondAtLeast': return state.bondMax >= cond.min;
        case 'sameStatStreakAtLeast': return state.sameStatStreak >= cond.min;
    }
}

/** 本次訓練的觸發機率：基礎值＋達成條件的加成，夾在 0 與上限之間 */
export function inspirationFlashChance(
    state: AcademyInspirationState,
    config: AcademyInspirationConfig = ACADEMY_INSPIRATION_CONFIG,
): AcademyInspirationChance {
    let permille = config.baseChancePermille;
    const applied: string[] = [];
    for (const cond of config.conditions) {
        if (!conditionMet(cond, state)) continue;
        permille += cond.bonusPermille;
        applied.push(cond.id);
    }
    const chancePermille = Math.max(0, Math.min(config.maxChancePermille, permille));
    return { chancePermille, appliedConditionIds: applied };
}

/**
 * 擲一次靈感閃光。同一組 seedHex 與同一個 state 必得同一結果（可重播、防 SL）。
 * seedHex 為呼叫端的根種子字串（非空），本檔再以 `inspiration-flash` 標籤推導專用種子。
 */
export function rollInspiration(
    state: AcademyInspirationState,
    seedHex: string,
    config: AcademyInspirationConfig = ACADEMY_INSPIRATION_CONFIG,
): AcademyInspirationResult {
    if (typeof seedHex !== 'string' || seedHex.length === 0) {
        throw new Error('rollInspiration: 種子不可為空');
    }
    const chance = inspirationFlashChance(state, config);
    const rng = new DeterministicRngSession(deriveRngSeed(seedHex, SEED_LABEL));
    const triggered = rng.chance(chance.chancePermille, 1000, ROLL_SALT);
    return {
        triggered,
        chancePermille: chance.chancePermille,
        appliedConditionIds: chance.appliedConditionIds,
        growthMultiplierPct: triggered ? config.growthMultiplierPct : NEUTRAL_PCT,
        lineKey: triggered ? config.lineKey : null,
    };
}

/** 套用靈感倍率到本次訓練成長（向下取整；未觸發原值回傳） */
export function applyInspirationGrowth(gain: number, result: AcademyInspirationResult): number {
    if (!result.triggered) return gain;
    return Math.floor((gain * result.growthMultiplierPct) / NEUTRAL_PCT);
}

/**
 * 同回合多個成長倍率來源（靈感閃光、彩圈、傳承爆發…）並存時，只取最大者，不相乘，避免單回合爆開破上限。
 * 沒有任何來源時回 100（不變）。
 */
export function combineGrowthMultiplierPct(...pcts: readonly number[]): number {
    return pcts.reduce((m, v) => (v > m ? v : m), NEUTRAL_PCT);
}

/** 靈感台詞（依語系；缺語系時退回 zh-TW） */
export function inspirationFlashLine(
    lang: AcademyInspirationLang,
    config: AcademyInspirationConfig = ACADEMY_INSPIRATION_CONFIG,
): string {
    return config.line[lang] ?? config.line['zh-TW'];
}
