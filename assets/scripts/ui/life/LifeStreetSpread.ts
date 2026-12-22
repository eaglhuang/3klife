/**
 * LifeStreetSpread — 橫式大街的全身小人站位（純函式，不依賴 cc）
 *
 * 只排「站在大街上」的人（呼叫端先過濾掉店裡的人），同時站 4～6 位：近處、遠處各半，左中右平均分散。
 * 左側讓開頭像欄（用 rosterRailLayout 算），右下讓開按鈕列；左右各留半個身寬。
 * 每人的走動範圍收在自己那一格內，走動也不會又擠回左邊。直式不走這裡（沿用 spreadStreetPeople）。
 */
import type { Rect } from './LifeStreetModel';
import { streetBodyWidth } from './LifeStreetFigure';
import { LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP } from './LifeStreetPortrait';
import { ROSTER_RAIL_MAX, rosterRailLayout } from './LifeVenueRosterRail';
import { uiUnitH } from './LifePortraitLayout';

/** 右下按鈕列（與 LifeProtoScene.layoutPlayerButtons 橫式同一組比例） */
/** 橫式大街最多同時站幾位全身小人（超過的改列頭像欄） */
export const LANDSCAPE_STREET_FIGURE_MAX = 6;

const BTN_REL = [0.17, 0.1, 0.105] as const;
const BTN_RIGHT_MARGIN = 0.015;
const BTN_GAP = 0.013;
const BTN_BOTTOM = 0.03;
const BTN_H_UNIT = 0.11;
/** 近處／遠處的腳位（走動帶內的比例）：近處在下、人大；遠處在上、人小 */
const NEAR_FRAC = 0.12;
const FAR_FRAC = 0.88;

export interface StreetSpot { x: number; y: number; yard: Rect }

/** 橫式站位可用範圍（畫面中心為原點、y 向上） */
export interface LandscapeSpreadBounds {
    readonly xMin: number;
    readonly xMax: number;
    readonly ground: Rect;
    readonly railRight: number;
    readonly button: Rect;
}

export function landscapeSpreadBounds(W: number, H: number): LandscapeSpreadBounds {
    const bottom = -H / 2 + LANDSCAPE_WALK_BOTTOM * H;
    const ground: Rect = { x: -W / 2, y: bottom, w: W, h: (LANDSCAPE_WALK_TOP - LANDSCAPE_WALK_BOTTOM) * H };
    // 頭像欄：照最多格算，取所有格、箭頭的最右緣
    const rail = rosterRailLayout(ROSTER_RAIL_MAX, { w: W, h: H, portrait: false });
    const railRight = Math.max(...[...rail.slots, rail.prev, rail.next].filter((r): r is NonNullable<typeof r> => !!r).map((r) => r.x + r.w));
    // 按鈕列：由右往左排，與 layoutPlayerButtons 相同
    const bh = uiUnitH(W, H) * BTN_H_UNIT;
    const sumW = BTN_REL.reduce((s, r) => s + r * W, 0);
    const btnLeft = W / 2 - BTN_RIGHT_MARGIN * W - sumW - (BTN_REL.length - 1) * BTN_GAP * W;
    const button: Rect = { x: btnLeft, y: -H / 2 + BTN_BOTTOM * H, w: sumW + (BTN_REL.length - 1) * BTN_GAP * W, h: bh };
    // 身寬取走動帶最近處（最大）的一半：左右各留半個身寬
    const halfBody = streetBodyWidth(H, false, ground.y) / 2;
    let xMax = W / 2 - halfBody;
    // 按鈕列若高過走動帶底緣，身體會跟它重疊，這時站位右緣也要讓開按鈕列
    if (button.y + button.h > ground.y) xMax = Math.min(xMax, button.x - halfBody);
    return { xMin: railRight + halfBody, xMax, ground, railRight, button };
}

/**
 * 橫式大街站位：ids 依字母序排（同一批人每次結果一樣），第 i 位在第 i 格的中央，
 * 偶數位在近處、奇數位在遠處。每人的走動範圍是自己那一格扣掉身寬，不會碰到鄰居。
 */
export function spreadLandscapeFigures(ids: readonly string[], W: number, H: number): Record<string, StreetSpot> {
    const out: Record<string, StreetSpot> = {};
    if (ids.length === 0) return out;
    const b = landscapeSpreadBounds(W, H);
    const g = b.ground;
    // 超過上限的人不排進來（呼叫端改列頭像欄）；依 id 排序，結果固定
    const sorted = ids.slice().sort((a, c) => (a < c ? -1 : a > c ? 1 : 0)).slice(0, LANDSCAPE_STREET_FIGURE_MAX);
    const slotW = Math.max(0, b.xMax - b.xMin) / sorted.length;
    sorted.forEach((id, i) => {
        const x = b.xMin + slotW * (i + 0.5);
        const y = g.y + g.h * (i % 2 === 0 ? NEAR_FRAC : FAR_FRAC);
        const band = g.h * 0.1;
        const y0 = Math.max(g.y, y - band);
        const top = Math.min(g.y + g.h, y + band);
        // 走動範圍收在自己那一格內（身體最寬時是腳在最低處）
        const half = Math.max(0, slotW / 2 - streetBodyWidth(H, false, y0) / 2);
        out[id] = { x, y, yard: { x: x - half, y: y0, w: half * 2, h: top - y0 } };
    });
    return out;
}
