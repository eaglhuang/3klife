// @spec-source → 直屏版面第二批（PROG-2-12295）：底部頭像格文字字級
/**
 * 出征底部頭像格的文字字級（純函式，不依賴 cc）。橫屏 16／14／12 與原本相同（測試鎖住）；
 * 直屏改 28／24／24（內文下限 28；徽章與原因行在 120 寬的格內用縮放塞入，所以略小）。
 */
export interface StripCellFonts { name: number; badge: number; reason: number; }

export function stripCellMetrics(orientation: 'landscape' | 'portrait' = 'landscape'): StripCellFonts {
    return orientation === 'portrait' ? { name: 28, badge: 26, reason: 26 } : { name: 16, badge: 14, reason: 12 };
}
