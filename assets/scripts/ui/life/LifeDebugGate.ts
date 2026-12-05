// @spec-source → 武將生活系統 QLIFE-01／QSOC-01；PROG-2-10784（玩家可見的除錯字樣移出一般畫面）
/**
 * LifeDebugGate — 生活層除錯介面的開關（純邏輯，不依賴 cc，可直接在 tests 跑）
 *
 * 一般玩家看不到除錯列（切時段、切季節按鈕與「Q頭／符號」統計行）；
 * 網址帶 `lifeDebug=1` 才顯示，給開發與驗收用。
 */

/** 網址查詢字串（例如 `?lifeDebug=1`）是否開啟生活層除錯介面。沒有或解析失敗一律關閉。 */
export function isLifeDebugUi(search: string | null | undefined): boolean {
    if (!search) return false;
    try {
        return new URLSearchParams(search).get('lifeDebug') === '1';
    } catch {
        return false;
    }
}
