// @spec-source → 觸控下限 44px（PROG-2-10474 修虎符卡觸控面積）
/**
 * 觸控目標最小尺寸（純邏輯，不依賴 cc）。
 *
 * 問題：專案採 FIXED_HEIGHT 縮放，視窗比設計比例寬時（例如 812x375），設計高 1080 會整體縮到
 * 視窗高 375，設計 224x111 的虎符卡只剩約 78x38 CSS px，低於 44px 觸控下限。
 *
 * 作法：依目前縮放倍率算出「邏輯 44px 對應的設計座標」，卡片若比它小就撐到這個下限；
 * 已經夠大的（例如 1691x943、1920x1080）不動，保留直式與寬螢幕的原排版。
 */

/** 觸控目標下限（螢幕 CSS px） */
export const TOUCH_TARGET_MIN_PX = 44;

/**
 * 設計座標→畫面像素的倍率。
 * fixedWidth=true 代表策略為 FIXED_WIDTH（以寬為準），否則為 FIXED_HEIGHT（以高為準）。
 * 倍率無效（<=0）回傳 0，呼叫端應視為「不做下限」。
 */
export function designToScreenScale(
    frameWidth: number,
    frameHeight: number,
    designWidth: number,
    designHeight: number,
    fixedWidth: boolean,
): number {
    if (frameWidth <= 0 || frameHeight <= 0 || designWidth <= 0 || designHeight <= 0) return 0;
    return fixedWidth ? frameWidth / designWidth : frameHeight / designHeight;
}

/**
 * 把一個設計尺寸撐到觸控下限。
 * - scale<=0：原值回傳（無法量測時不改版）。
 * - 原值已經 >= 下限所需的設計尺寸：原值回傳，不放大。
 */
export function enforceTouchMinDesign(designSize: number, scale: number, minPx: number = TOUCH_TARGET_MIN_PX): number {
    if (!(scale > 0)) return designSize;
    const minDesign = minPx / scale;
    return designSize >= minDesign ? designSize : minDesign;
}
