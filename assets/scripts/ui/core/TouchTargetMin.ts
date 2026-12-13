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

/** 戰場小螢幕熱區下限（螢幕 CSS px，PROG-2-11210） */
export const BATTLE_HIT_MIN_PX = 48;

/** 熱區邊長（設計單位）：unitsPerPx＝設計單位／螢幕 px；原尺寸夠大不動 */
export function battleHitSize(designSize: number, unitsPerPx: number): number {
    return Math.max(designSize, BATTLE_HIT_MIN_PX * unitsPerPx);
}

/** 敵方軍師 chip 版面（設計單位，top／right 為距頂緣、距右緣） */
export interface TopChipBox { width: number; height: number; top: number; right: number }

/** 補熱區比 chip 左緣再往左多出的量，讓右緣停在資源列「糧草」說明鈕之前 */
const CHIP_HIT_LEFT_OVERHANG = 24;

/**
 * 敵方軍師 chip 的補充熱區（正方形，相對 chip 中心）；chip 本身仍可點，兩塊聯集為熱區。
 * 從畫面頂緣往下長 48px。左右兩側是資源列（BattleResourceBar，水平置中，寬 max(690, 可視寬×0.36)）的
 * 「說明」鈕（距各欄右緣 26），任一情況（兩欄或只有糧草一欄）會重疊就回 null（寧可不加）。
 * 只在小螢幕（倍率 < 0.5）啟用。
 */
export function enemyChipExtraHit(visibleWidth: number, screenScale: number, chip: TopChipBox): { x: number; y: number; size: number } | null {
    if (!(screenScale > 0) || screenScale >= 0.5) return null;
    const size = BATTLE_HIT_MIN_PX / screenScale;
    const left = visibleWidth - chip.right - chip.width - CHIP_HIT_LEFT_OVERHANG;
    const right = left + size;
    const center = visibleWidth / 2;
    const half = size / 2;
    const barHalf = Math.max(690, visibleWidth * 0.36) / 2;
    const troopsInfoRight = center - 26 + half;
    const foodInfoLeft = center + barHalf - 26 - half;
    const singleInfoLeft = center + 345 - 26 - half;
    if (left < troopsInfoRight || right > Math.min(foodInfoLeft, singleInfoLeft)) return null;
    return {
        x: -chip.width / 2 - CHIP_HIT_LEFT_OVERHANG + half,
        y: chip.height / 2 + chip.top - half,
        size,
    };
}

/**
 * 空槽水平熱區：目標寬 minDesign，但每一邊最多伸入相鄰槽間距的一半，避免蓋到鄰槽熱區。
 * 回傳相對槽左緣的 x（負值＝向左伸出）與寬。leftGap／rightGap 為與鄰槽的間距（列外側給 Infinity）。
 */
export function slotHitRange(width: number, minDesign: number, leftGap: number, rightGap: number): { x: number; width: number } {
    const half = Math.max(0, minDesign - width) / 2;
    const left = Math.min(half, leftGap / 2);
    const right = Math.min(half, rightGap / 2);
    return { x: -left, width: width + left + right };
}

/** 卡片右上角的關閉鈕熱區中心（貼齊卡片邊緣，不伸出卡片外） */
export function cornerHitCenter(cardW: number, cardH: number, size: number): { x: number; y: number } {
    return { x: cardW - size / 2, y: cardH - size / 2 };
}
