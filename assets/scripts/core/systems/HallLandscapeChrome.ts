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
    /** Short-landscape readability floors in CSS px; applied only when the view scale is below maxScale */
    text?: { minFontCss: number; minButtonCss: number; maxScale: number; advanceButtonCss?: number; streetGapCss?: number };
}

/** 「推進一季」鈕在版面上的底距（設計單位），與 resolveHallLandscapeText 的 div_16 規格同值 */
export const HALL_ADVANCE_BOTTOM = 16;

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

/** safeCss：背景鋪滿時的左右安全區（CSS px），邊距至少要再寬 8；沒有瀏海或開關沒開傳 0 */
export function resolveHallLandscapeChrome(cfg: Readonly<HallLandscapeChromeConfig>, scale: number, safeCss = 0): HallLandscapeChrome {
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
        sideInset: (safeCss > 0 ? Math.max(cfg.sideInset, safeCss + 8) : cfg.sideInset) / scale,
    };
}

/** 邊距取「版面原值」與「安全區下限」較大者 */
export function landscapeSideMargin(layoutValue: number, chrome: Readonly<HallLandscapeChrome>): number {
    return Math.max(layoutValue, chrome.sideInset);
}

/** 目前橫屏的「出去逛逛」放大倍率與右側安全區（設計單位）；binder 寫、LifeStreetEntryButton 讀（直屏恆為 1／0） */
let streetScaleNow = 1;
let streetInsetNow = 0;
/** 逛逛鈕位置的值變了要跟著重排的元件（季報信箱入口） */
const streetListeners = new Set<() => void>();
export function onHallStreetChromeChange(handler: () => void): () => void {
    streetListeners.add(handler);
    return () => { streetListeners.delete(handler); };
}
function streetChanged(): void {
    for (const handler of Array.from(streetListeners)) handler();
}
export function setHallStreetChrome(scale: number, sideInset: number): void {
    streetScaleNow = scale >= 1 && Number.isFinite(scale) ? scale : 1;
    streetInsetNow = sideInset > 0 && Number.isFinite(sideInset) ? sideInset : 0;
    streetChanged();
}
export function getHallStreetScale(): number {
    return streetScaleNow;
}
export function getHallStreetInset(): number {
    return streetInsetNow;
}

/**
 * 矮螢幕時「出去逛逛」鈕的底邊（設計單位，未放大前）；0 表示沿用版面預設（底 = 畫布高 × bottomFrac）。
 * 逛逛鈕要抬高，才能在「推進一季」上方留下間距；binder 寫、LifeStreetEntry／LobbyEntryButtons／信箱錨點讀。
 */
let streetBottomNow = 0;
export function setHallStreetBottom(bottom: number): void {
    streetBottomNow = bottom > 0 && Number.isFinite(bottom) ? bottom : 0;
    streetChanged();
}
export function getHallStreetBottom(): number {
    return streetBottomNow;
}

/**
 * 逛逛鈕需要抬到的底邊（設計單位）：逛逛鈕（以中心放大）的縮放後下緣，要在「推進一季」上緣之上留 streetGapCss。
 * 回傳 0 表示不必抬（寬螢幕或預設位置已夠），沿用版面原值。
 */
export function resolveHallStreetBottom(cfg: Readonly<HallLandscapeChromeConfig>, scale: number, streetScale: number, defaultBottom: number): number {
    const t = cfg.text;
    if (!t || !(scale > 0) || !Number.isFinite(scale) || scale >= t.maxScale) return 0;
    const s = streetScale >= 1 && Number.isFinite(streetScale) ? streetScale : 1;
    const advanceTop = HALL_ADVANCE_BOTTOM + Math.ceil((t.advanceButtonCss ?? t.minButtonCss) / scale);
    const gap = Math.ceil((t.streetGapCss ?? 8) / scale);
    // 縮放以中心為準：縮放後下緣 = 未放大底邊 − (s−1)×高／2
    const bottom = Math.ceil(advanceTop + gap + (s - 1) * HALL_STREET_BASE.height / 2);
    return bottom > defaultBottom ? bottom : 0;
}

/** 橫拿 ☰ 鈕邊長（設計單位）：手機上至少 44 css px；寬高下限是原本的 110×90 */
export function hallMoreButtonSize(cfg: Readonly<HallLandscapeChromeConfig>, scale: number): { width: number; height: number } {
    const t = cfg.text;
    const tap = t && scale > 0 && scale < t.maxScale ? Math.ceil((t.advanceButtonCss ?? t.minButtonCss) / scale) : 0;
    return { width: Math.max(110, tap), height: Math.max(90, tap) };
}

/** 「出去逛逛」（與排在它左邊的季報信箱）右側要讓出的寬：手機橫拿讓開 ☰（右緣 24）並留 streetGapCss */
export function hallStreetRightInset(cfg: Readonly<HallLandscapeChromeConfig>, scale: number, sideInset: number): number {
    if (!(scale > 0) || !Number.isFinite(scale)) return sideInset;
    // 不分放大門檻：☰ 在任何橫屏尺寸都靠右下，逛逛鈕一定要讓出它的寬度（1920x1080、1366x768、1280x720 原本會蓋住）
    const gap = Math.ceil((cfg.text?.streetGapCss ?? 8) / scale);
    return Math.max(sideInset, 24 + hallMoreButtonSize(cfg, scale).width + gap);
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
    return Math.min(mapped, landscapeMaxFootY(viewH, opt));
}

/** 腳底最低可到的設計座標 y：導覽上緣再加間距 */
export function landscapeMaxFootY(viewH: number, opt: Readonly<LandscapeStageOptions>): number {
    return opt.designHeight / 2 + viewH / 2 - opt.dockTop - opt.clearance;
}

