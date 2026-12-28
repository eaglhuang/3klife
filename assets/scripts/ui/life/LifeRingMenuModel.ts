/**
 * LifeRingMenuModel — 點人環形選單的純邏輯（不依賴 cc、無中文）：依交情出動作、按鈕排位、旁人讓位。
 * 座標：任一平面，y 往上；unit＝1 CSS px 等於多少設計單位。
 */
import { streetTopBarH, uiUnitH } from './LifePortraitLayout';

export type RingActionId = 'talk' | 'gift' | 'greet' | 'smile' | 'handshake' | 'ask' | 'highfive' | 'hug' | 'pat' | 'apologize' | 'glare' | 'propose' | 'sworn';

export interface RingBondFacts { bond: number; family?: boolean; ownChild?: boolean }

/** 門檻沿用友誼五階（20 相識、40 好友）與宿敵值 -20 */
export const RING_ACQUAINTANCE = 20;
export const RING_FRIEND = 40;
export const RING_HOSTILE = -20;
export const RING_MAX = 6;

/** 超過交情的不列出；固定三顆先放，高階動作優先，最多 6 顆 */
export function ringActions(f: RingBondFacts): RingActionId[] {
    if (!f.family && f.bond <= RING_HOSTILE) return ['apologize', 'glare', 'gift'];
    const out: RingActionId[] = ['talk', 'gift', 'greet'];
    if (f.family) out.push('hug', ...(f.ownChild ? ['pat' as const] : []), 'highfive', 'handshake', 'smile');
    else if (f.bond >= RING_FRIEND) out.push('highfive', 'hug', 'handshake', 'ask', 'smile');
    else if (f.bond >= RING_ACQUAINTANCE) out.push('smile', 'handshake', 'ask');
    else out.push('smile');
    return out.slice(0, RING_MAX);
}

export interface RingRect { x: number; y: number; w: number; h: number } // 左下角＋寬高
export interface RingCircle { x: number; y: number; r: number }
export interface RingPoint { x: number; y: number }

export const RING_D_CSS = 60;
const RING_GAP_CSS = 6;

/** 固定介面（畫面中心為原點）：頂列（返回）、底欄整條，加上呼叫端給的固定鈕與名冊欄 */
export function ringFixedRects(w: number, h: number, buttons: readonly (RingRect | null)[]): RingRect[] {
    const top = streetTopBarH(w, h) + 4;
    const dock = h * 0.03 + uiUnitH(w, h) * 0.11 + 4;
    const out: RingRect[] = [{ x: -w / 2, y: h / 2 - top, w, h: top }, { x: -w / 2, y: -h / 2, w, h: dock }];
    for (const r of buttons) if (r) out.push(r);
    return out;
}

export interface RingInput {
    head: RingCircle;
    area: RingRect;
    /** 名牌、資訊條等不可蓋的區塊 */
    keepOut: readonly RingRect[];
    /** 鄰近旁人與路人的頭（圓），按鈕不壓到 */
    keepOutCircles?: readonly RingCircle[];
    count: number;
    unit: number;
    /** 按鈕中心離頭中心的最遠距離（同單位）；沒給就不限 */
    maxR?: number;
}

export interface RingLayout { d: number; buttons: RingPoint[] }

export function circleHitsRect(c: RingCircle, r: RingRect): boolean {
    const dx = c.x - Math.max(r.x, Math.min(c.x, r.x + r.w));
    const dy = c.y - Math.max(r.y, Math.min(c.y, r.y + r.h));
    return dx * dx + dy * dy < c.r * c.r - 1e-6;
}

export function circlesHit(a: RingCircle, b: RingCircle): boolean {
    return Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - 1e-6;
}

export function circleInside(c: RingCircle, a: RingRect): boolean {
    return c.x - c.r >= a.x && c.x + c.r <= a.x + a.w && c.y - c.r >= a.y && c.y + c.r <= a.y + a.h;
}

/** 左右兩側鏡像排開時，整列往上（下）抬的角度（度） */
const MIRROR_LIFT_DEG = [0, 10, -10, 20, -20, 30, -30, 40, 50, 60];

/** 同一半徑的左右對稱排法（角度，弧度，由左到右）：先朝上的弧，再左右兩側各半（奇數多的一顆放頭頂） */
function mirrored(count: number, step: number): number[][] {
    const out: number[][] = [];
    const top: number[] = [];
    for (let n = 0; n < count; n++) top.push(Math.PI / 2 + ((count - 1) / 2 - n) * step);
    out.push(top);
    const k = Math.floor(count / 2);
    for (const deg of MIRROR_LIFT_DEG) {
        const right: number[] = [];
        for (let j = 0; j < k; j++) right.push((j - (k - 1) / 2) * step + (deg * Math.PI) / 180);
        const all = right.map((a) => Math.PI - a).reverse();
        if (count % 2 === 1) all.push(Math.PI / 2);
        out.push(all.concat(right));
    }
    return out;
}

