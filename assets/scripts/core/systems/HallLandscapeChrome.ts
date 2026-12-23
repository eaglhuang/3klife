/**
 * HallLandscapeChrome — 橫式大廳按鈕放大與左右安全區（純函式，不依賴 cc）。
 * 數值（CSS 像素下限）來自 hall-theme.json 的 landscape.chrome；只在橫屏分支呼叫，直屏不會用到。
 * 設計單位 = 設計稿座標；CSS 像素 = 設計單位 × scale（scale 為視窗對設計稿的等比縮放）。
 */
export interface HallLandscapeChromeConfig {
    /** 「出去逛逛」鈕在視窗內至少要有的 CSS 像素大小 */
    streetButton: { minWidth: number; minHeight: number };
    /** 底部導覽每顆鈕至少的 CSS 像素大小 */
    dockButton: { minWidth: number; minHeight: number };
    /** 左右安全區每邊至少的 CSS 像素 */
    sideInset: number;
}

export interface HallLandscapeChrome {
    /** 出去逛逛鈕的放大倍率（≥1，乘在原設計尺寸上） */
    streetScale: number;
    /** 底部導覽每顆鈕的設計單位尺寸 */
    dockWidth: number;
    dockHeight: number;
    /** 導覽字級倍率（≥1） */
    dockFontScale: number;
    /** 左右邊距的設計單位下限 */
    sideInset: number;
}

/** 設計稿原始尺寸（與 lobby-hall-screen.layout.json、LifeStreetEntry 的橫屏尺寸同值） */
export const HALL_STREET_BASE = { width: 264, height: 84 };
export const HALL_DOCK_BASE = { width: 196, height: 76 };

/** 放大倍率上限，避免極小視窗把按鈕撐爆 */
const MAX_BOOST = 3;

export function resolveHallLandscapeChrome(cfg: Readonly<HallLandscapeChromeConfig>, scale: number): HallLandscapeChrome {
    const base: HallLandscapeChrome = { streetScale: 1, dockWidth: HALL_DOCK_BASE.width, dockHeight: HALL_DOCK_BASE.height, dockFontScale: 1, sideInset: 0 };
    if (!(scale > 0) || !Number.isFinite(scale)) return base;
    const streetScale = Math.min(MAX_BOOST, Math.max(1,
        cfg.streetButton.minWidth / (HALL_STREET_BASE.width * scale),
        cfg.streetButton.minHeight / (HALL_STREET_BASE.height * scale)));
    const dockWidth = Math.max(HALL_DOCK_BASE.width, cfg.dockButton.minWidth / scale);
    const dockHeight = Math.max(HALL_DOCK_BASE.height, cfg.dockButton.minHeight / scale);
    return {
        streetScale,
        dockWidth: Math.min(dockWidth, HALL_DOCK_BASE.width * MAX_BOOST),
        dockHeight: Math.min(dockHeight, HALL_DOCK_BASE.height * MAX_BOOST),
        dockFontScale: Math.min(MAX_BOOST, Math.max(1, dockHeight / HALL_DOCK_BASE.height)),
        sideInset: cfg.sideInset / scale,
    };
}

/** 邊距取「版面原值」與「安全區下限」較大者 */
export function landscapeSideMargin(layoutValue: number, chrome: Readonly<HallLandscapeChrome>): number {
    return Math.max(layoutValue, chrome.sideInset);
}

/** 目前橫屏的「出去逛逛」放大倍率與右側安全區（設計單位）；binder 寫、LifeStreetEntryButton 讀（直屏恆為 1／0） */
let streetScaleNow = 1;
let streetInsetNow = 0;
export function setHallStreetChrome(scale: number, sideInset: number): void {
    streetScaleNow = scale >= 1 && Number.isFinite(scale) ? scale : 1;
    streetInsetNow = sideInset > 0 && Number.isFinite(sideInset) ? sideInset : 0;
}
export function getHallStreetScale(): number {
    return streetScaleNow;
}
export function getHallStreetInset(): number {
    return streetInsetNow;
}
