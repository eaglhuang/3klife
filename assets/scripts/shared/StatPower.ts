/**
 * StatPower — 畫面上的「實力值」與「戰力」唯一算法（總PM 12/24 定案）。只供顯示：不進戰鬥、不寫存檔。
 * 實力值：未結業＝百分制 × POWER_PER_BATTLE_STAT（上限 POWER_DISPLAY_CAP，都在 StatLayers）；結業生直接讀實力層，不再乘。
 * 戰力＝最高項×3＋次高×2＋其餘三項各×0.5，取整：專長越突出，戰力越高。
 * 常數和 #5403 的 StatLayers 一致，合併後可改讀那一份。純邏輯，不依賴 cc。
 *
 * Unity 對照：一個靜態計算器＋一份設定 ScriptableObject。
 */
import { POWER_DISPLAY_CAP, POWER_PER_BATTLE_STAT, percentToPower, roundPower } from '../core/systems/StatLayers';

export const STAT_POWER = {
    perPercent: POWER_PER_BATTLE_STAT,
    percentCap: POWER_DISPLAY_CAP,
    /** 由高到低排序後各項的權重 */
    weights: [3, 2, 0.5, 0.5, 0.5],
} as const;

export const STAT_POWER_KEYS = ['str', 'lea', 'int', 'pol', 'cha'] as const;
export type StatPowerKey = (typeof STAT_POWER_KEYS)[number];

type Table = Partial<Record<string, number>>;
interface Source {
    graduationRating?: unknown;
    academyGradSettled?: unknown;
    prowess?: Table;
    stats?: Table;
    dualLayerStats?: Partial<Record<string, { current?: number; base?: number; prowess?: number }>>;
}

const finite = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

/** 某一項的實力值；沒有資料回 undefined */
export function statPowerOf(general: object, key: StatPowerKey): number | undefined {
    const g = general as Source;
    const layer = g.dualLayerStats?.[key];
    const stored = finite(g.stats?.[key]) ?? finite((g as Record<string, unknown>)[key]);
    if (g.graduationRating || g.academyGradSettled === true) return finite(layer?.prowess) ?? finite(g.prowess?.[key]) ?? stored;
    const percent = stored ?? finite(layer?.current) ?? finite(layer?.base);
    return percent === undefined ? undefined : percentToPower(percent);
}

/** 戰力；五項缺任何一項回 undefined，不拿假數字補 */
export function powerScoreOf(general: object): number | undefined {
    const values = STAT_POWER_KEYS.map((key) => statPowerOf(general, key));
    if (!values.every((value) => value !== undefined)) return undefined;
    const sorted = (values as number[]).sort((a, b) => b - a);
    return roundPower(sorted.reduce((sum, value, i) => sum + value * STAT_POWER.weights[i], 0));
}
