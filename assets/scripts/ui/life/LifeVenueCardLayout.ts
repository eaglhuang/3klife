/**
 * LifeVenueCardLayout — 店內選中武將時的版面（純函式，不依賴 cc、無中文）
 *
 * 座標＝畫面中心為原點、y 往上；Rect 的 x、y 是左下角。u＝短邊/390（CSS px）。
 * 直拿：狀態卡全寬貼在底部鈕列上方，互動鈕 3×2 貼在卡正上方。
 * 橫拿：狀態卡左下，互動鈕右側 2×3。兩者都不壓 obstacles（畫面上的鈕）。
 */
import { rectsOverlap, unitOf, type Rect } from './LifeFindButtonLayout';
import { RADIAL_ACTIONS, RADIAL_D_CSS, type RadialLayout } from './LifeRadialMenuModel';
import type { UiInsets, UiSize } from '../kit/UiKitLogic';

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

/** 店內信封的觸控邊長（u＝CSS px） */
export const VENUE_ENVELOPE_U = 44;

/**
 * 店內的信封：右上「跳過」鈕正下方（沒有跳過鈕就靠右）；壓到 avoid 就往左讓。
 * headerBottom＝頁首列（含跳過鈕）最下緣；skip＝跳過鈕（畫面座標，中心為原點）
 */
