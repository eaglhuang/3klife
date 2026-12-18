/**
 * WorldMapPortraitLayout — 世界地圖直屏版面（純邏輯，不依賴 cc，可單元測試）。
 * 以視窗比例切三段：上方頂欄、中間地圖、下方說明卡區。座標原點在畫面中心（Cocos UI 座標，y 向上）。
 * 地圖用 cover 填滿中段，超出的部分由遮罩裁掉；比例全在 PORTRAIT_RATIOS，不寫死像素。
 * 只處理直屏（H >= W）；橫屏仍走 WorldMapTopBar 既有邏輯，不在此檔。
 */

export interface PortraitRatios {
    /** 頂欄高度占畫面高度的比例 */
    barH: number;
    /** 下方說明卡區高度占畫面高度的比例 */
    cardH: number;
    /** 左右留白占畫面寬度的比例（每邊） */
    sidePad: number;
}

export const PORTRAIT_RATIOS: PortraitRatios = { barH: 0.08, cardH: 0.24, sidePad: 0.03 };

/** 直屏新版面開關：預設關，關著維持舊版（WorldMapPanel 照舊 coverFit）。 */
export const WORLD_MAP_PORTRAIT_NEW_DEFAULT = false;

/** 是否啟用直屏新版面：只在直屏（W < H）且開關開著時為真。 */
export function portraitLayoutOn(W: number, H: number, enabled?: boolean): boolean {
    return (enabled ?? WORLD_MAP_PORTRAIT_NEW_DEFAULT) && W < H;
}

export interface Rect { x: number; y: number; w: number; h: number }

export interface PortraitLayout {
    bar: Rect;
    map: Rect;
    card: Rect;
    /** 地圖縮放（cover）：地圖貼圖像素 × fit = 畫面單位 */
    fit: number;
}

function clampRatio(v: number, lo: number, hi: number): number {
    if (!Number.isFinite(v)) return lo;
    return Math.min(hi, Math.max(lo, v));
}

export function portraitWorldMapLayout(W: number, H: number, mapW: number, mapH: number, ratios: PortraitRatios = PORTRAIT_RATIOS): PortraitLayout {
    const barR = clampRatio(ratios.barH, 0, 0.3);
    const cardR = clampRatio(ratios.cardH, 0, 0.4);
    const padR = clampRatio(ratios.sidePad, 0, 0.2);
    const barH = H * barR;
    const cardH = H * cardR;
    const mapAreaH = H - barH - cardH;
    const mapAreaW = W * (1 - 2 * padR);
    const fit = mapW > 0 && mapH > 0 && mapAreaW > 0 && mapAreaH > 0
        ? Math.max(mapAreaW / mapW, mapAreaH / mapH)
        : 0;
    const topY = H / 2;
    const bottomY = -H / 2;
    const midY = (topY - barH + (bottomY + cardH)) / 2;
    return {
        bar: { x: 0, y: topY - barH / 2, w: W, h: barH },
        map: { x: 0, y: midY, w: mapW * fit, h: mapH * fit },
        card: { x: 0, y: bottomY + cardH / 2, w: W, h: cardH },
        fit,
    };
}
