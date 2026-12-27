/**
 * LifeStreetSpread — 橫式大街的全身小人站位（純函式，不依賴 cc）
 *
 * 只排「站在大街上」的人（呼叫端先過濾掉店裡的人），最多 6 位：近處、遠處交錯。
 * 第一位貼左邊界（頭像欄右緣＋半個身寬）、最後一位貼右邊界，其餘在兩端之間等距排列，
 * 所以左右兩端一定有人（人數 ≥ 2 時）。左端的人只在左側四分之一內走動、右端的人只在右側四分之一內走動。
 * 左側讓開頭像欄（用 rosterRailLayout 算），右下讓開按鈕列。直式大頭版面走 spreadPortraitHeads（舊版全身直式沿用 spreadStreetPeople）。
 */
import type { Rect } from './LifeStreetModel';
import { streetBodyWidth, streetFigureHeight } from './LifeStreetFigure';
import { LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP } from './LifeStreetPortrait';
import { bigHeadSize } from './LifeStreetStyle';
import { ROSTER_RAIL_MAX, rosterRailLayout } from './LifeVenueRosterRail';
import { uiUnitH } from './LifePortraitLayout';

/** 橫式大街最多同時站幾位全身小人（超過的改列頭像欄） */
export const LANDSCAPE_STREET_FIGURE_MAX = 6;

/** 右下按鈕列（與 LifeProtoScene.layoutPlayerButtons 橫式同一組比例） */
const BTN_REL = [0.17, 0.1, 0.105] as const;
const BTN_RIGHT_MARGIN = 0.015;
const BTN_GAP = 0.013;
const BTN_BOTTOM = 0.03;
const BTN_H_UNIT = 0.11;
/** 近處／遠處的腳位（走動帶內的比例）：近處在下、人大；遠處在上、人小 */
const NEAR_FRAC = 0.12;
const FAR_FRAC = 0.88;

export interface StreetSpot { x: number; y: number; yard: Rect }

/** 點選半寬＝身高 × 0.36（同 LifeStreetFigure.pickFigureAt） */
const TAP_HALF_FRAC = 0.36;
/** 「左端／右端」＝離畫面中心超過街寬的這個比例（四分之一）以外的範圍 */
export const LANDSCAPE_END_FRAC = 0.25;

/** 直式站位左右留白（占畫面寬） */
const PORTRAIT_EDGE_FRAC = 0.01;

/** 橫式站位可用範圍（畫面中心為原點、y 向上） */
export interface LandscapeSpreadBounds {
    readonly xMin: number;
    readonly xMax: number;
    readonly ground: Rect;
    readonly railRight: number;
    readonly button: Rect;
}

