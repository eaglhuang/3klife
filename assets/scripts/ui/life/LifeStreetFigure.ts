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
import { streetTopBarH } from './LifePortraitLayout';

/** 小人高度占畫面高的比例：站在走動帶最遠處／最近處（大街透視明顯，遠處約為近處的三分之一）（12/24 放大 15%） */
export const STREET_FIGURE_FRAC = {
    landscape: { far: 0.115, near: 0.345 },
    portrait: { far: 0.0805, near: 0.23 },
} as const;

/** 沒有圖就不出現；使用者 12/22：沒圖不出現；使用者已同意開路人大頭（npc_qheads，12/27） */
export const STREET_PASSERBY_READY: boolean = true;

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
 * avoid＝會蓋住小人的浮層（世界座標、與 layout 同一座標系）：站位不進去。
 * 理想站位若已不互疊、也沒進浮層，就照舊算法輸出（結果不變）；否則改用逐一挑位（找最近的不擠、不進浮層的位置）。
 */
export function spreadStreetPeople(people: readonly StreetPerson[], layout: StreetLayout, viewH: number, avoid: readonly Rect[] = []): Record<string, { x: number; y: number; yard: Rect }> {
    const g = layout.ground;
    const centerX: Record<string, number> = {};
    for (const c of layout.cells) centerX[c.sceneId] = c.cell.x + c.cell.w / 2;
    const sorted = people.slice().sort((a, b) => (centerX[a.sceneId] ?? 0) - (centerX[b.sceneId] ?? 0) || (a.id < b.id ? -1 : 1));
    const slotW = g.w / Math.max(1, sorted.length);
    const portrait = layout.portrait;
    const bandOf = (y: number) => Math.max(g.y, y - g.h * 0.1);
    const topOf = (y: number) => Math.min(g.y + g.h, y + g.h * 0.1);
    const bodyAt = (x: number, y: number): Box => ({ x, y, w: streetBodyWidth(viewH, portrait, y), h: streetFigureHeight(viewH, portrait, y) });
    const hitsAvoid = (b: Box): boolean => avoid.some((r) => boxHitsRect(b, r));
    const idealX = sorted.map((_, i) => g.x + slotW * (i + 0.5));
    const idealY = sorted.map((_, i) => g.y + g.h * DEPTH_PATTERN[i % DEPTH_PATTERN.length]);
    const idealBodies = sorted.map((_, i) => bodyAt(idealX[i], idealY[i]));
    let clean = !idealBodies.some((b) => hitsAvoid(b));
    for (let i = 0; clean && i < idealBodies.length; i++) for (let j = i + 1; j < idealBodies.length; j++) if (bodiesCrowded(idealBodies[i], idealBodies[j])) { clean = false; break; }
    const out: Record<string, { x: number; y: number; yard: Rect }> = {};
    if (clean) {
        sorted.forEach((p, i) => {
            const x = idealX[i];
            const y = idealY[i];
            const y0 = bandOf(y);
            const top = topOf(y);
            // 走動範圍收在自己那一格內（身體最寬的時候是腳在最低處）：鄰居的身體就不會疊上來
            const half = Math.max(0, slotW / 2 - streetBodyWidth(viewH, portrait, y0) / 2);
            out[p.id] = { x, y, yard: { x: x - half, y: y0, w: half * 2, h: top - y0 } };
        });
        return out;
    }
    // 逐一挑位：每人在六個前後排的候選點中，取「離理想位置最近、不擠到已排好的人、不進浮層」的一個
    const placed: { x: number; y: number; body: Box }[] = [];
    const picks = sorted.map((_, i) => {
        const want = i % DEPTH_PATTERN.length;
        const cands: { x: number; y: number; cost: number }[] = [];
        DEPTH_PATTERN.forEach((f, r) => {
            const y = g.y + g.h * f;
            const bw = streetBodyWidth(viewH, portrait, y);
            const step = Math.max(1, bw / 8);
            for (let x = g.x + bw / 2; x <= g.x + g.w - bw / 2 + 1e-6; x += step) {
                cands.push({ x, y, cost: Math.abs(x - idealX[i]) + Math.abs(r - want) * slotW * 0.5 });
            }
        });
        cands.sort((a, b) => a.cost - b.cost || a.x - b.x || a.y - b.y);
        const ok = cands.find((c) => {
            const b = bodyAt(c.x, c.y);
            return !hitsAvoid(b) && !placed.some((q) => bodiesCrowded(q.body, b));
        });
        const pick = ok ?? { x: idealX[i], y: idealY[i] };
        placed.push({ x: pick.x, y: pick.y, body: bodyAt(pick.x, pick.y) });
        return pick;
    });
    // 走動範圍：不跨到鄰居的那一半、不進浮層（與鄰居同一高度帶才有影響）
    sorted.forEach((p, i) => {
        const { x, y } = picks[i];
        const y0 = bandOf(y);
        const top = topOf(y);
        const bwMax = streetBodyWidth(viewH, portrait, y0);
        const spanLo = y0;
        const spanHi = top + streetFigureHeight(viewH, portrait, y0);
        let lo = g.x + bwMax / 2;
        let hi = g.x + g.w - bwMax / 2;
        picks.forEach((q, j) => {
            if (j === i) return;
            const bq = streetBodyWidth(viewH, portrait, bandOf(q.y));
            const hq = streetFigureHeight(viewH, portrait, bandOf(q.y));
            if (q.y >= spanHi || q.y + hq <= spanLo) return;
            const mid = (q.x + x) / 2;
            const gap = (bwMax + bq) / 4;
            if (q.x < x) lo = Math.max(lo, mid + gap);
            else if (q.x > x) hi = Math.min(hi, mid - gap);
        });
        for (const r of avoid) {
            if (r.y + r.h <= spanLo || r.y >= spanHi) continue;
            const rc = r.x + r.w / 2;
            if (rc < x) lo = Math.max(lo, r.x + r.w + bwMax / 2);
            else hi = Math.min(hi, r.x - bwMax / 2);
        }
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
        out[p.id] = { x, y, yard: { x: lo, y: y0, w: hi - lo, h: top - y0 } };
    });
    return out;
}

