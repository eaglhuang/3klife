// @spec-source → QA 新手存檔入口（總 PM 12/13 核准）；PROG-2-12201
/**
 * QaSaveEntry — 網頁 QA 新手存檔入口：預覽模式 + ?qaSave=fresh 才啟用隔離存檔槽。
 *
 * 判斷與前綴規則都在 core/storage/QaSaveSlot（純邏輯、有單元測試）；這裡只負責取得 cc/env 的 PREVIEW
 * 與網址，再交給 ServiceLoader.useQaSaveSlot。非預覽時完全不動存檔。
 */
import { PREVIEW } from 'cc/env';
import { resolveQaSavePrefix } from '../../core/storage/QaSaveSlot';
import { services } from '../../core/managers/ServiceLoader';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';

let applied = false;

/** 登入場景最早期呼叫一次；回傳是否啟用了隔離槽 */
export function applyQaSaveEntry(search: string = typeof location !== 'undefined' ? location.search : ''): boolean {
    if (applied) return false;
    const prefix = resolveQaSavePrefix(PREVIEW, search);
    if (!prefix) return false;
    applied = true;
    services().useQaSaveSlot(prefix);
    UCUFLogger.info(LogCategory.LIFECYCLE, `[QaSaveEntry] 啟用隔離存檔槽 ${prefix}（不讀寫正式存檔）`);
    return true;
}
