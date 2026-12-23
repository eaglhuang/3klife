/**
 * HallLandscapeChrome — 橫式大廳按鈕放大與左右安全區（純函式，不依賴 cc）。
 * 數值（CSS 像素下限）來自 hall-theme.json 的 landscape.chrome；只在橫屏分支呼叫，直屏不會用到。
 * 設計單位 = 設計稿座標；CSS 像素 = 設計單位 × scale（scale 為視窗對設計稿的等比縮放）。
 */
import { hallBgLandscapeScale } from './HallBackgroundFit';

export interface HallLandscapeChromeConfig {
    /** 「出去逛逛」鈕在視窗內至少要有的 CSS 像素大小 */
    streetButton: { minWidth: number; minHeight: number };
    /** 底部導覽每顆鈕至少的 CSS 像素大小 */
    dockButton: { minWidth: number; minHeight: number };
    /** 左右安全區每邊至少的 CSS 像素 */
    sideInset: number;
    /** 榮譽牆入口與「出去逛逛」上緣之間至少留的設計單位間距 */
    honorWallGap: number;
    /** 武將腳底與底部導覽上緣之間至少留的設計單位間距 */
    stageDockClearance: number;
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

/** 目前橫屏的榮譽牆與逛逛鈕間距（設計單位）；binder 寫、LobbyEntryButtons 讀 */
let honorGapNow = 12;
export function setHallHonorGap(gap: number): void {
    honorGapNow = gap >= 0 && Number.isFinite(gap) ? gap : 12;
}
export function getHallHonorGap(): number {
    return honorGapNow;
}

export interface LandscapeStageOptions {
    /** 底圖 zoom（與 binder 的 hallBgLandscapeScale 同一個） */
    zoom: number;
    /** 設計稿高度（站位座標系，1080） */
    designHeight: number;
    /** 底部導覽上緣距視窗底（設計單位）；腳底不可低於它加 clearance */
    dockTop: number;
    clearance: number;
}

/**
 * 橫式站位 y（設計座標，左上原點，向下為正）：與底圖相同的換算——
 * 底圖以畫面中心為基準乘 hallBgLandscapeScale，所以站位離中心的距離也乘同一倍率，腳底仍落在底圖同一點的座席／地板；
 * 再夾在底部導覽上緣之上，不壓導覽。16:9 1920x1080（倍率 1、導覽不碰）輸出與設計座標相同。
 */
export function landscapeStageFootY(viewW: number, viewH: number, designFootY: number, opt: Readonly<LandscapeStageOptions>): number {
    if (!(viewW > 0 && viewH > 0) || !Number.isFinite(designFootY)) return designFootY;
    const scale = hallBgLandscapeScale(viewW, viewH, opt.zoom);
    const mid = opt.designHeight / 2;
    const mapped = mid + (designFootY - mid) * scale;
    // 夾限：腳底（畫面中心為原點、向上為正）不低於導覽上緣＋間距
    const lowestFromTop = mid + viewH / 2 - opt.dockTop - opt.clearance;
    return Math.min(mapped, lowestFromTop);
}
