// @spec-source → 存檔格式定稿 §五之三（給伺服器重播用）
/**
 * LordStamp — 命令單的戳記與局勢分級鍵（純函式）。同樣的局勢在不同玩家端要算出同一個字串。
 */
export const LORD_BUCKET_VERSION = 1;

/** FNV-1a 32 位元 */
export function lordHash(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return h >>> 0;
}

export function lordBucketKey(personality: readonly number[], strength: readonly number[], defending: boolean, attacking: boolean): string {
    return `b${LORD_BUCKET_VERSION}:${personality.join('')}${strength.join('')}${defending ? 'D' : '-'}${attacking ? 'A' : '-'}`;
}

/** 這張命令單專屬的亂數種子：存檔種子、季、諸侯代號 */
export function lordSheetSeed(seasonSeed: number, season: number, lordId: string): number {
    return lordHash(`${seasonSeed}|${season}|${lordId}`);
}
