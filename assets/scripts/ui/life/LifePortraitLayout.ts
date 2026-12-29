// @spec-source → 2026-12-22 截圖驗收：手機直式整體被拉長（PROG-2-12695）
/**
 * LifePortraitLayout — 生活圈直式版面的共用換算（純函式，不依賴 cc）。
 *
 * 舊版所有高度都用「畫面高 × 比例」，直式畫面很高，按鈕、頂欄、面板就被拉成瘦高。
 * 這裡改成：直式的高度基準以寬度換算、面板比例封頂；橫式回傳值與舊版完全相同。
 */

/** 直式高度基準 = 寬 × 此值（1080 寬時頂欄約 145、底部按鈕約 137 設計單位，手機上都 ≥ 44px） */
export const PORTRAIT_UNIT_PER_WIDTH = 1.15;
/** 頂欄高 = 高度基準 × 此值 */
export const STREET_TOP_BAR_REL = 0.117;

export interface PanelRect { x: number; y: number; w: number; h: number }

export function isPortrait(w: number, h: number): boolean {
    return h > w;
}

/** 按鈕、頂欄、字級用的「高度基準」：橫式＝畫面高；直式＝寬換算（不超過畫面高） */
export function uiUnitH(w: number, h: number): number {
    return isPortrait(w, h) ? Math.min(h, w * PORTRAIT_UNIT_PER_WIDTH) : h;
}

/** 頂欄高度（設計單位） */
export function streetTopBarH(w: number, h: number): number {
    return uiUnitH(w, h) * STREET_TOP_BAR_REL;
}

/**
 * 置中面板：橫式照 relW × relH；直式寬 94%，高 = 寬 ÷ aspect（不超過畫面高的 80%）。
 * 回傳以父節點左下角為原點的矩形。
 */
export function centeredPanel(w: number, h: number, relW: number, relH: number, aspect: number): PanelRect {
    const pw = isPortrait(w, h) ? w * 0.94 : w * relW;
    const ph = isPortrait(w, h) ? Math.min(h * 0.8, pw / aspect) : h * relH;
    return { x: (w - pw) / 2, y: (h - ph) / 2, w: pw, h: ph };
}

/** 頂欄文字：地名區與金錢區互不重疊（相對頂欄左緣的 x 與寬）；backRight＝返回鈕右緣 */
export function topBarTextColumns(w: number, h: number, backRight: number): { titleX: number; titleW: number; moneyX: number; moneyW: number } {
    const pad = w * 0.015;
    const moneyW = w * 0.4;
    const moneyX = w - pad - moneyW;
    const titleX = backRight + pad;
    const titleW = isPortrait(w, h) ? Math.max(0, moneyX - pad - titleX) : w * 0.4;
    return { titleX, titleW, moneyX, moneyW };
}

/**
 * 說話頁文字欄（對話框、名字、按鈕）的水平位置。
 * 有立繪：欄位在右側（立繪在左）；沒有立繪（街坊無全身圖）：欄位置中，兩顆鈕之間留較大的間距。
 * x 為相對畫面中心的左緣（與 LifeTalkPage 的根節點座標相同）。
 */
export function talkColumn(w: number, hasPortrait: boolean): { x: number; cw: number; gap: number } {
    if (hasPortrait) return { x: -w / 2 + w * 0.433, cw: w * 0.535, gap: w * 0.012 };
    const cw = w * 0.7;
    return { x: -cw / 2, cw, gap: w * 0.03 };
}
