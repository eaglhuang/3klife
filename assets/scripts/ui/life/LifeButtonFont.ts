/**
 * LifeButtonFont — 生活層按鈕的字級規則（純函式，不依賴 cc）
 *
 * 規則：字級不小於 base，也不小於按鈕高的 30%（向上取整，保證字高 ≥ 三成）。
 * 字級寫死的按鈕在尺寸改了之後字不會跟著變，所以每次排版都要重算（見 LifeUiKit.fitButtonLabel）。
 */

/** 字高至少是按鈕高的這個比例 */
export const BUTTON_FONT_MIN_RATIO = 0.3;

export function buttonFontSize(btnH: number, base: number): number {
    return Math.ceil(Math.max(base, Math.max(0, btnH) * BUTTON_FONT_MIN_RATIO));
}
