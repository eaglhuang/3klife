/**
 * LifeVenueFigureHit.ts — 店內小人點擊範圍（純計算，不碰 cc）
 *
 *  - 點擊框只取身體中間的 6 成寬（透明邊不算），但寬高都不小於 44 px（手指可點的最小熱區）。
 *  - 圖的顯示大小不變；這裡只算點擊框。
 *  - 框重疊時：當班武將（有 jobIcon）優先；同為當班或同為一般，依 y 順序，靠前（order 大）的人優先。
 */

export interface VenueHitBox { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

export const VENUE_HIT_MIN_PX = 44;
export const VENUE_HIT_WIDTH_FRAC = 0.6;

/**
 * 依身體中線 cx、底邊 bottomY（腳底或座位底）、整張圖寬高算點擊框。
 * 寬 = 圖寬 × 0.6（至少 44）；高 = 圖高（至少 44）；框水平置中於 cx。
 */
export function venueHitBox(cx: number, bottomY: number, bodyW: number, bodyH: number): VenueHitBox {
    const w = Math.max(VENUE_HIT_MIN_PX, bodyW * VENUE_HIT_WIDTH_FRAC);
    const h = Math.max(VENUE_HIT_MIN_PX, bodyH);
    return { x: cx - w / 2, y: bottomY, w, h };
}

export function venueHitContains(b: VenueHitBox, px: number, py: number): boolean {
    return px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
}

export interface VenueHitEntry { readonly id: string; readonly box: VenueHitBox; readonly duty: boolean; readonly order: number }

/** 點到的人：先看當班（duty），再看 order 較大（較靠前）；都沒點到回 null */
export function pickVenueHit(hits: readonly VenueHitEntry[], px: number, py: number): string | null {
    let best: VenueHitEntry | null = null;
    for (const h of hits) {
        if (!venueHitContains(h.box, px, py)) continue;
        if (!best || (h.duty && !best.duty) || (h.duty === best.duty && h.order > best.order)) best = h;
    }
    return best ? best.id : null;
}
