// 同一段同步流程內連放多招（副將自動放招）的演出順序（PROG-2-12597 後續）
// 純函式，不碰 cc。橋接層的戰鬥動畫佇列用它決定「下一招的特寫」插在哪個位置。

/** 最近一招特寫的歸屬：屬於哪個施放批次，以及它入列時的佇列任務 id */
export interface CastBatchMark {
    batchId: number;
    markTaskId: number;
}

let castBatchSeq = 0;

/** 產生施放批次 id（模組內遞增，全域不重複） */
export function nextCastBatchId(): number {
    castBatchSeq += 1;
    return castBatchSeq;
}

/**
 * 新特寫要插入佇列的位置。
 * - 沒有批次、或這是批次的第一招：回 0（沿用既有「插到最前面」）。
 * - 同批次的後續招：插在上一招的特寫之後、本招自己的命中之前。
 *   本招的命中在特寫入列前已同步排到佇列尾端（任務 id 大於 markTaskId），這些要跳過。
 * queueTaskIds 是目前佇列各任務的 id（由前到後）。
 */
export function batchedFrontInsertIndex(queueTaskIds: readonly number[], mark: CastBatchMark | null, batchId: number | undefined): number {
    if (batchId == null || !mark || mark.batchId !== batchId) return 0;
    let tail = 0;
    for (const id of queueTaskIds) if (id > mark.markTaskId) tail += 1;
    return Math.max(0, queueTaskIds.length - tail);
}
