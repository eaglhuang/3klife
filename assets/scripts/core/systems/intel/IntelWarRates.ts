// @spec-source → doc_spec_0370 的下一版；戰場規格初稿 1226 第五節 ③
/**
 * IntelWarRates — 門檻與三種機率（純函式）。
 *
 * ⚠️ 這裡的回傳值會隨「對方有沒有軍師」變動，只准規則內部與伺服器使用，
 *    不可以拿去顯示、寫進戰報或傳給對手。要給玩家看的一律走 StrategistWarning。
 */
import type { IntelWarTuning } from './IntelWarConfig';

/** 全世界在世武將的智力基準；每季重算即可，不必存檔 */
export interface WorldIntellect {
    /** 用計門檻的基本值（預設六成位） */
    readonly base: number;
    readonly median: number;
}

export interface SideMinds {
    readonly commanderInt: number;
    /** 沒有軍師就不給 */
    readonly strategistInt?: number | null;
}

function clamp(v: number, min: number, max: number): number {
    return v < min ? min : v > max ? max : v;
}

/** 錯誤訊息不可分辨主將或軍師，免得壞資料的紀錄洩漏對方有軍師 */
export function requireStat(name: string, v: number): number {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new Error(`[IntelWar] ${name} 不是合法數值：${v}`);
    return v;
}

/** 第 percent 百分位（最近名次法，整數運算，跨平台一致）；ascending 必須已由小到大排好 */
function percentileOf(ascending: readonly number[], percent: number): number {
    const rank = Math.ceil((ascending.length * percent) / 100);
    return ascending[clamp(rank, 1, ascending.length) - 1];
}

/** 由在世武將的智力算世界基準；空名單用設定檔的備用值 */
export function worldIntellectOf(intellects: readonly number[], tuning: IntelWarTuning): WorldIntellect {
    if (intellects.length === 0) return { base: tuning.world.fallbackBase, median: tuning.world.fallbackMedian };
    const sorted = intellects.map((v) => requireStat('武將智力', v)).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    return { base: percentileOf(sorted, tuning.world.basePercentile), median };
}

/** 一方的用計智力：主將與軍師取高，敵我相同 */
export function effectiveIntellect(minds: SideMinds): number {
    const commander = requireStat('智力', minds.commanderInt);
    if (minds.strategistInt === undefined || minds.strategistInt === null) return commander;
    return Math.max(commander, requireStat('智力', minds.strategistInt));
}

/** 門檻＝世界基本值＋（對手智力−世界中位數）×權重＋這一計的難度 */
export function schemeThreshold(opponentInt: number, world: WorldIntellect, tuning: IntelWarTuning, offset = 0): number {
    // NaN 會讓「擲骰 >= 機率」永遠不成立，變成用計必成，所以世界基準一定要檢查
    return requireStat('世界智力基本值', world.base) + (requireStat('對手智力', opponentInt) - requireStat('世界智力中位數', world.median)) * tuning.world.opponentWeight + offset;
}

/** 用計成功率；不到門檻只剩 belowThresholdRate（設 0 就是必敗） */
export function schemeSuccessRate(ownInt: number, threshold: number, tuning: IntelWarTuning): number {
    const over = requireStat('用計智力', ownInt) - threshold;
    if (over < 0) return tuning.success.belowThresholdRate;
    return Math.min(tuning.success.maxRate, tuning.success.baseRate + over * tuning.success.ratePerPoint);
}

/** 識破率：看被算計那一方的智力與情報 */
export function detectRate(detectorInt: number, schemerInt: number, detectorIntel: number, tuning: IntelWarTuning): number {
    const d = tuning.detect;
    const intel = Math.min(d.intelCap, requireStat('情報', detectorIntel));
    const raw = d.baseRate + (requireStat('識破智力', detectorInt) - requireStat('用計智力', schemerInt)) * d.ratePerIntDiff + intel * d.ratePerIntel;
    return clamp(raw, d.minRate, d.maxRate);
}

/** 將計就計成功率 */
export function counterRate(detectorInt: number, schemerInt: number, tuning: IntelWarTuning): number {
    const c = tuning.counter;
    const raw = c.baseRate + (requireStat('識破智力', detectorInt) - requireStat('用計智力', schemerInt)) * c.ratePerIntDiff;
    return clamp(raw, c.minRate, c.maxRate);
}