/** band＝腳能站的帶（畫面座標，y 向上）；沒給就用舊的橫式走動帶（大頭版面會傳入長街路面帶） */
export function landscapeSpreadBounds(W: number, H: number, band?: { bottom: number; top: number }, avoid: readonly Rect[] = []): LandscapeSpreadBounds {
    const bottom = band ? band.bottom : -H / 2 + LANDSCAPE_WALK_BOTTOM * H;
    const ground: Rect = { x: -W / 2, y: bottom, w: W, h: band ? band.top - band.bottom : (LANDSCAPE_WALK_TOP - LANDSCAPE_WALK_BOTTOM) * H };
    // 頭像欄：照最多格算，取所有格、箭頭的最右緣
    const rail = rosterRailLayout(ROSTER_RAIL_MAX, { w: W, h: H, portrait: false });
    const railRight = Math.max(...[...rail.slots, rail.prev, rail.next].filter((r): r is NonNullable<typeof r> => !!r).map((r) => r.x + r.w));
    // 按鈕列：由右往左排，與 layoutPlayerButtons 相同
    const bh = uiUnitH(W, H) * BTN_H_UNIT;
    const sumW = BTN_REL.reduce((s, r) => s + r * W, 0);
    const btnLeft = W / 2 - BTN_RIGHT_MARGIN * W - sumW - (BTN_REL.length - 1) * BTN_GAP * W;
    const button: Rect = { x: btnLeft, y: -H / 2 + BTN_BOTTOM * H, w: sumW + (BTN_REL.length - 1) * BTN_GAP * W, h: bh };
    // 左右各留「點選半寬」：與 pickFigureAt 的點選範圍同一比例（0.36 × 身高），點得到的範圍也不會被頭像欄蓋住
    const halfBody = TAP_HALF_FRAC * streetFigureHeight(H, false, ground.y);
    let xMax = W / 2 - halfBody;
    // 按鈕列若高過走動帶底緣，身體會跟它重疊，這時站位右緣也要讓開按鈕列
    if (button.y + button.h > ground.y) xMax = Math.min(xMax, button.x - halfBody);
    // 浮層（信封鈕、路上事件橫條等）：與身體可能重疊的高度內，左右各讓開它（同按鈕列的算法）
    let xMinOut = railRight + halfBody;
    const bodyTop = ground.y + ground.h + streetFigureHeight(H, false, ground.y + ground.h);
    for (const r of avoid) {
        if (r.y + r.h <= ground.y || r.y >= bodyTop) continue;
        if (r.x + r.w / 2 > 0) xMax = Math.min(xMax, r.x - halfBody);
        else xMinOut = Math.max(xMinOut, r.x + r.w + halfBody);
    }
    return { xMin: xMinOut, xMax, ground, railRight, button };
}

/**
 * 橫式大街站位：ids 依字母序排（同一批人每次結果一樣），第一位在左端、最後一位在右端、中間等距，
 * 偶數位在近處、奇數位在遠處。每人的走動範圍與鄰居之間讓出一個身寬，不會碰到鄰居。
 */
export function spreadLandscapeFigures(ids: readonly string[], W: number, H: number, band?: { bottom: number; top: number }, avoid: readonly Rect[] = []): Record<string, StreetSpot> {
    const out: Record<string, StreetSpot> = {};
    if (ids.length === 0) return out;
    const b = landscapeSpreadBounds(W, H, band, avoid);
    const g = b.ground;
    // 超過上限的人不排進來（呼叫端改列頭像欄）；依 id 排序，結果固定
    const sorted = ids.slice().sort((a, c) => (a < c ? -1 : a > c ? 1 : 0)).slice(0, LANDSCAPE_STREET_FIGURE_MAX);
    const n = sorted.length;
    // 站位 x：第一位在左邊界、最後一位在右邊界，中間等距（n=1 放中央）
    const xs = sorted.map((_, i) => (n === 1 ? (b.xMin + b.xMax) / 2 : b.xMin + ((b.xMax - b.xMin) * i) / (n - 1)));
    // 身寬取最寬值（腳在走動帶最低處）：相鄰兩人的走動段之間讓出一個身寬，身體不會疊到
    const bw = streetBodyWidth(H, false, g.y);
    const endX = W * LANDSCAPE_END_FRAC;
    sorted.forEach((id, i) => {
        const x = xs[i];
        const y = g.y + g.h * (i % 2 === 0 ? NEAR_FRAC : FAR_FRAC);
        const band = g.h * 0.1;
        const y0 = Math.max(g.y, y - band);
        const top = Math.min(g.y + g.h, y + band);
        // 走動段（左右界）：中間人＝與鄰居中點各退半個身寬；左端只在左四分之一、右端只在右四分之一
        let lo = i === 0 ? b.xMin : (xs[i - 1] + x) / 2 + bw / 2;
        let hi = i === n - 1 ? b.xMax : (x + xs[i + 1]) / 2 - bw / 2;
        if (n > 1 && i === 0) hi = Math.max(x, Math.min(hi, -endX));
        if (n > 1 && i === n - 1) lo = Math.min(x, Math.max(lo, endX));
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
        out[id] = { x, y, yard: { x: lo, y: y0, w: hi - lo, h: top - y0 } };
    });
    return out;
}