export function venueEnvelopeRect(w: number, h: number, headerBottom: number, avoid: readonly Rect[], skip: Rect | null = null): Rect {
    const u = unitOf(w, h);
    const s = VENUE_ENVELOPE_U * u;
    const x = skip ? Math.min(w / 2 - s, skip.x + (skip.w - s) / 2) : w / 2 - MARGIN * u - s;
    const out: Rect = { x, y: headerBottom - GAP * u - s, w: s, h: s };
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

/**
 * 練習熱點讓位，依序：整個人都不壓（放不下先縮到 minSide 見方再找）→ 只避臉 → 縮小只避臉 → 臉壓最少的位置。
 * 壓到人身上的熱點點下去算點人，所以寧可縮小也不壓身體。
 * 任一步都不壓 avoid（鈕與卡）、不出畫面；原位合格就不動。
 */
export function clearOfFigures(r: Rect, figures: readonly Rect[], w: number, h: number, faces: readonly Rect[], avoid: readonly Rect[] = [], minSide = 0): Rect {
    const small = minSide > 0 ? { x: r.x + (r.w - Math.min(r.w, minSide)) / 2, y: r.y + (r.h - Math.min(r.h, minSide)) / 2, w: Math.min(r.w, minSide), h: Math.min(r.h, minSide) } : r;
    return nearestClear(r, [...figures, ...faces, ...avoid], w, h)
        ?? nearestClear(small, [...figures, ...faces, ...avoid], w, h)
        ?? nearestClear(r, [...faces, ...avoid], w, h)
        ?? nearestClear(small, [...faces, ...avoid], w, h)
        ?? leastCovered(small, faces, avoid, w, h);
}

/**
 * 木牌（看得見）與點擊區一起讓位：點擊區寬高至少 side（44 CSS px），用點擊區去避，木牌置中。
 * 回傳的 hit 是畫面座標。
 */
export function placeSpot(base: Rect, figures: readonly Rect[], w: number, h: number, faces: readonly Rect[], avoid: readonly Rect[], side: number): { node: Rect; hit: Rect } {
    const hw = Math.max(base.w, side);
    const hh = Math.max(base.h, side);
    const hit = clearOfFigures({ x: base.x - (hw - base.w) / 2, y: base.y - (hh - base.h) / 2, w: hw, h: hh }, figures, w, h, faces, avoid, side);
    const nw = Math.min(base.w, hit.w);
    const nh = Math.min(base.h, hit.h);
    return { node: { x: hit.x + (hit.w - nw) / 2, y: hit.y + (hit.h - nh) / 2, w: nw, h: nh }, hit };
}

/** 貼著各矩形邊與畫面邊的候選位置（軸對齊矩形只要有空位，一定有一個貼邊的空位） */
function spotCandidates(r: Rect, blockers: readonly Rect[], w: number, h: number): Rect[] {
    const inX = (x: number): number => Math.max(-w / 2, Math.min(w / 2 - r.w, x));
    const inY = (y: number): number => Math.max(-h / 2, Math.min(h / 2 - r.h, y));
    const xs = [r.x, -w / 2, w / 2 - r.w, ...blockers.flatMap((f) => [f.x - r.w, f.x + f.w])].map(inX);
    const ys = [r.y, -h / 2, h / 2 - r.h, ...blockers.flatMap((f) => [f.y - r.h, f.y + f.h])].map(inY);
    const out: Rect[] = [];
    for (const x of xs) for (const y of ys) out.push({ x, y, w: r.w, h: r.h });
    return out;
}

function nearestClear(r: Rect, blockers: readonly Rect[], w: number, h: number): Rect | null {
    const free = (c: Rect): boolean => c.x >= -w / 2 && c.x + c.w <= w / 2 && c.y >= -h / 2 && c.y + c.h <= h / 2 && !blockers.some((f) => rectsOverlap(c, f));
    if (free(r)) return r;
    let best: Rect | null = null;
    let dist = Infinity;
    for (const c of spotCandidates(r, blockers, w, h)) {
        const d = Math.hypot(c.x - r.x, c.y - r.y);
        if (d < dist && free(c)) { best = c; dist = d; }
    }
    return best;
}

function leastCovered(r: Rect, faces: readonly Rect[], avoid: readonly Rect[], w: number, h: number): Rect {
    const area = (c: Rect, o: Rect): number => Math.max(0, Math.min(c.x + c.w, o.x + o.w) - Math.max(c.x, o.x)) * Math.max(0, Math.min(c.y + c.h, o.y + o.h) - Math.max(c.y, o.y));
    let best = r;
    let cost = Infinity;
    for (const c of spotCandidates(r, [...faces, ...avoid], w, h)) {
        const v = faces.reduce((sum, f) => sum + area(c, f), 0) * 10 + avoid.reduce((sum, f) => sum + area(c, f), 0);
        if (v < cost) { best = c; cost = v; }
    }
    return best;
}

// ── 大街右上返回鈕：位置、信封避讓、視窗與找人鈕層級（純函式，不依賴 cc）──
// 返回鈕的算法與 ui/kit/UiBackButton.ts 的 backButtonCenter 相同（常數由守衛測試比對）。
export const BACK_BUTTON_CSS = 44;
export const BACK_BUTTON_EDGE_CSS = 8;
export const BACK_TOP_PORTRAIT_CSS = 6;

/** 右上返回鈕的矩形；cssScale 同 uiPx：v / cssScale */
export function backButtonBox(host: UiSize, insets: UiInsets, cssScale: number): Rect {
    const px = (v: number): number => v / Math.max(0.01, cssScale);
    const landscape = host.width > host.height;
    const size = px(BACK_BUTTON_CSS);
    const half = size / 2;
    const top = px(landscape ? BACK_BUTTON_EDGE_CSS : BACK_TOP_PORTRAIT_CSS);
    const cx = host.width / 2 - insets.right - px(BACK_BUTTON_EDGE_CSS) - half;
    const cy = host.height / 2 - insets.top - top - half;
    return { x: cx - half, y: cy - half, w: size, h: size };
}

/** 店內信封：表頭最下緣與返回鈕下緣取較低者，信封落在返回鈕正下方；avoid 與返回鈕都避開 */
export function venueEnvelopeClearOfBack(w: number, h: number, headerBottom: number, avoid: readonly Rect[], skip: Rect | null, back: Rect | null): Rect {
    const bottom = back ? Math.min(headerBottom, back.y) : headerBottom;
    return venueEnvelopeRect(w, h, bottom, back ? [...avoid, back] : avoid, skip);
}

/**
 * 返回鈕要關的視窗：子節點層序裡最上面、且 isOpen（真的開著、可見）、有關閉函式的那一個。
 * childNames 只列真的子節點，所以沒有節點的舊登錄不會被選到；沒有就回 null。
 */
export function topPageToClose(childNames: readonly string[], isOpen: (name: string) => boolean, closerKeys: readonly string[]): string | null {
    let top: string | null = null;
    for (let i = 0; i < childNames.length; i++) {
        const n = childNames[i];
        if (closerKeys.indexOf(n) >= 0 && isOpen(n)) top = n;
    }
    return top;
}

/**
 * 找人鈕該放的子節點索引：第一個開著的頁面（pageNames）正下方。
 * childNames 裡未開的節點請傳空字串；沒有開著的頁面回 null（照常放最上面）。
 */
export function findLayerTarget(childNames: readonly string[], selfIndex: number, pageNames: readonly string[]): number | null {
    for (let i = 0; i < childNames.length; i++) {
        if (i === selfIndex) continue;
        if (pageNames.indexOf(childNames[i]) >= 0) return selfIndex < i ? i - 1 : i;
    }
    return null;
}
