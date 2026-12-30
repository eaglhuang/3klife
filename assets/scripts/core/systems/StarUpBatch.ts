/**
 * StarUpBatch — 同一次招募內多位武將升星時，合併成一頁、以及第一年是否自動跳頁的規則（純邏輯，不依賴 cc）。
 *
 * - 合併：一次抽卡可能有好幾位重複武將都升星，只開一次結果頁，代表武將取稀有度最高者（同稀有度取先出現的）。
 * - 第一年不自動跳頁（新手轉蛋流程 PR4）：升星完成頁只在玩家點「看升星」時才開；第二年起才自動排進彈窗順序。
 *
 * 不改升星規則、數值與存檔：這裡只看已經發生的升星結果。
 */

export interface StarUpBatchEntry {
    readonly generalId: string;
    readonly name: string;
    /** 稀有度排序用，數字越大越高 */
    readonly rarityRank: number;
    readonly capBefore: number;
    readonly capAfter: number;
}

export interface StarUpBatchSummary {
    /** 代表武將（稀有度最高；同分取先進來的） */
    readonly speaker: StarUpBatchEntry;
    /** 本次升星的武將數 */
    readonly count: number;
    /** 全部升星的武將，依進來的順序 */
    readonly entries: readonly StarUpBatchEntry[];
}

/** 第一年（currentYear ≤ 1）不自動開頁，其餘照常自動排進彈窗。 */
export const STAR_UP_AUTO_OPEN_FROM_YEAR = 2;

export function starUpAutoOpens(currentYear: number): boolean {
    return currentYear >= STAR_UP_AUTO_OPEN_FROM_YEAR;
}

/** 把一次抽卡的升星結果合併成一個摘要；沒有任何升星時回傳 null。 */
export function summarizeStarUpBatch(entries: readonly StarUpBatchEntry[]): StarUpBatchSummary | null {
    if (entries.length === 0) return null;
    let speaker = entries[0];
    for (const entry of entries) {
        if (entry.rarityRank > speaker.rarityRank) speaker = entry;
    }
    return { speaker, count: entries.length, entries: [...entries] };
}