/** 頭的周圍排一圈：人在中間時左右對稱圍著他，靠邊才轉向畫面內側；擺不下就加大半徑 */
export function ringLayout(i: RingInput): RingLayout {
    const d = RING_D_CSS * i.unit;
    const gap = RING_GAP_CSS * i.unit;
    const free = (p: RingPoint, taken: RingPoint[]): boolean => {
        const c = { x: p.x, y: p.y, r: d / 2 };
        return circleInside(c, i.area) && !circlesHit(c, i.head) && !i.keepOut.some((k) => circleHitsRect(c, k))
            && !(i.keepOutCircles ?? []).some((k) => circlesHit(c, k))
            && !taken.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < d);
    };
    const min = i.head.r + d / 2 + gap;
    // 先在 maxR 內找；畫面邊緣擺不下時放寬到原本的半徑範圍（寧可遠一點，也不蓋到別的東西）
    const reach = min + d * 2.5;
    const place = (radius: number, angles: number[]): RingPoint[] | null => {
        const buttons: RingPoint[] = [];
        for (const a of angles) {
            const p = { x: i.head.x + radius * Math.cos(a), y: i.head.y + radius * Math.sin(a) };
            if (!free(p, buttons)) return null;
            buttons.push(p);
        }
        return buttons;
    };
    for (const far of [Math.min(reach, i.maxR ?? Infinity), reach]) {
        // 先找左右對稱的排法，全部半徑都不行才轉向
        for (let radius = min; radius <= far; radius += 6 * i.unit) {
            const step = 2 * Math.asin(Math.min(1, (d + gap) / (2 * radius)));
            for (const angles of mirrored(i.count, step)) {
                const buttons = place(radius, angles);
                if (buttons) return { d, buttons };
            }
        }
        for (let radius = min; radius <= far; radius += 6 * i.unit) {
            const step = 2 * Math.asin(Math.min(1, (d + gap) / (2 * radius)));
            if (i.count * step > Math.PI * 2) continue;
            for (let k = 0; k <= 36; k++) {
                const turn = (k % 2 === 1 ? (k + 1) / 2 : -k / 2) * (Math.PI / 18);
                const buttons: RingPoint[] = [];
                for (let n = 0; n < i.count; n++) {
                    const a = Math.PI / 2 + turn + ((i.count - 1) / 2 - n) * step;
                    const p = { x: i.head.x + radius * Math.cos(a), y: i.head.y + radius * Math.sin(a) };
                    if (!free(p, buttons)) break;
                    buttons.push(p);
                }
                if (buttons.length === i.count) return { d, buttons };
            }
        }
    }
    // 保底：整個範圍掃格子，取離頭最近的空位
    const cells: RingPoint[] = [];
    for (let y = i.area.y + d / 2; y <= i.area.y + i.area.h - d / 2; y += d + gap) {
        for (let x = i.area.x + d / 2; x <= i.area.x + i.area.w - d / 2; x += d + gap) cells.push({ x, y });
    }
    const near = (p: RingPoint): number => Math.hypot(p.x - i.head.x, p.y - i.head.y);
    cells.sort((a, b) => near(a) - near(b));
    const buttons: RingPoint[] = [];
    for (const p of cells) if (buttons.length < i.count && free(p, buttons)) buttons.push(p);
    return { d, buttons };
}

/** 選單開啟後鏡頭以本人頭為中心推近：旁人的頭先換成推近後的位置再避讓 */
export function ringZoomedHeads(heads: readonly RingCircle[], center: RingPoint, zoom: number): RingCircle[] {
    return heads.map((h) => ({ x: center.x + (h.x - center.x) * zoom, y: center.y + (h.y - center.y) * zoom, r: h.r * zoom }));
}

export interface RingNeighbor extends RingCircle { id: string }
export interface RingShift { id: string; dx: number; dy: number }

