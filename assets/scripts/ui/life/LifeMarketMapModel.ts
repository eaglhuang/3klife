/**
 * LifeMarketMapModel — 分區地圖的鏡頭與點選（純邏輯，不依賴 cc）
 *
 * 座標：地圖左下為原點，單位是地圖單位（data/life-market-map.json 的 width × height）。
 * 鏡頭 x、y＝地圖左下角在畫面上的位置，k＝縮放倍數。鏡頭永遠讓地圖蓋滿畫面，不露空白。
 */
import type { CityRoads } from './LifeCityQHeadModel';

/** art＝建築圖檔名（null＝畫小攤）；spot＝城市地圖的景點 id（null＝背景建築，點了沒反應） */
export interface MarketShop {
    readonly id: string;
    readonly spot: string | null;
    readonly art: string | null;
    /** 建築中心與底緣 */
    readonly x: number;
    readonly base: number;
    readonly w: number;
    readonly h: number;
    /** 店名牌中心 */
    readonly label: readonly [number, number];
}
export interface MarketMapFile { readonly width: number; readonly height: number; readonly shops: readonly MarketShop[]; readonly roads: CityRoads }
export interface MapCam { readonly k: number; readonly x: number; readonly y: number }
/** padBottom＝畫面底部被找人鈕蓋住的高度；地圖可以再往上推這麼多，底下的建築才露得出來 */
export interface MapSize { readonly w: number; readonly h: number; readonly padBottom?: number }

/** 最多拉近到剛好蓋滿時的幾倍 */
const MAX_ZOOM = 2.2;
/** 店名牌也能點：中心往左右、上下各多少 */
const LABEL_HALF_W = 46;
const LABEL_HALF_H = 16;

export function clampCam(cam: MapCam, view: MapSize, map: MapSize): MapCam {
    const min = Math.max(view.w / map.w, view.h / map.h);
    const k = Math.max(min, Math.min(min * MAX_ZOOM, cam.k));
    const pad = Math.max(0, view.padBottom ?? 0);
    return { k, x: Math.min(0, Math.max(view.w - map.w * k, cam.x)), y: Math.min(pad, Math.max(view.h - map.h * k, cam.y)) };
}

/** 開場：剛好蓋滿、置中 */
export function startCam(view: MapSize, map: MapSize): MapCam {
    const { k } = clampCam({ k: 0, x: 0, y: 0 }, view, map);
    return clampCam({ k, x: (view.w - map.w * k) / 2, y: (view.h - map.h * k) / 2 }, view, map);
}

/** 以畫面上一點為中心縮放，那一點底下的地圖位置不動 */
export function zoomAt(cam: MapCam, factor: number, px: number, py: number, view: MapSize, map: MapSize): MapCam {
    const { k } = clampCam({ ...cam, k: cam.k * factor }, view, map);
    const r = k / cam.k;
    return clampCam({ k, x: px - (px - cam.x) * r, y: py - (py - cam.y) * r }, view, map);
}

export const SIGN_FONT = 18;

/** 店名牌的左下角與大小（地圖單位），不超出地圖 */
export function signBox(shop: MarketShop, text: string, map: MapSize): { x: number; y: number; w: number; h: number } {
    let units = 0;
    for (const ch of text) units += ch.charCodeAt(0) < 0x2e80 ? 0.56 : 1;
    const w = units * SIGN_FONT + SIGN_FONT;
    const h = SIGN_FONT * 1.5;
    return { x: Math.max(2, Math.min(map.w - w - 2, shop.label[0] - w / 2)), y: Math.min(map.h - h - 2, shop.label[1] - h / 2), w, h };
}

/** 一家店名牌的點擊區：畫出來的整塊牌子，且不小於中心往外 46×16（手指好按） */
export function signHitBox(shop: MarketShop, text: string): { x: number; y: number; w: number; h: number } {
    const b = signBox(shop, text, { w: Infinity, h: Infinity });
    const w = Math.max(b.w, LABEL_HALF_W * 2);
    const h = Math.max(b.h, LABEL_HALF_H * 2);
    return { x: shop.label[0] - w / 2, y: shop.label[1] - h / 2, w, h };
}

/** 點在哪家的店名牌上；textOf＝牌子上的字（沒給就只用最小點擊區） */
export function signAt(shops: readonly MarketShop[], cam: MapCam, px: number, py: number, textOf: (s: MarketShop) => string = () => ''): MarketShop | null {
    const x = (px - cam.x) / cam.k;
    const y = (py - cam.y) / cam.k;
    return shops.find((s) => {
        if (s.spot === null) return false;
        const b = signHitBox(s, textOf(s));
        return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    }) ?? null;
}

/** 畫面上一點點到哪家店；店名牌優先，重疊時取前面（較低）的建築 */
export function shopAt(shops: readonly MarketShop[], cam: MapCam, px: number, py: number, textOf?: (s: MarketShop) => string): MarketShop | null {
    const named = signAt(shops, cam, px, py, textOf);
    if (named) return named;
    const x = (px - cam.x) / cam.k;
    const y = (py - cam.y) / cam.k;
    const hits = shops.filter((s) => Math.abs(x - s.x) <= s.w * 0.46 && y >= s.base && y <= s.base + s.h * 0.94);
    return hits.length > 0 ? hits.reduce((a, b) => (b.base < a.base ? b : a)) : null;
}
