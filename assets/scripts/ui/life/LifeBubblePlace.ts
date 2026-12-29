/**
 * LifeBubblePlace — 頭上泡泡放哪裡（純函式，不依賴 cc）
 *
 * 整個泡泡夾在畫面內；旁邊已經有泡泡就一高一低（不互蓋、不同高）；尾巴指向說話者。
 * 座標都是街的座標（y 向上），x／y 是泡泡左下角。
 */
import { longStreetFit } from './LifeStreetStyle';

export interface BubbleRect { x: number; y: number; w: number; h: number }
export interface BubbleView { l: number; r: number; b: number; t: number }

export const BUBBLE_MARGIN = 8;
const STACK_GAP = 8;

export interface BubblePlacement {
    x: number;
    y: number;
    /** 尾巴尖端（指向說話者） */
    tipX: number;
    tipY: number;
}

/** 重疊，或左右相鄰卻幾乎同高（看起來像一排） */
export function bubbleConflict(a: BubbleRect, b: BubbleRect): boolean {
    const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    return overlap || Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.5;
}

export function placeBubble(speakerX: number, headY: number, w: number, h: number, view: BubbleView, others: readonly BubbleRect[]): BubblePlacement {
    const lo = view.l + BUBBLE_MARGIN;
    const x = Math.max(lo, Math.min(view.r - BUBBLE_MARGIN - w, speakerX - w / 2));
    const clampY = (v: number): number => Math.max(view.b + BUBBLE_MARGIN, Math.min(view.t - BUBBLE_MARGIN - h, v));
    const free = (v: number): boolean => others.every((o) => !bubbleConflict({ x, y: v, w, h }, o));
    let y = clampY(headY);
    if (!free(y)) {
        let best: number | null = null;
        const take = (v: number): void => {
            if (free(v) && (best === null || Math.abs(v - headY) < Math.abs(best - headY))) best = v;
        };
        // 先往上疊（往下會蓋到人臉），上面放不下才往下
        others.forEach((o) => take(clampY(o.y + o.h + STACK_GAP)));
        if (best === null) others.forEach((o) => take(clampY(o.y - h - STACK_GAP)));
        if (best !== null) y = best;
    }
    const tipX = Math.max(view.l + BUBBLE_MARGIN, Math.min(view.r - BUBBLE_MARGIN, speakerX));
    return { x, y, tipX, tipY: headY - 8 };
}

/** 街上不會動的店招（餅攤牌子、長街店名牌）：泡泡要避開，回傳的矩形與 view.crowd 同一座標系 */
export function streetFixedRects(sign: BubbleRect | null, shops: readonly BubbleRect[]): BubbleRect[] {
    return (sign ? [sign] : []).concat(shops.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h })));
}

/** 長街上一家店（地圖單位寬）在螢幕上的寬：和長街底圖同一倍率（longStreetFit）乘世界層縮放 */
export function shopScreenWidth(mapW: number, worldW: number, viewH: number, zoom: number): number {
    return mapW * longStreetFit(worldW, viewH).k * zoom;
}

/** 直屏路人泡泡寬上限＝店面寬；但至少要放得下一個字（字級不縮）加左右內距 */
export function chatterBubbleMaxW(shopW: number, font: number, padX: number): number {
    return Math.max(shopW, font + padX * 2);
}

/** 擺不下時依序縮小的倍率 */
const CLEAR_SCALES = [1, 0.85, 0.72] as const;

/**
 * 不蓋住 crowd（街坊、狗）的落點：往旁邊或往上挪，再不行就縮小；都擺不下回 null（那一則先不顯示）。
 * 上方擺不下換到腳下（給了 below 時）；不蓋到自己的臉。沒有 crowd 時同 placeBubble。
 */
