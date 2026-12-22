// @spec-source → 生活圈美術方案-1220（使用者 12/20 定案、12/22 重申）；PROG-2-12761
/**
 * LifeStreetFigure — 大街與店內「全身小人」的大小、站位與名單分流（純函式，不依賴 cc）
 *
 *  - 有透視的場景（大街、所有店內）一律畫 Q 版全身，不畫圓形 Q 頭；圓形 Q 頭只給城市地圖這類平的圖用。
 *  - 近大遠小：腳越靠近畫面下緣，人越高。
 *  - 沒有全身圖的武將不站進場景，改列在左側頭像欄。
 */
import type { Rect, StreetLayout } from './LifeStreetModel';
import { LANDSCAPE_WALK_BOTTOM, LANDSCAPE_WALK_TOP, PORTRAIT_WALK_BOTTOM, PORTRAIT_WALK_TOP } from './LifeStreetPortrait';

/** 小人高度占畫面高的比例：站在走動帶最遠處／最近處 */
export const STREET_FIGURE_FRAC = {
    landscape: { far: 0.13, near: 0.27 },
    portrait: { far: 0.115, near: 0.2 },
} as const;

/** 沒有全身圖的路人不上街（灰圓圈拿掉）；等路人全身圖入庫再改 true */
export const STREET_PASSERBY_READY: boolean = false;

/** 腳底在 footY（畫面中心為 0）時，小人該多高 */
export function streetFigureHeight(viewH: number, portrait: boolean, footY: number): number {
    const from = portrait ? PORTRAIT_WALK_BOTTOM : LANDSCAPE_WALK_BOTTOM;
    const to = portrait ? PORTRAIT_WALK_TOP : LANDSCAPE_WALK_TOP;
    const frac = portrait ? STREET_FIGURE_FRAC.portrait : STREET_FIGURE_FRAC.landscape;
    const at = (footY + viewH / 2) / viewH;
    const far = Math.min(1, Math.max(0, (at - from) / (to - from)));
    return viewH * (frac.near + (frac.far - frac.near) * far);
}

/** 前後錯開的深度順序（0＝最靠近鏡頭、1＝最遠）：相鄰兩人一定一前一後，不會排成一列 */
const DEPTH_PATTERN = [0.12, 0.78, 0.4, 0.98, 0.24, 0.62] as const;

export interface StreetPerson { readonly id: string; readonly sceneId: string }

/**
 * 大街站位：左右平均散開、前後錯開。大致照所在店家由左到右排，所以人還是靠近他要去的店。
 * 每人附一塊自己的走動範圍，走動時也不會擠到一起。
 */
export function spreadStreetPeople(people: readonly StreetPerson[], layout: StreetLayout): Record<string, { x: number; y: number; yard: Rect }> {
    const g = layout.ground;
    const centerX: Record<string, number> = {};
    for (const c of layout.cells) centerX[c.sceneId] = c.cell.x + c.cell.w / 2;
    const sorted = people.slice().sort((a, b) => (centerX[a.sceneId] ?? 0) - (centerX[b.sceneId] ?? 0) || (a.id < b.id ? -1 : 1));
    const slotW = g.w / Math.max(1, sorted.length);
    const out: Record<string, { x: number; y: number; yard: Rect }> = {};
    sorted.forEach((p, i) => {
        const x = g.x + slotW * (i + 0.5);
        const y = g.y + g.h * DEPTH_PATTERN[i % DEPTH_PATTERN.length];
        const band = g.h * 0.1;
        const y0 = Math.max(g.y, y - band);
        out[p.id] = { x, y, yard: { x: g.x + slotW * i, y: y0, w: slotW, h: Math.min(g.y + g.h, y + band) - y0 } };
    });
    return out;
}

/** 點到誰：點在身體範圍內的人裡，挑站得最靠近鏡頭（畫面上蓋住別人）的那位 */
export function pickFigureAt<T extends { x: number; y: number; h: number }>(px: number, py: number, figures: readonly T[]): T | null {
    let best: T | null = null;
    for (const f of figures) {
        if (Math.abs(px - f.x) > f.h * 0.36 || py < f.y - f.h * 0.06 || py > f.y + f.h * 1.05) continue;
        if (!best || f.y < best.y) best = f;
    }
    return best;
}

/** 頭像欄一頁放不下時的分頁：最後一格留給「看下一批」 */
export function avatarColumnPage<T>(items: readonly T[], capacity: number, page: number): { items: T[]; rest: number } {
    if (capacity <= 0) return { items: [], rest: items.length };
    if (items.length <= capacity) return { items: items.slice(), rest: 0 };
    const per = Math.max(1, capacity - 1);
    const pages = Math.ceil(items.length / per);
    const start = (((page % pages) + pages) % pages) * per;
    const shown = items.slice(start, start + per);
    return { items: shown, rest: items.length - shown.length };
}
