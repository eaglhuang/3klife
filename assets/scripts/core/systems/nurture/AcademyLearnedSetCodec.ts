/**
 * AcademyLearnedSetCodec — 學府「已學戰法」集合的存檔編解碼（純邏輯，不依賴 cc）。
 *
 * 記憶體中是 Set<string>；JSON.stringify(Set) 會變成 {}，存檔會丟資料，所以存檔一律走這裡。
 * encode：輸出排序後的陣列，同樣內容永遠得到同樣輸出，方便比對。
 * decode：不丟錯；非陣列回空集合，陣列內非字串與空字串略過，重複項目合併。
 */

/** 把已學集合轉成排序後的陣列，供存檔使用。 */
export function encodeLearnedSet(set: ReadonlySet<string>): string[] {
    return Array.from(set).sort();
}

/** 從存檔的原始值還原已學集合；壞值只略過，不會拋錯。 */
export function decodeLearnedSet(raw: unknown): Set<string> {
    const result = new Set<string>();
    if (!Array.isArray(raw)) return result;
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (typeof item !== 'string' || item === '') continue;
        result.add(item);
    }
    return result;
}
