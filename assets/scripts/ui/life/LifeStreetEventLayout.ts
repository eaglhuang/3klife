/**
 * LifeStreetEventLayout — 街頭小事彈窗的尺寸（純函式，不依賴 cc）
 *  - 寬高上限為設計尺寸 720×580；畫布窄（直式手機）時縮到畫布內側留 PAD，不超出左右；
 *  - 文字換行由 Label 的 enableWrapText 負責，寬度縮了字就換行。
 */
export const STREET_PANEL_MAX_W = 720;
export const STREET_PANEL_MAX_H = 580;
export const STREET_PANEL_PAD = 16;

export interface StreetPanelSize { readonly w: number; readonly h: number }

/** 依父節點（畫布）尺寸決定彈窗尺寸：不超過設計上限，也不超過畫布扣掉 PAD */
export function streetPanelSize(rootW: number, rootH: number): StreetPanelSize {
    const w = Math.max(160, Math.min(STREET_PANEL_MAX_W, rootW - STREET_PANEL_PAD * 2));
    const h = Math.max(200, Math.min(STREET_PANEL_MAX_H, rootH - STREET_PANEL_PAD * 2));
    return { w, h };
}
