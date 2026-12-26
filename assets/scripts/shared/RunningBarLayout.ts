/**
 * RunningBarLayout — 直拿大廳「進行中任務」小條與展開清單的版面（使用者 iPhone 實機回報 1226）。
 * 左下原點、設計單位；小條與季報信箱同一列，在推進一季那排上面。
 */
export interface BarRect { x: number; y: number; w: number; h: number }

/** 推進一季那排上緣再留 16（與信箱入口同一個下緣） */
export const RUNNING_BAR_BOTTOM = 302;
const SIDE = 20;
const GAP = 16;
const MAILBOX_WIDTH = 270;
const TOUCH_CSS = 44;

/** px＝1 css px 是幾個設計單位 */
export function runningBarRects(canvasW: number, px: number, count: number): { bar: BarRect; items: BarRect[] } {
    const h = Math.ceil(TOUCH_CSS * px);
    const bar = { x: SIDE, y: RUNNING_BAR_BOTTOM, w: canvasW - SIDE * 2 - MAILBOX_WIDTH - GAP, h };
    const items = Array.from({ length: count }, (_, i) => ({ x: SIDE, y: bar.y + (i + 1) * (h + Math.ceil(4 * px)), w: bar.w, h }));
    return { bar, items };
}
