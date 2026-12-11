// @spec-source → 戰場UI規格 battle-ui-layout §2.2 雙態卡片（State B 快覽）；PROG-2-10881 快覽位置：考慮父層縮放、夾在螢幕可視範圍內
/**
 * TallyPeekLayout — 長按快覽的位置計算（純邏輯，不依賴 cc，可直接單元測試）。
 *
 * 所有數字都已換到「快覽所在節點」的座標系（已乘過父層縮放，例如 touchEnlarge），
 * 這裡只決定：預設貼卡片右緣外側；右邊放不下就改貼左緣外側；最後夾進可視範圍，不被螢幕邊緣裁切。
 *
 * Unity 對照：像 RectTransform 的 ClampToScreen＋Tooltip 翻面。
 */

export interface TallyPeekBounds {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
}

export interface TallyPeekInput {
    /** 卡片左右緣與垂直中心（快覽座標系） */
    cardLeft: number;
    cardRight: number;
    cardCenterY: number;
    /** 快覽面板尺寸（快覽座標系，錨點在左中） */
    panelWidth: number;
    panelHeight: number;
    /** 卡片與快覽的間距 */
    gap: number;
    /** 可視範圍（快覽座標系） */
    bounds: TallyPeekBounds;
}

export interface TallyPeekPlacement {
    /** 面板左緣 */
    x: number;
    /** 面板垂直中心 */
    y: number;
    /** 是否翻到卡片左側 */
    flipped: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
    if (hi < lo) return lo;
    return Math.min(hi, Math.max(lo, v));
}

export function placeTallyPeek(input: TallyPeekInput): TallyPeekPlacement {
    const { cardLeft, cardRight, cardCenterY, panelWidth, panelHeight, gap, bounds } = input;
    const rightX = cardRight + gap;
    const leftX = cardLeft - gap - panelWidth;
    const fitsRight = rightX + panelWidth <= bounds.maxX;
    const fitsLeft = leftX >= bounds.minX;
    const flipped = !fitsRight && fitsLeft;
    const x = clamp(flipped ? leftX : rightX, bounds.minX, bounds.maxX - panelWidth);
    const y = clamp(cardCenterY, bounds.minY + panelHeight / 2, bounds.maxY - panelHeight / 2);
    return { x, y, flipped };
}
