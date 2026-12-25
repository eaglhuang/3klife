// @spec-source → 直屏版面第二批（PROG-2-12295）：底部頭像格文字字級
/**
 * 「換將」頭像格的文字字級（純函式，不依賴 cc）。橫直拿同字級：姓名約 14px、加成與原因約 13px（放不下自動縮字）。
 */
export interface StripCellFonts { name: number; badge: number; reason: number; }

export function stripCellMetrics(_orientation: 'landscape' | 'portrait' = 'landscape'): StripCellFonts {
    return { name: 40, badge: 34, reason: 36 };
}
