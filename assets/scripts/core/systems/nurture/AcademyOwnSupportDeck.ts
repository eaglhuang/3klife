/**
 * AcademyOwnSupportDeck — 支援卡編組「自有 5 格」的存檔欄位（可省略）。
 *
 * - 只記自有 5 格的卡片代號（uid，null＝空格）；借用格不在這裡，照舊只走借用帳本。
 * - 舊存檔沒有這欄 → undefined，照現在的行為跑（沒有編組）。
 * - 壞資料（不是陣列、長度不是 5）整份當成沒編（undefined）；單格壞掉只把那格當空。
 * - 賣掉或已不存在的卡：讀取時用 pruneOwnSupportDeck 自動拿掉（該格變空）。
 * 純函式，不改輸入。
 */

export const OWN_SUPPORT_DECK_SIZE = 5;

export type OwnSupportDeck = (string | null)[];

export function normalizeOwnSupportDeck(raw: unknown): OwnSupportDeck | undefined {
    if (!Array.isArray(raw) || raw.length !== OWN_SUPPORT_DECK_SIZE) return undefined;
    return raw.map((cell) => (typeof cell === 'string' && cell.length > 0 ? cell : null));
}

/** 把已不存在（賣掉、沒有）的卡拿掉，該格變成 null；deck 為 undefined 時原樣回傳 */
export function pruneOwnSupportDeck(deck: OwnSupportDeck | undefined, ownedUids: ReadonlySet<string>): OwnSupportDeck | undefined {
    if (!deck) return undefined;
    return deck.map((cell) => (cell !== null && ownedUids.has(cell) ? cell : null));
}
