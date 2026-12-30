/**
 * SeasonalGrainHarvest — 季節收成（府庫糧草自然收入，PROG-2-11177）
 *
 * 府庫糧草原本只靠任務與食材換糧入帳，沒有自然收入，第 4～11 季會見底。
 * 本模組提供每季季末的收成量（糧）：春、夏、秋、冬各一個值，秋收最多、冬最少。
 * - 純函式，不讀檔、不改狀態；收成入帳由呼叫端（GameSession.settleSeasonPayroll）加進府庫軍糧。
 * - 數值 provisional（assets/resources/data/season-grain-harvest.provisional.json）。
 * - 季序與 GameClock.currentSeason 相同：1 春、2 夏、3 秋、4 冬。
 */

export type HarvestSeasonName = 'spring' | 'summer' | 'autumn' | 'winter';

/** 季序 1～4 對應的季名（與 GameClock.currentSeason、季報標籤一致）。 */
const SEASON_NAMES: readonly HarvestSeasonName[] = ['spring', 'summer', 'autumn', 'winter'];

export interface SeasonalHarvestTable {
    readonly spring: number;
    readonly summer: number;
    readonly autumn: number;
    readonly winter: number;
}

/** 讀取收成表；任一季缺漏或不是非負整數即回傳 null（明確失敗，不靜默補值）。 */
export function parseSeasonalHarvestTable(raw: unknown): SeasonalHarvestTable | null {
    if (!raw || typeof raw !== 'object') return null;
    const src = raw as Record<string, unknown>;
    const out: Partial<Record<HarvestSeasonName, number>> = {};
    for (const name of SEASON_NAMES) {
        const value = src[name];
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return null;
        out[name] = value;
    }
    return out as SeasonalHarvestTable;
}

/**
 * 季末發薪時，GameClock 已推進到下一季；本次收成屬於「剛結束的那一季」。
 * currentSeason 為推進後的季序（1～4），回傳剛結束那一季的季序（1～4）。
 */
export function endedSeasonOf(currentSeasonAfterAdvance: number): number {
    return ((((currentSeasonAfterAdvance - 2) % 4) + 4) % 4) + 1;
}

/** 剛結束那一季的收成量（糧）；季序不在 1～4 時回傳 0（不入帳）。 */
export function harvestGrainOf(endedSeason: number, table: SeasonalHarvestTable): number {
    const name = SEASON_NAMES[endedSeason - 1];
    return name ? table[name] : 0;
}
