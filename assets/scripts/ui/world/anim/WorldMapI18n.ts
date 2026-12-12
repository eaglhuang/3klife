/**
 * WorldMapI18n — 天下大地圖畫面取翻譯（同 ResultPopupComposite 的做法）。
 * 多語系還沒載入或缺鍵（t 回傳鍵本身）時用預設中文 fallback。
 * 新文字一律走 i18n-requests/ 申請制，這裡只負責取值。
 */
import { services } from '../../../core/managers/ServiceLoader';

export function tr(key: string, fallback: string): string {
    try {
        const text = services().i18n?.t(key);
        return text && text !== key ? text : fallback;
    } catch {
        return fallback;
    }
}
