/**
 * PlayerErrorText — 例外訊息能不能直接給玩家看（不依賴 cc）。
 * 規則：去掉開頭的 [模組名] 標籤後，有中文、且不含內部代碼／英文鍵名才照原句顯示，否則用呼叫端的現成說法。
 */
const MODULE_TAG = /^\s*\[[A-Za-z0-9_.\- ]+\]\s*/;
const HAS_CJK = /[\u4e00-\u9fff]/;
const INTERNAL_TOKEN = /[a-z]{3,}|[A-Za-z0-9]_[A-Za-z0-9]|[A-Z]{3,}_|E\d{3}|NaN/;

export function playerErrorText(error: unknown, fallback: string): string {
    const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
    const text = raw.replace(MODULE_TAG, '').trim();
    return HAS_CJK.test(text) && !INTERNAL_TOKEN.test(text) ? text : fallback;
}