/** 身體矩形（腳在 y、中心在 x）與矩形（左下角原點）是否有重疊 */
function boxHitsRect(b: Box, r: Rect): boolean {
    const bl = b.x - b.w / 2;
    const br = b.x + b.w / 2;
    return bl < r.x + r.w && r.x < br && b.y < r.y + r.h && r.y < b.y + b.h;
}

interface Box { x: number; y: number; w: number; h: number }

/** 身體寬約為身高的 0.7（與點選範圍同一個比例） */
export const BODY_W_FRAC = 0.7;

/** 小劇場兩人中心距占身高的比例：一身寬（0.7）再多留一點，不會互相擋住 */
export const STAGE_GAP_BODY = 0.95;

export function streetBodyWidth(viewH: number, portrait: boolean, footY: number): number {
    return BODY_W_FRAC * streetFigureHeight(viewH, portrait, footY);
}

/** 兩人身體水平重疊是否超過較窄那位寬度的 15%（且上下有重疊） */
export function bodiesCrowded(a: { x: number; y: number; h: number; w: number }, b: { x: number; y: number; h: number; w: number }): boolean {
    const hOv = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
    const vOv = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return hOv > 0.15 * Math.min(a.w, b.w) && vOv > 0;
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
/** 直式頂欄較矮，提示貼著頂欄下緣，下面還要排頭像欄 */
export const CHIP_TOP_FRAC_PORTRAIT = 0.072;
export const CHIP_MAX_BOTTOM_FRAC = 0.21;
/** 任務條頂緣與頂欄底緣的空隙（占畫面高） */
export const CHIP_BELOW_BAR_GAP_FRAC = 0.004;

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
    // 至少貼在頂欄（標題＋日期）底緣下方：直式頂欄隨寬度變高，固定比例會蓋到日期
    const barFrac = streetTopBarH(w, h) / h;
    const topFrac = Math.max(portrait ? CHIP_TOP_FRAC_PORTRAIT : CHIP_TOP_FRAC, barFrac + CHIP_BELOW_BAR_GAP_FRAC);
    const chipH = lines.length * lineHeight + pad * 2;
    return {
        text: lines.join('\n'), fontSize, lineHeight, chipW, chipH, topFrac,
        lineCount: lines.length, fits: topFrac * h + chipH <= CHIP_MAX_BOTTOM_FRAC * h,
    };
}

/** 螢幕座標的框（中心為原點、y 向上；x,y 為左下角） */
export interface ChipRect { x: number; y: number; w: number; h: number }

/** 任務條與店名牌之間的空隙 */
const CHIP_PLATE_GAP = 4;

/**
 * 任務條避開店名牌：與牌子重疊就往下讓到牌子底下（只往下，最多走 plates.length 次）。
 * 不重疊或沒有牌子時原框不動。
 */
export function chipClearOfPlates(chip: ChipRect, plates: readonly ChipRect[]): ChipRect {
    const c: ChipRect = { x: chip.x, y: chip.y, w: chip.w, h: chip.h };
    for (let i = 0; i < plates.length; i++) {
        const hit = plates.filter((p) => c.x < p.x + p.w && p.x < c.x + c.w && c.y < p.y + p.h && p.y < c.y + c.h);
        if (hit.length === 0) break;
        c.y = Math.min(...hit.map((p) => p.y)) - CHIP_PLATE_GAP - c.h;
    }
    return c;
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