/** 橫拿大頭的腳位（佔畫面高，由下緣起）：高過底部按鈕列、事件橫條與名牌；頭頂不壓中排店名牌 */
export const LANDSCAPE_HEAD_FEET = { bottom: 0.225, top: 0.245 } as const;
/** 右側保留給信封、節慶入口與跳過鈕（佔畫面高） */
export const LANDSCAPE_HEAD_RIGHT_RESERVE = 0.25;

export function landscapeHeadBand(h: number): { bottom: number; top: number } {
    return { bottom: -h / 2 + h * LANDSCAPE_HEAD_FEET.bottom, top: -h / 2 + h * LANDSCAPE_HEAD_FEET.top };
}

/** 橫拿大街（大頭版面）：頭像欄右緣到右側按鈕欄左緣之間等距排開、一低一高；超過上限的不排 */
export function spreadLandscapeHeads(ids: readonly string[], w: number, h: number, band: { bottom: number; top: number }): Record<string, StreetSpot> {
    const out: Record<string, StreetSpot> = {};
    const sorted = ids.slice().sort((a, c) => (a < c ? -1 : a > c ? 1 : 0)).slice(0, LANDSCAPE_STREET_FIGURE_MAX);
    const n = sorted.length;
    const head = bigHeadSize(h);
    const lo = landscapeSpreadBounds(w, h).railRight + PORTRAIT_EDGE_FRAC * w + head / 2;
    const hi = w / 2 - LANDSCAPE_HEAD_RIGHT_RESERVE * h - head / 2;
    const step = n > 1 ? (hi - lo) / (n - 1) : 0;
    const half = Math.max(0, step - head) / 2;
    sorted.forEach((id, i) => {
        const x = n === 1 ? (lo + hi) / 2 : lo + step * i;
        const y = i % 2 === 0 ? band.bottom : band.top;
        out[id] = { x, y, yard: { x: x - half, y, w: half * 2, h: 0 } };
    });
    return out;
}

/** 直拿武將走動時兩顆頭中心的最小距離（占大頭直徑）：2＝中間隔一個頭寬 */
export const PORTRAIT_HEAD_GAP_REL = 2;

/** 直拿武將左右走動量上限（占大頭直徑）：走動框＝保留框，太寬會把街坊擠出中段空地 */
export const PORTRAIT_HEAD_ROAM_REL = 0.05;

/**
 * 直拿大街（大頭版面）：開場鏡位停在街的最左邊，人一律排在這一屏的中段空地，
 * 左右等距、一低一高錯開；超過上限的不排（呼叫端改列頭像欄）。
 */
export function spreadPortraitHeads(ids: readonly string[], w: number, h: number, worldW: number, band: { bottom: number; top: number }): Record<string, StreetSpot> {
    const out: Record<string, StreetSpot> = {};
    const sorted = ids.slice().sort((a, c) => (a < c ? -1 : a > c ? 1 : 0)).slice(0, LANDSCAPE_STREET_FIGURE_MAX);
    const n = sorted.length;
    // 大頭大小固定，左右各留半顆
    const head = bigHeadSize(h);
    const viewLeft = -worldW / 2;
    const lo = viewLeft + PORTRAIT_EDGE_FRAC * w + head / 2;
    const hi = viewLeft + w - PORTRAIT_EDGE_FRAC * w - head / 2;
    const step = n > 1 ? (hi - lo) / (n - 1) : 0;
    const half = Math.min(Math.max(0, step - head) / 2, head * PORTRAIT_HEAD_ROAM_REL);
    sorted.forEach((id, i) => {
        const x = n === 1 ? (lo + hi) / 2 : lo + step * i;
        const y = i % 2 === 0 ? band.bottom : band.top;
        out[id] = { x, y, yard: { x: x - half, y, w: half * 2, h: 0 } };
    });
    return out;
}
