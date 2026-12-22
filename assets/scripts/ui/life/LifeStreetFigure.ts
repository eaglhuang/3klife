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

/** 小人高度占畫面高的比例：站在走動帶最遠處／最近處（大街透視明顯，遠處約為近處的三分之一） */
export const STREET_FIGURE_FRAC = {
    landscape: { far: 0.1, near: 0.3 },
    portrait: { far: 0.07, near: 0.2 },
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
export function spreadStreetPeople(people: readonly StreetPerson[], layout: StreetLayout, viewH: number): Record<string, { x: number; y: number; yard: Rect }> {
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
        const top = Math.min(g.y + g.h, y + band);
        // 走動範圍收在自己那一格內（身體最寬的時候是腳在最低處）：鄰居的身體就不會疊上來
        const half = Math.max(0, slotW / 2 - streetBodyWidth(viewH, layout.portrait, y0) / 2);
        out[p.id] = { x, y, yard: { x: x - half, y: y0, w: half * 2, h: top - y0 } };
    });
    return out;
}

/** 身體寬約為身高的 0.7（與點選範圍同一個比例） */
export const BODY_W_FRAC = 0.7;

export function streetBodyWidth(viewH: number, portrait: boolean, footY: number): number {
    return BODY_W_FRAC * streetFigureHeight(viewH, portrait, footY);
}

/** 兩人身體水平重疊是否超過較窄那位寬度的 15%（且上下有重疊） */
export function bodiesCrowded(a: { x: number; y: number; h: number; w: number }, b: { x: number; y: number; h: number; w: number }): boolean {
    const hOv = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
    const vOv = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return hOv > 0.15 * Math.min(a.w, b.w) && vOv > 0;
}

export interface EncounterSpotOpts {
    viewW: number;
    viewH: number;
    portrait: boolean;
    /** 世界層水平位移：畫面座標 = 世界座標 + panX */
    panX: number;
    ground: Rect;
    /** 其他人的身體（世界座標，腳底在 y，身高 h） */
    bodies: readonly { x: number; y: number; h: number }[];
    /** 頭頂上方要放的名牌＋驚嘆號：寬與高（畫面單位） */
    stackW: number;
    stackH: number;
    /** 名牌＋驚嘆號的頂不能超過這個高度（畫面中心為 0，通常是頂欄下緣） */
    topLimit: number;
}

/**
 * 奇遇人物的落點（畫面中心為原點，腳底 y、身高 h）：挑一個身體與頭上標記都不和任何人重疊的空位。
 * 找不到回 null。奇遇人物沒有自己的全身圖，不借武將的圖。
 */
export function encounterSpot(o: EncounterSpotOpts): { x: number; y: number; h: number } | null {
    const fxs = [0.5, 0.3, 0.7, 0.18, 0.82, 0.4, 0.6, 0.1, 0.9];
    const fys = [0.25, 0.4, 0.12, 0.55, 0.7];
    const g = o.ground;
    for (const yf of fys) {
        const y = g.y + g.h * yf;
        const h = streetFigureHeight(o.viewH, o.portrait, y);
        const w = BODY_W_FRAC * h;
        const stackW = Math.max(w, o.stackW);
        const top = y + h + o.stackH;
        if (top > o.topLimit) continue;
        for (const xf of fxs) {
            const sx = (xf - 0.5) * o.viewW;
            if (Math.abs(sx) + stackW / 2 > o.viewW / 2) continue;
            const wx = sx - o.panX;
            const me = { x: wx, y, h: top - y, w: stackW };
            const clash = o.bodies.some((b) => bodiesCrowded(me, { x: b.x, y: b.y, h: b.h, w: streetBodyWidth(o.viewH, o.portrait, b.y) }));
            if (!clash) return { x: sx, y, h };
        }
    }
    return null;
}

/**
 * 大街補位（純函式）：街上人數不到 min 時，從「有本人全身圖、目前不在大街」的候選依序補進來，最多補到 max。
 * 候選順序即優先序（呼叫端已依親密度等排好）；沒有全身圖的候選不會進來，人不夠就停在較少的人數，剩下留給店。
 * 回傳要新增的 id（不含已在街上的人）。
 */
export function fillStreetIds(onStreet: readonly string[], candidates: readonly { id: string; hasFigure: boolean }[], min: number, max: number): string[] {
    const have = new Set(onStreet);
    const out: string[] = [];
    // 補到 min 為止（不超過 max）；已達 min 就不補
    const target = Math.min(max, min);
    for (const c of candidates) {
        if (onStreet.length + out.length >= target) break;
        if (!c.hasFigure || have.has(c.id)) continue;
        have.add(c.id);
        out.push(c.id);
    }
    return out;
}

/** 首訪進度小標：字級與頂欄副標同公式（min(w,h)×0.031）；超過寬度就在第一個「　」換成兩行 */
export const CHIP_TOP_FRAC = 0.122;
export const CHIP_MAX_BOTTOM_FRAC = 0.21;

export interface ProgressChipLayout {
    text: string;
    fontSize: number;
    lineHeight: number;
    chipW: number;
    chipH: number;
    topFrac: number;
    lineCount: number;
    /** 下緣是否在畫面高 21% 以內 */
    fits: boolean;
}

export function progressChipLayout(text: string, w: number, h: number): ProgressChipLayout {
    const portrait = h > w;
    const fontSize = Math.max(20, Math.round(Math.min(w, h) * 0.031));
    const lineHeight = Math.round(fontSize * 1.15);
    const pad = Math.round(fontSize * 0.25);
    const chipW = portrait ? w * 0.8 : Math.min(w * 0.36, 560);
    const oneLine = Array.from(text).length * fontSize * 0.95 <= chipW - pad * 2;
    let lines = [text];
    const sp = text.indexOf('　');
    if (!oneLine && sp >= 0) lines = [text.slice(0, sp), text.slice(sp + 1)];
    const chipH = lines.length * lineHeight + pad * 2;
    return {
        text: lines.join('\n'), fontSize, lineHeight, chipW, chipH, topFrac: CHIP_TOP_FRAC,
        lineCount: lines.length, fits: CHIP_TOP_FRAC * h + chipH <= CHIP_MAX_BOTTOM_FRAC * h,
    };
}

/**
 * 點到誰：點在身體範圍內的人裡，挑站得最靠近鏡頭（畫面上蓋住別人）的那位。
 * minHalfW（選填，預設 0）＝左右點選半寬的下限，遠處小人太小時用來放寬點選；不傳行為不變。
 */
export function pickFigureAt<T extends { x: number; y: number; h: number }>(px: number, py: number, figures: readonly T[], minHalfW = 0): T | null {
    let best: T | null = null;
    for (const f of figures) {
        const halfW = Math.max(f.h * 0.36, minHalfW);
        if (Math.abs(px - f.x) > halfW || py < f.y - f.h * 0.06 || py > f.y + f.h * 1.05) continue;
        if (!best || f.y < best.y) best = f;
    }
    return best;
}