/** 被按鈕蓋到的旁人往外讓開（位移最小者優先）；沒位置就不動 */
export function ringPush(layout: RingLayout, head: RingCircle, area: RingRect, neighbors: readonly RingNeighbor[]): RingShift[] {
    const buttons = layout.buttons.map((b) => ({ x: b.x, y: b.y, r: layout.d / 2 }));
    const covered = (c: RingCircle): boolean => buttons.some((b) => circlesHit(b, c));
    const out: RingShift[] = [];
    for (const n of neighbors) {
        if (!covered(n)) continue;
        const base = Math.atan2(n.y - head.y, n.x - head.x);
        const from = Math.hypot(n.x - head.x, n.y - head.y);
        let found: RingShift | null = null;
        for (let extra = 0; !found && extra <= layout.d * 5; extra += layout.d / 6) {
            for (let k = 0; !found && k <= 18; k++) {
                const a = base + (k % 2 === 1 ? (k + 1) / 2 : -k / 2) * (Math.PI / 9);
                const c = { x: head.x + (from + extra) * Math.cos(a), y: head.y + (from + extra) * Math.sin(a), r: n.r };
                if (circleInside(c, area) && !covered(c) && !circlesHit(c, head)) found = { id: n.id, dx: c.x - n.x, dy: c.y - n.y };
            }
        }
        if (found) out.push(found);
    }
    return out;
}

export interface RingSlot { x: number; y: number; w: number; h: number } // 中心＋寬高
/** 下方禮物列：直拿每列 4 格、橫拿 8 格；每格至少 56px，「結束」在最上一列之上。座標以畫面中心為原點；floor＝底下要讓開的高度（從畫面底算） */
export function giftBarSlots(count: number, w: number, h: number, unit: number, floor = 0): { boxes: RingSlot[]; end: RingSlot; panel: RingSlot; height: number } {
    const n = Math.max(1, Math.min(8, count));
    const cols = h > w ? 4 : 8;
    const gap = 6 * unit;
    const cell = Math.min(96 * unit, (w - gap * (cols + 1)) / cols);
    const tall = 60 * unit;
    const rows = Math.ceil(n / cols);
    const bottom = -h / 2 + floor + 12 * unit;
    const boxes: RingSlot[] = [];
    for (let i = 0; i < n; i++) {
        const row = Math.floor(i / cols);
        const inRow = Math.min(cols, n - row * cols);
        boxes.push({ x: (i % cols - (inRow - 1) / 2) * (cell + gap), y: bottom + tall / 2 + (rows - 1 - row) * (tall + gap), w: cell, h: tall });
    }
    const end = { x: 0, y: bottom + tall / 2 + rows * (tall + gap), w: 96 * unit, h: 56 * unit };
    const inner = Math.max(end.w, Math.min(n, cols) * (cell + gap) - gap);
    const top = end.y + end.h / 2;
    const low = bottom - 8 * unit;
    const panel = { x: 0, y: (top + 8 * unit + low) / 2, w: Math.min(w, inner + 16 * unit), h: top + 8 * unit - low };
    return { boxes, end, panel, height: top + 8 * unit + h / 2 };
}

/** 剪影手臂：手的落點（x 以兩人中點為 0、單位＝半身寬；y＝身高比例） */
export interface RingHand { x: number; y: number }
export interface RingShadePose { /** 站定時離中點多遠（半身寬倍數） */ half: number; hands: [RingHand, RingHand]; bow: number }

/** side -1 左、1 右；第一隻是內側手、第二隻是外側手 */
export function ringShadePose(action: RingActionId, side: -1 | 1): RingShadePose {
    const make = (half: number, inner: [number, number] | null, outer: [number, number] | null, bow = 0): RingShadePose => {
        // 沒指定就垂在身側
        const hang = (dir: number): RingHand => ({ x: side * half + dir * 0.75, y: 0.28 });
        return { half, bow, hands: [inner ? { x: inner[0], y: inner[1] } : hang(-side), outer ? { x: outer[0], y: outer[1] } : hang(side)] };
    };
    if (action === 'handshake') return make(1.25, [0, 0.4], null);
    if (action === 'highfive') return make(1.2, [side * 0.08, 1.05], null);
    // 環抱：兩手都伸到對方背後
    if (action === 'hug') return make(0.55, [-side * 1.0, 0.5], [-side * 0.9, 0.34]);
    if (action === 'pat') return make(1.0, side < 0 ? [1.0, 0.98] : null, null);
    if (action === 'greet') return make(1.6, null, [side * 2.55, 0.95]);
    if (action === 'apologize' || action === 'ask') {
        const front = side * 1.5 - side * 0.65;
        return make(1.5, [front, 0.45], [front, 0.42], side < 0 ? (action === 'ask' ? 14 : 30) : 0);
    }
    return make(action === 'glare' ? 1.8 : 1.3, null, null);
}
