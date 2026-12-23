// @spec-source → 市井大街建築招牌（PROG-2-11990）；生活圈原型，不依賴 cc，可直接在 tests 跑
/**
 * BuildingSignModel — 市井大街建築招牌的純邏輯
 *
 * 職責：
 *  1. 讀取招牌資料（life-building-signs.json）並檢查每棟街上建築都有招牌、圖示都是既有符號部件；
 *  2. 依建築矩形排出招牌板（置中、放在屋頂上方）；
 *  3. 招牌板內切出圖示與名稱兩塊；
 *  4. 按下效果的縮放倍率。
 * 座標與 LifeStreetModel 相同：原點在畫面中心、x 向右、y 向上；Rect 為左下角＋寬高。
 */
import type { Rect } from './LifeStreetModel';

export interface BuildingSignEntry {
    /** q-symbol-groups.json atlas.parts 的部件 id（單色圖示） */
    icon: string;
    /** i18n key，文字為兩字名稱 */
    name: string;
}

export interface BuildingSignStyle {
    boardColor: string;
    textColor: string;
    iconColor: string;
    /** 招牌板寬度 = 建築寬 × widthRel */
    widthRel: number;
    /** 招牌板高度 = 建築高 × heightRel */
    heightRel: number;
    /** 招牌與屋頂的間距 = 招牌高 × gapRel */
    gapRel: number;
    /** 圖示邊長 = 招牌高 × iconRel */
    iconRel: number;
    /** 圖示離板緣的留白 = 招牌高 × iconInsetRel */
    iconInsetRel: number;
    /** 按下時的縮放倍率 */
    pressScale: number;
}

export interface BuildingSignConfig {
    schema: string;
    style: BuildingSignStyle;
    signs: Record<string, BuildingSignEntry>;
    storefronts: StorefrontLayout;
}

/** 底圖上的一個店門招牌：中心點與寬高為畫面寬高的 0～1 比例（原點左下） */
export interface Storefront {
    venueId: string;
    name: string;
    x: number;
    y: number;
    w: number;
    h: number;
    color: string;
    /** 直書布幌 */
    vertical: boolean;
}

export interface StorefrontLayout {
    /** 招牌位置對著哪一張場景底圖 */
    sceneId: string;
    borderColor: string;
    signs: Storefront[];
    portraitSigns?: PortraitSign[];
}

/** 直式樣張上的招牌位置（文字、顏色沿用 signs）；door＝整個店門的點擊範圍 */
export interface PortraitSign {
    venueId: string;
    x: number;
    y: number;
    w: number;
    h: number;
    door: { x: number; y: number; w: number; h: number };
}

/** 直式時把招牌換到樣張的匾額上、改橫寫；沒有直式資料的照原樣 */
export function portraitStorefront(at: Storefront, list: readonly PortraitSign[] | undefined): Storefront {
    const p = list?.find((e) => e.venueId === at.venueId);
    return p ? { ...at, x: p.x, y: p.y, w: p.w, h: p.h, vertical: false } : at;
}

/** 店門招牌矩形（原點在畫面中心，和其他版面座標一致） */
export function storefrontRect(at: Storefront, w: number, h: number): Rect {
    const rw = w * at.w;
    const rh = h * at.h;
    return { x: at.x * w - w / 2 - rw / 2, y: at.y * h - h / 2 - rh / 2, w: rw, h: rh };
}

export interface BuildingSignRects {
    board: Rect;
    icon: Rect;
    label: Rect;
}

export function signOf(cfg: BuildingSignConfig, sceneId: string): BuildingSignEntry | undefined {
    return Object.prototype.hasOwnProperty.call(cfg.signs, sceneId) ? cfg.signs[sceneId] : undefined;
}

/**
 * 招牌板矩形：水平置中於建築上方（屋頂之上）。
 * 只往右緣與下緣夾在 bounds 內；上緣不夾，由版面的上方留白保證不出畫面。
 */
export function signBoardRect(building: Rect, bounds: Rect, style: BuildingSignStyle): Rect {
    const h = building.h * style.heightRel;
    const w = Math.min(building.w * style.widthRel, bounds.w);
    let x = building.x + (building.w - w) / 2;
    let y = building.y + building.h + h * style.gapRel;
    x = Math.max(bounds.x, Math.min(x, bounds.x + bounds.w - w));
    y = Math.max(bounds.y, y);
    return { x, y, w, h };
}

/** 招牌板內：左邊圖示（正方形、垂直置中）、右邊名稱（佔剩餘寬度） */
export function signRects(board: Rect, style: BuildingSignStyle): BuildingSignRects {
    const iconSize = Math.min(board.h * style.iconRel, board.w);
    const inset = board.h * style.iconInsetRel;
    const iconY = board.y + (board.h - iconSize) / 2;
    const icon: Rect = { x: board.x + inset, y: iconY, w: iconSize, h: iconSize };
    const labelX = icon.x + iconSize + inset;
    const label: Rect = {
        x: labelX,
        y: board.y,
        w: Math.max(0, board.x + board.w - inset - labelX),
        h: board.h,
    };
    return { board, icon, label };
}

/** 招牌板在畫面上的按下縮放（按下時縮小、放開還原） */
export function pressedScale(style: BuildingSignStyle): number {
    return style.pressScale;
}

/** 字寬（em）：半形（ASCII）算半個字，其他字算一個字；用來估小牌寬度（英文 Closed 不會超出）。 */
export function textWidthEm(text: string): number {
    return Array.from(text).reduce((em, ch) => em + (ch.charCodeAt(0) < 0x80 ? 0.5 : 1), 0);
}

/**
 * 打烊小牌：CSS px＝畫布短邊÷390；字 13 CSS px（不低於 12）。寬度依文字實際字寬＋左右留白。
 * 掛在招牌正下方、置中；放不下時夾在畫面內（左右留 2 CSS px，下緣不低於畫面底）。回傳絕對座標（原點畫面中心，同 storefrontRect）。
 */
export function closedTagRect(board: Rect, w: number, h: number, text: string): { rect: Rect; fontPx: number } {
    const css = Math.min(w, h) / 390;
    const fontPx = Math.max(12 * css, Math.round(13 * css));
    const plateH = fontPx + 8 * css;
    const plateW = textWidthEm(text) * fontPx + 10 * css;
    const gap = 2 * css;
    const margin = 2 * css;
    const cx = board.x + board.w / 2;
    const x = Math.max(-w / 2 + margin, Math.min(cx - plateW / 2, w / 2 - margin - plateW));
    const y = Math.max(-h / 2 + margin, board.y - gap - plateH);
    return { rect: { x, y, w: plateW, h: plateH }, fontPx };
}

/** 檢查：每個街上場景都有招牌、圖示部件都存在、名稱 key 都有填 */
export function validateSignConfig(cfg: BuildingSignConfig, venues: readonly string[], iconParts: readonly string[]): string[] {
    const problems: string[] = [];
    if (cfg.schema !== 'life-building-signs.v1') problems.push(`schema mismatch: ${cfg.schema}`);
    for (const v of venues) {
        const sign = signOf(cfg, v);
        if (!sign) { problems.push(`missing sign: ${v}`); continue; }
        if (!iconParts.includes(sign.icon)) problems.push(`icon is not an existing part: ${v} -> ${sign.icon}`);
        if (!sign.name) problems.push(`empty name key: ${v}`);
    }
    for (const id of Object.keys(cfg.signs)) {
        if (!venues.includes(id)) problems.push(`sign not on street: ${id}`);
    }
    return problems;
}
