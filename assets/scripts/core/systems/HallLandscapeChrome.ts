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
    /** Clip instead of shrinking, so long text never drops below the font floor */
    clip?: boolean;
}

/**
 * Enlarged military/domestic walls, wish altar, resource bar, officer title and advance button for short landscape screens.
 * Returns an empty list on larger views (e.g. 1920x886) so their layout is untouched. Parents come before children.
 */
export function resolveHallLandscapeText(cfg: Readonly<HallLandscapeChromeConfig>, scale: number): HallTextNodeSpec[] {
    const t = cfg.text;
    if (!t || !(scale > 0) || !Number.isFinite(scale) || scale >= t.maxScale) return [];
    const font = Math.ceil(t.minFontCss / scale);
    const button = Math.ceil(t.minButtonCss / scale);
    const line = font + 8;
    const id = (s: string): string => `LobbyHallScreen_${s}`;
    const box = (s: string, width: number, height: number, extra: Partial<HallTextNodeSpec> = {}): HallTextNodeSpec => ({ name: id(s), width, height, ...extra });
    const text = (s: string, width: number, height = line, clip = false): HallTextNodeSpec => box(s, width, height, clip ? { font, clip } : { font });
    const specs: HallTextNodeSpec[] = [];

    // Walls: panel 680x630 (ends above the honor entry), four cards, footer button
    const panelW = 680, cardW = panelW - 40, gap = 6, headerTop = 8, firstCard = headerTop + line + 8;
    const walls = [
        { section: 'section_1', header: 'div_17', title: 'span_6', count: 'span_7', footer: 'div_30', footerLabel: 'span_17',
            cards: [['div_18', 'div_19', 'div_20', 'span_8', 'span_9'], ['div_21', 'div_22', 'div_23', 'span_11', 'span_12'], ['div_24', 'div_25', 'div_26', 'span_13', 'span_14'], ['div_27', 'div_28', 'div_29', 'span_15', 'span_16']], pin: 'span_10' },
        { section: 'section_2', header: 'div_31', title: 'span_18', count: 'span_19', footer: 'div_44', footerLabel: 'span_29',
            cards: [['div_32', 'div_33', 'div_34', 'span_20', 'span_21'], ['div_35', 'div_36', 'div_37', 'span_23', 'span_24'], ['div_38', 'div_39', 'div_40', 'span_25', 'span_26'], ['div_41', 'div_42', 'div_43', 'span_27', 'span_28']], pin: 'span_22' },
    ];
    for (const w of walls) {
        specs.push(box(w.section, panelW, 630), box(w.header, cardW, line, { top: headerTop }), text(w.title, 300), text(w.count, 200));
        w.cards.forEach(([card, title, sub, badge, badgeLabel], i) => {
            specs.push(box(card, cardW, button, { top: firstCard + i * (button + gap) }),
                box(title, 290, line, { font, clip: true, top: 6 }), box(sub, cardW - 28, line, { font, clip: true, top: button - line - 6 }),
                box(badge, 90, line, { top: 6 }), text(badgeLabel, 90));
        });
        specs.push(box(w.pin, 200, line, { font, clip: true, top: 6 }));
        specs.push(box(w.footer, cardW + 4, button, { bottom: 10 }), box(w.footerLabel, cardW, button, { font }));
    }

    // Wish altar with three slots
    specs.push(box('div_61', 560, 170, { top: 766 }), box('div_62', 528, line), text('span_57', 330), text('span_58', 198), box('div_63', 528, button));
    for (const [slot, name, state] of [['div_64', 'b_7', 'span_59'], ['div_65', 'b_8', 'span_60'], ['div_66', 'b_9', 'span_61']]) {
        specs.push(box(slot, 172, button), text(name, 170, line, true), text(state, 170, line, true));
    }

    // Resource bar
    specs.push(box('div_11', 1020, 60, { alignRight: 0 }));
    for (const [chip, name, value, nameW] of [['div_12', 'b_1', 'span_1', 36], ['silver_chip', 'silver_name', 'silver_value', 68], ['div_13', 'b_2', 'span_2', 36], ['div_14', 'b_3', 'span_3', 36], ['div_15', 'b_4', 'span_4', 36]] as const) {
        specs.push(box(chip, 196, 60, { padLeft: 12 }), text(name, nameW), text(value, 172 - nameW));
    }

    // Top-bar date line (「第 N 年 季 · 晝」) and the caption under the map; widen the title column so the date fits in one line
    // The plate grows to hold both lines; at the design height (74) the date spilled out below it
    const titleLine = font + 4;
    specs.push(box('div_8', 360, 2 * titleLine + 8, { padTop: 4 }), box('div_9', 360, titleLine, { font }), box('div_10', 360, titleLine, { font }));
    specs.push(box('span_53', 240, line, { font }));

    // Officer title and advance-season button
    specs.push(box('div_4', 640, 84, { alignLeft: 0 }), box('div_5', 528, 2 * line, { alignLeft: 92 }), text('div_6', 528), text('div_7', 528));
    // The avatar layer is widget-stretched with fixed margins: keep it 72 square at the left of the wider title box
    specs.push({ name: 'skinLayer_LobbyHallScreen_img_1', width: 72, height: 72, right: 640 - 72 });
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
