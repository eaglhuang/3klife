/**
 * SharedAtlasIndex.ts — 共用介面圖集的常數（無 cc 相依，供測試）。
 *
 * 資料來源：assets/resources/ui-atlas/shared/shared_atlas.json（由 tools_node/gen-shared-atlas.js 產生）。
 * 內容：出現在 2 頁以上的小圖（按鈕、面板框、底欄、關閉鈕、紅點、貨幣圖示…）。
 * 常駐：不呼叫 release，離開任何頁面都不釋放。
 */

export const SHARED_ATLAS_TAG = 'ui-atlas:shared';
export const SHARED_ATLAS_DIR = 'ui-atlas/shared';
