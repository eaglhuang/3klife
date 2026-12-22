/**
 * LifeSwipeHintShape — 「往右滑還有 N 家」底板的圓角半徑與重畫判斷（純函式，不依賴 cc）
 *  - 半徑約為高度一半，上限 12 CSS px（CSS px＝畫布短邊÷390）；
 *  - 只在底板尺寸或半徑改變時才需要重畫，文字變了不算。
 */

export const SWIPE_HINT_RADIUS_MAX_CSS = 12;

export function swipeHintRadius(bgH: number, css: number): number {
    return Math.max(0, Math.min(bgH / 2, SWIPE_HINT_RADIUS_MAX_CSS * css));
}

export class SwipeHintShapeCache {
    private key = '';
    /** 回傳是否需要重畫（尺寸或半徑與上次不同才 true） */
    update(bgW: number, bgH: number, radius: number): boolean {
        const next = `${bgW}|${bgH}|${radius}`;
        if (next === this.key) return false;
        this.key = next;
        return true;
    }
    reset(): void {
        this.key = '';
    }
}
