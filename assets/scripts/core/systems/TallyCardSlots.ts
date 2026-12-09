/**
 * 虎符卡列的卡槽（純邏輯，不依賴 cc）。
 *
 * 版面模板只預先畫 TALLY_TEMPLATE_CARD_COUNT 張卡；卡片數超過時，元件以第 4 張為原型複製（之後重用，不重建）。
 * 複製出來的節點名稱要跟著改成新槽號（CostBadge4 → CostBadge5），才找得到對應的子節點。
 */

/** 版面模板預先畫好的卡槽數（與 tiger-tally-main.json 的 TallyCard1～4 對應） */
export const TALLY_TEMPLATE_CARD_COUNT = 4;

/** 還要再複製幾張卡：卡片數減去目前已有的槽數，不會小於 0 */
export function extraTallyCardSlots(cardCount: number, existingSlots: number): number {
    return Math.max(0, Math.floor(cardCount) - existingSlots);
}

/**
 * 把複製來的節點名稱從原槽號換成新槽號。只改「英文字母＋槽號」結尾的名稱（例如 ArtBg4、TallyCard4）；
 * 其餘名稱（Glyph、Bg 等）原樣保留。
 */
export function retargetTallySlotName(name: string, fromSlot: number, toSlot: number): string {
    const suffix = String(fromSlot);
    if (!name.endsWith(suffix)) return name;
    const base = name.slice(0, -suffix.length);
    return /^[A-Za-z]+$/.test(base) ? `${base}${toSlot}` : name;
}
