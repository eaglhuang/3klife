// @spec-source → 直屏版面第二批（PROG-2-12295）：底部頭像格文字字級
/**
 * 出征底部頭像格的文字字級（純函式，不依賴 cc）。橫屏 16／14／12 與原本相同（測試鎖住）；
 * 直屏改 32／31／31（手機 390 寬約 11px 以上；放不下時姓名與原因行自動縮字）。
 */
export interface StripCellFonts { name: number; badge: number; reason: number; }

export function stripCellMetrics(orientation: 'landscape' | 'portrait' = 'landscape'): StripCellFonts {
    return orientation === 'portrait' ? { name: 32, badge: 31, reason: 31 } : { name: 16, badge: 14, reason: 12 };
}
