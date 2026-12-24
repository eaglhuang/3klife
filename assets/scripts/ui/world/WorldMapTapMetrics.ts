/**
 * WorldMapTapMetrics — 天下大地圖點擊判定半徑、點擊容差、直式城資訊卡尺寸（PROG-2-12782）。
 *
 * 純計算，不依賴 cc；單位為設計單位，upp＝每點（CSS px）幾個設計單位（見 WorldMapPanel._unitsPerPt）。
 * 桌機（upp≈1）維持原設計數值；手機（upp 大）放大到約手指可點的尺寸。
 */

/** 桌機點城半徑（設計單位，原值） */
export const PICK_BASE_PX = 26;
/** 手機點城半徑至少幾點（直徑約 44 點，符合點擊範圍下限） */
export const PICK_MIN_PT = 22;
/** 桌機點擊容差（設計單位，原值） */
export const TAP_SLOP_BASE = 12;
/** 手機點擊容差至少幾點（超過就視為拖移，不當點擊） */
export const TAP_SLOP_PT = 10;
/** 直式城資訊卡字級下限（點） */
export const CARD_MIN_PT = 14;

function unitsOf(upp: number): number {
    return upp > 0 ? upp : 1;
}

/** 點城半徑（設計單位，乘縮放前）：桌機 26，手機至少 22 點。 */
export function pickRadiusUi(upp: number): number {
    return Math.max(PICK_BASE_PX, PICK_MIN_PT * unitsOf(upp));
}

/** 點擊容差（設計單位）：桌機 12，手機至少 10 點。 */
export function tapSlopUi(upp: number): number {
    return Math.max(TAP_SLOP_BASE, TAP_SLOP_PT * unitsOf(upp));
}

/**
 * 城資訊卡的放大倍數。橫式恆為 1（維持原樣）。
 * 直式：字級至少 CARD_MIN_PT 點；寬不超過畫面（扣掉兩側 edge）。寬度不夠時寧可縮小，不溢出畫面。
 */
export function cardScale(W: number, H: number, upp: number, cardW: number, baseFont: number, edge: number): number {
    if (!(W < H)) return 1;
    const byFont = Math.max(1, (CARD_MIN_PT * unitsOf(upp)) / baseFont);
    const byWidth = (W - 2 * edge) / cardW;
    const k = Math.min(byFont, byWidth);
    return k > 0 ? k : 1;
}

/**
 * 城資訊卡中心位置（面板中心為原點）。
 * 直式：下方置中；橫式：左下角（原位）。
 */
export function cardCenter(W: number, H: number, cardW: number, cardH: number, edge: number, portrait: boolean): { x: number; y: number } {
    if (portrait) return { x: 0, y: -H / 2 + edge + cardH / 2 };
    return { x: -W / 2 + cardW / 2 + edge, y: -H / 2 + cardH / 2 + edge };
}
