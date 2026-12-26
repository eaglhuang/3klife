/**
 * AdvisorIntel — 抓俘虜關閉時的情報來源：軍師每季回報（資料 resources/data/advisor-intel.json）。
 */
export function advisorIntelOf(ints: readonly number[], ratio: number): number {
    const best = ints.reduce((max, v) => (Number.isFinite(v) && v > max ? v : max), 0);
    return Number.isFinite(ratio) && ratio > 0 ? Math.floor(best * ratio) : 0;
}