export interface WalkFloor {
    floor: { x0: number; y0: number; x1: number; y1: number };
    floorPolygon?: { x: number; y: number }[];
}

/** 走動地板帶也夾在底部導覽上緣之上（站位夾了、走動沒夾時，武將會走到導覽鈕後面、名牌被蓋住） */
export function clampWalkFloor<T extends WalkFloor>(data: T, maxFootY: number): T {
    const { floor, floorPolygon } = data;
    if (!Number.isFinite(maxFootY) || maxFootY >= floor.y1) return data;
    const y0 = Math.min(floor.y0, maxFootY - 1);
    return {
        ...data,
        floor: { ...floor, y0, y1: maxFootY },
        // 多邊形整帶被壓扁時退回矩形，避免沒有可走的點
        floorPolygon: maxFootY > floor.y0 ? floorPolygon?.map((p) => ({ x: p.x, y: Math.min(p.y, maxFootY) })) : undefined,
    };
}

/** Absolute overrides (design units) for one hall layout node */
export interface HallTextNodeSpec {
    name: string;
    width?: number;
    height?: number;
    top?: number;
    bottom?: number;
    right?: number;
    /** Keep this distance from the parent's left/right edge (for parents that do not re-flow children) */
    alignLeft?: number;
    alignRight?: number;
    /** Left padding of the node's own layout */
    padLeft?: number;
    /** Top padding of the node's own layout */
    padTop?: number;
    font?: number;
    /** Gap between the node's own layout children */
    spacingX?: number;
    /** Clip instead of shrinking, so long text never drops below the font floor */
    clip?: boolean;
}

/**
 * 頂列三塊的寬度（設計單位）：瀏海橫拿最窄約 1767，三塊加兩個 8 的空隙不可超過。
 * 資源格 184：扣掉圖示與內距後數字欄 126，六位數縮到約 11 css px 仍放得下。
 */
export const HALL_TOPBAR = { title: 500, date: 300, chip: 184, chipGap: 4, gap: 8 } as const;

/**
 * Enlarged resource bar, officer title and advance button for short landscape screens.
 * Returns an empty list on larger views (e.g. 1920x886) so their layout is untouched. Parents come before children.
 */
export function resolveHallLandscapeText(cfg: Readonly<HallLandscapeChromeConfig>, scale: number): HallTextNodeSpec[] {
    const t = cfg.text;
    if (!t || !(scale > 0) || !Number.isFinite(scale) || scale >= t.maxScale) return [];
    const font = Math.ceil(t.minFontCss / scale);
    const line = font + 8;
    const id = (s: string): string => `LobbyHallScreen_${s}`;
    const box = (s: string, width: number, height: number, extra: Partial<HallTextNodeSpec> = {}): HallTextNodeSpec => ({ name: id(s), width, height, ...extra });
    const text = (s: string, width: number, height = line, clip = false): HallTextNodeSpec => box(s, width, height, clip ? { font, clip } : { font });
    const specs: HallTextNodeSpec[] = [];

    // Resource bar
    const { title, date, chip: chipW, chipGap, gap } = HALL_TOPBAR;
    specs.push(box('div_11', 5 * chipW + 4 * chipGap, 60, { alignRight: 0, spacingX: chipGap }));
    for (const [chip, name, value, nameW] of [['div_12', 'b_1', 'span_1', 36], ['silver_chip', 'silver_name', 'silver_value', 68], ['div_13', 'b_2', 'span_2', 36], ['div_14', 'b_3', 'span_3', 36], ['div_15', 'b_4', 'span_4', 36]] as const) {
        specs.push(box(chip, chipW, 60, { padLeft: 12 }), text(name, nameW), text(value, chipW - 24 - nameW));
    }

    // Top-bar date line (「第 N 年 季 · 晝」) and the caption under the map; widen the title column so the date fits in one line
    // The plate grows to hold both lines; at the design height (74) the date spilled out below it
    const titleLine = font + 4;
    specs.push(box('div_8', date, 2 * titleLine + 8, { padTop: 4, alignLeft: title + gap }), box('div_10', date, titleLine, { font }));
    specs.push(box('span_53', 240, line, { font }));

    // Officer title and advance-season button
    const nameW = title - 92 - 20;
    specs.push(box('div_4', title, Math.max(84, 2 * line + 16), { alignLeft: 0 }), box('div_5', nameW, 2 * line, { alignLeft: 92 }), text('div_6', nameW), text('div_7', nameW));
    // The avatar layer is widget-stretched with fixed margins: keep it 72 square at the left of the wider title box
    specs.push({ name: 'skinLayer_LobbyHallScreen_img_1', width: 72, height: 72, right: title - 72 });
    // 推進一季鈕單獨要求 advanceButtonCss（預設同 minButtonCss）；底距與 resolveHallStreetBottom 的 HALL_ADVANCE_BOTTOM 同值
    const advance = Math.ceil((t.advanceButtonCss ?? t.minButtonCss) / scale);
    specs.push(box('div_16', 200, advance, { bottom: HALL_ADVANCE_BOTTOM }), box('span_5', 200, advance, { font }));
    return specs;
}

/**
 * 逛逛鈕轉向後要套哪一套位置：橫拿套橫拿留白；直拿且本來就以直拿建的要還原（就地轉向不重載大廳）；
 * 以橫拿建、暫時轉直的維持原樣，等大廳重載。
 */
export function streetEntryPlacement(portraitNow: boolean, builtPortrait: boolean): 'landscape' | 'portrait' | 'keep' {
    if (!portraitNow) return 'landscape';
    return builtPortrait ? 'portrait' : 'keep';
}