export function placeBubbleClear(
    speakerX: number, headY: number, w: number, h: number, view: BubbleView,
    others: readonly BubbleRect[], crowd: readonly BubbleRect[],
    /** 說話者下方可放的上緣：上方擺不下時換到腳下 */
    below?: number,
): (BubblePlacement & { scale: number }) | null {
    if (!crowd.length) return { ...placeBubble(speakerX, headY, w, h, view, others), scale: 1 };
    for (const scale of CLEAR_SCALES) {
        const bw = w * scale;
        const bh = h * scale;
        const clampX = (v: number): number => Math.max(view.l + BUBBLE_MARGIN, Math.min(view.r - BUBBLE_MARGIN - bw, v));
        const clampY = (v: number): number => Math.max(view.b + BUBBLE_MARGIN, Math.min(view.t - BUBBLE_MARGIN - bh, v));
        const floor = Math.min(headY, clampY(headY));
        const xs = [speakerX - bw / 2, speakerX - bw * 1.1, speakerX + bw * 0.1];
        const ys = [headY];
        crowd.forEach((c) => { xs.push(c.x - bw - STACK_GAP, c.x + c.w + STACK_GAP); ys.push(c.y + c.h + STACK_GAP); });
        others.forEach((o) => ys.push(o.y + o.h + STACK_GAP));
        let best: { x: number; y: number; cost: number } | null = null;
        for (const rawX of xs) {
            const x = clampX(rawX);
            // 離說話者太遠，尾巴指不到
            if (speakerX < x - bw * 0.25 || speakerX > x + bw * 1.25) continue;
            for (const rawY of below === undefined ? ys : ys.concat(below - bh)) {
                const y = clampY(rawY);
                if (y < floor && !(below !== undefined && y <= below - bh)) continue;
                const box = { x, y, w: bw, h: bh };
                if (crowd.some((c) => box.x < c.x + c.w && c.x < box.x + box.w && box.y < c.y + c.h && c.y < box.y + box.h)) continue;
                if (others.some((o) => bubbleConflict(box, o))) continue;
                // 腳下是最後手段
                const cost = Math.abs(x + bw / 2 - speakerX) + Math.abs(y - headY) + (y < floor ? 1e6 : 0);
                if (!best || cost < best.cost) best = { x, y, cost };
            }
        }
        if (best) {
            const tipX = Math.max(view.l + BUBBLE_MARGIN, Math.min(view.r - BUBBLE_MARGIN, speakerX));
            const under = below !== undefined && best.y <= below - bh && best.y < floor;
            return { x: best.x, y: best.y, tipX, tipY: under ? below + STACK_GAP : headY - 8, scale };
        }
    }
    return null;
}

/**
 * 頭像右上角的小泡泡（有故事／有戲）：先貼右上角，會蓋到別人的臉或固定介面、超出畫面才換左上、正上、兩側、下方。
 * (cx, cy, r)＝說話者的頭（圓心與半徑）；回傳泡泡左下角。全都擺不下就用右上角夾回畫面內。
 */
export function placeCornerBadge(
    cx: number, cy: number, r: number, w: number, h: number, view: BubbleView, avoid: readonly BubbleRect[],
): { x: number; y: number } {
    // 圓周 45 度角：貼著頭但不蓋臉
    const c = r * Math.SQRT1_2;
    const spots = [
        { x: cx + c, y: cy + c },
        { x: cx - c - w, y: cy + c },
        { x: cx - w / 2, y: cy + r },
        { x: cx + r, y: cy - h / 2 },
        { x: cx - r - w, y: cy - h / 2 },
        { x: cx + c, y: cy - c - h },
        { x: cx - c - w, y: cy - c - h },
    ];
    const ok = spots.find((p) => p.x >= view.l && p.x + w <= view.r && p.y >= view.b && p.y + h <= view.t
        && !avoid.some((a) => p.x < a.x + a.w && a.x < p.x + w && p.y < a.y + a.h && a.y < p.y + h));
    if (ok) return ok;
    return { x: Math.max(view.l, Math.min(view.r - w, spots[0].x)), y: Math.max(view.b, Math.min(view.t - h, spots[0].y)) };
}
