/**
 * LifeVenueCardLayout — 店內選中武將時的版面（純函式，不依賴 cc、無中文）
 *
 * 座標＝畫面中心為原點、y 往上；Rect 的 x、y 是左下角。u＝短邊/390（CSS px）。
 * 直拿：狀態卡全寬貼在底部鈕列上方，互動鈕 3×2 貼在卡正上方。
 * 橫拿：狀態卡左下，互動鈕右側 2×3。兩者都不壓 obstacles（畫面上的鈕）。
 */
import { rectsOverlap, unitOf, type Rect } from './LifeFindButtonLayout';
import { mailEnvelopeSize } from './LifeMailEnvelopeLayout';
import { RADIAL_ACTIONS, RADIAL_D_CSS, type RadialLayout } from './LifeRadialMenuModel';

const MARGIN = 14;
const GAP = 8;
/** 橫拿狀態卡塞在底部鈕列左邊時的最小寬度（u） */
const MIN_CARD_W = 300;

export interface VenueCardLayout {
    card: Rect;
    /** 互動鈕（x、y 是中心） */
    radial: RadialLayout;
    /** 人物的臉要高於這條線 */
    blockTop: number;
}

/** 從 r.y 往上推到不壓任何鈕 */
function liftAbove(r: Rect, obstacles: readonly Rect[], gap: number): Rect {
    const out = { ...r };
    for (;;) {
        const hit = obstacles.find((o) => rectsOverlap(out, o));
        if (!hit) return out;
        out.y = hit.y + hit.h + gap;
    }
}

/** 橫拿時左側頭像欄（rail＝欄內所有矩形）右緣再留一格間距＝卡的左緣；直拿不用 */
export function venueCardLeftOf(w: number, h: number, rail: readonly Rect[]): number {
    const u = unitOf(w, h);
    return Math.max(-w / 2 + MARGIN * u, ...rail.map((r) => r.x + r.w)) + GAP * u;
}

/** 卡的左緣讓開頭像欄：直拿回 null（直拿不用讓欄）；橫拿回 venueCardLeftOf 的結果 */
export function venueCardLeftFor(w: number, h: number, rail: readonly Rect[]): number | null {
    return h > w ? null : venueCardLeftOf(w, h, rail);
}

/** cardX：橫拿卡的左緣（呼叫端依頭像欄傳入，見 venueCardLeftOf）；不給從畫面左邊留邊距起算 */
export function venueCardLayout(w: number, h: number, obstacles: readonly Rect[] = [], cardX: number | null = null): VenueCardLayout {
    const u = unitOf(w, h);
    const margin = MARGIN * u;
    const gap = GAP * u;
    const d = Math.round(RADIAL_D_CSS * u);
    const step = d + gap;
    const portrait = h > w;
    const cols = portrait ? 3 : 2;
    const rows = RADIAL_ACTIONS.length / cols;
    const blockW = cols * step - gap;
    const blockH = rows * step - gap;
    const floor = -h / 2 + margin;
    let card: Rect;
    let block: Rect;
    if (portrait) {
        card = liftAbove({ x: -w / 2 + margin, y: floor, w: w - margin * 2, h: h * 0.11 }, obstacles, gap);
        block = liftAbove({ x: -blockW / 2, y: card.y + card.h + gap, w: blockW, h: blockH }, obstacles, gap);
    } else {
        block = liftAbove({ x: w / 2 - margin - blockW, y: floor, w: blockW, h: blockH }, obstacles, gap);
        const x = cardX ?? -w / 2 + margin;
        const ch = h * 0.19;
        const cw = Math.min(w * 0.5, h * 0.9, block.x - gap - x);
        const inRow = obstacles.filter((o) => o.y < floor + ch && floor < o.y + o.h);
        const room = Math.min(cw, ...inRow.map((o) => o.x - gap - x));
        card = liftAbove({ x, y: floor, w: room >= MIN_CARD_W * u ? room : cw, h: ch }, obstacles, gap);
    }
    const buttons = RADIAL_ACTIONS.map((id, i) => ({
        id,
        x: block.x + d / 2 + (i % cols) * step,
        y: block.y + d / 2 + (rows - 1 - Math.floor(i / cols)) * step,
    }));
    return { card, radial: { d, buttons }, blockTop: portrait ? block.y + block.h : card.y + card.h };
}

/** 卡開著時的信封：頁首列下方右側；壓到互動鈕就往左讓。headerBottom＝頁首列最下緣 */
export function venueEnvelopeRect(w: number, h: number, headerBottom: number, avoid: readonly Rect[]): Rect {
    const u = unitOf(w, h);
    const size = mailEnvelopeSize(w, h);
    const out: Rect = { x: w / 2 - MARGIN * u - size.w, y: headerBottom - GAP * u - size.h, w: size.w, h: size.h };
    for (;;) {
        const hit = avoid.find((o) => rectsOverlap(out, o));
        if (!hit) return out;
        out.x = hit.x - GAP * u - out.w;
    }
}

/** 開卡時人物鏡頭上移量：讓腰線高過 blockTop；最多畫面高兩成，且最高的頭不頂到頁首 */
export function venueLiftDy(h: number, figures: readonly { footY: number; headY: number }[], blockTop: number): number {
    if (figures.length === 0) return 0;
    const need = Math.max(...figures.map((f) => blockTop - (f.footY + (f.headY - f.footY) * 0.5)));
    const room = Math.min(h * 0.2, h * 0.36 - Math.max(...figures.map((f) => f.headY)));
    return Math.round(Math.max(0, Math.min(need, room)));
}

/** 臉的範圍：人物框上緣往下這個比例 */
const FACE_FRAC = 0.35;

/** 練習熱點讓開人物：原位沒壓到就不動，否則挑最近、在畫面內、誰也不壓的位置；整個人避不開時至少避開臉 */
export function clearOfFigures(r: Rect, figures: readonly Rect[], w: number, h: number): Rect {
    const whole = nearestClear(r, figures, w, h);
    if (whole) return whole;
    return nearestClear(r, figures.map((f) => ({ x: f.x, y: f.y + f.h * (1 - FACE_FRAC), w: f.w, h: f.h * FACE_FRAC })), w, h) ?? r;
}

function nearestClear(r: Rect, figures: readonly Rect[], w: number, h: number): Rect | null {
    const free = (c: Rect): boolean => c.x >= -w / 2 && c.x + c.w <= w / 2 && c.y >= -h / 2 && c.y + c.h <= h / 2
        && !figures.some((f) => rectsOverlap(c, f));
    if (!figures.some((f) => rectsOverlap(r, f))) return r;
    const xs = [r.x, ...figures.flatMap((f) => [f.x - r.w, f.x + f.w])];
    const ys = [r.y, ...figures.flatMap((f) => [f.y - r.h, f.y + f.h])];
    let best: Rect | null = null;
    let dist = Infinity;
    for (const x of xs) {
        for (const y of ys) {
            const c = { x, y, w: r.w, h: r.h };
            const d = Math.hypot(x - r.x, y - r.y);
            if (d < dist && free(c)) { best = c; dist = d; }
        }
    }
    return best;
}
