/**
 * LifeShopEntry.ts — 店舖進入頁的資料讀取（純函式，無 Cocos 依賴）
 *  - 四間店共用一套版面；店名、店主、台詞、按鈕來自 life-shop-entry.json；
 *  - 沒有資料的場所回傳 null，呼叫端退回原本的行為。
 */

export interface ShopEntryData {
    name: string;
    keeper: string;
    line: string;
    actions: readonly string[];
}

export interface ShopEntryFile {
    provisional?: boolean;
    shops: Readonly<Record<string, ShopEntryData>>;
}

export function shopEntryOf(file: ShopEntryFile | null | undefined, venueId: string): ShopEntryData | null {
    if (!file || !file.shops) return null;
    if (!Object.prototype.hasOwnProperty.call(file.shops, venueId)) return null;
    const s = file.shops[venueId];
    if (!s || !s.name || !s.line || !Array.isArray(s.actions) || s.actions.length === 0) return null;
    return s;
}
