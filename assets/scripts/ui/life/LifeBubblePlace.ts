/**
 * LifeBubblePlace — 頭上泡泡放哪裡（純函式，不依賴 cc）
 *
 * 整個泡泡夾在畫面內；旁邊已經有泡泡就一高一低（不互蓋、不同高）；尾巴指向說話者。
 * 座標都是街的座標（y 向上），x／y 是泡泡左下角。
 */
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
