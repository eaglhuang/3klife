// @spec-source → 場景大圖共用載入器；PROG-2-12215
/** 記憶體實測旗標守衛（純邏輯）：只有預覽模式且網址帶 ?lifeProto 才啟用。 */
export function bigImageProbeEnabled(isPreview: boolean, search: string): boolean {
    if (!isPreview) return false;
    try { return new URLSearchParams(search).get('lifeProto') !== null; } catch { return false; }
}
