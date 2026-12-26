/**
 * LifeVenueFigureHit.ts — 店內小人點擊範圍（純計算，不碰 cc）
 *
 *  - 點擊框只取身體中間的 6 成寬（透明邊不算），但寬高都不小於 44 px（手指可點的最小熱區）。
 *  - 圖的顯示大小不變；這裡只算點擊框。
 *  - 框重疊時：前排（order 大）優先。
 *  - 每人保證一塊 VENUE_HIT_MIN_PX 見方、只屬於自己的區域：被前排蓋到沒有時，在自己框內或頭頂上方另劃一塊（venueHitReserves）。
 */

export interface VenueHitBox { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** head＝life-chibi-body-scale 的頭頂（圖高比例、上為 0）；face＝life-chibi-face-box 的 [左, 右, 下巴] */
export interface VenueFaceData {
    readonly bodies: Readonly<Record<string, { readonly head: number }>>;
    readonly faces: Readonly<Record<string, readonly number[]>>;
}

/** 整張全身圖（左下角 left、bottom，寬高 w、h）裡臉的矩形；沒列到的圖取中間六成寬、上方四成 */
export function venueFaceRect(data: VenueFaceData, path: string, left: number, bottom: number, w: number, h: number): VenueHitBox {
    const name = path.replace(/\/(texture|spriteFrame)$/, '').split('/').pop()!.replace(/_chibi$/, '');
    const f = Object.prototype.hasOwnProperty.call(data.faces, name) ? data.faces[name] : [0.2, 0.8, 0.4];
    const head = Object.prototype.hasOwnProperty.call(data.bodies, name) ? data.bodies[name].head : 0;
    return { x: left + w * f[0], y: bottom + h * (1 - f[2]), w: w * (f[1] - f[0]), h: h * (f[2] - head) };
}

/** 最小熱區（設計單位）：手機寬 360 CSS px 對 1080 設計寬，132 ＝ 44 CSS px */
export const VENUE_HIT_MIN_PX = 132;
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

const overlaps = (a: VenueHitBox, b: VenueHitBox): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const overlapArea = (a: VenueHitBox, b: VenueHitBox): number =>
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * 由前排往後排看：自己框內扣掉更前排的框與已劃走的專屬區後，若放不下一塊最小熱區，就另劃一塊。
 * 位置在自己框的左右範圍內、框內或頭頂上方；取被別人蓋最少、其次最靠近自己框頂的位置。
 */
export function venueHitReserves(hits: readonly VenueHitEntry[]): { id: string; box: VenueHitBox }[] {
    const size = VENUE_HIT_MIN_PX;
    const reserves: { id: string; box: VenueHitBox }[] = [];
    const taken: VenueHitBox[] = [];
    for (const h of hits.slice().sort((a, b) => b.order - a.order)) {
        const b = h.box;
        const blocked = [...taken, ...reserves.map((r) => r.box)];
        const xs = [b.x, b.x + b.w - size, b.x + (b.w - size) / 2];
        const ys = [b.y, b.y + b.h - size, b.y + b.h];
        for (const o of blocked) {
            xs.push(o.x - size, o.x + o.w);
            ys.push(o.y - size, o.y + o.h);
        }
        let inside = false;
        let best: VenueHitBox | null = null;
        let cost = Infinity;
        for (const x of xs) {
            if (x < b.x - 1e-6 || x + size > b.x + b.w + 1e-6) continue;
            for (const y of ys) {
                if (y < b.y - 1e-6 || y > b.y + b.h + 1e-6) continue;
                const c = { x, y, w: size, h: size };
                const covered = blocked.reduce((sum, o) => sum + overlapArea(c, o), 0);
                const within = y + size <= b.y + b.h + 1e-6;
                if (covered === 0 && within) inside = true;
                // 盡量別切到前排的頭與腳中線
                const core = hits.filter((o) => o.order > h.order).reduce((sum, o) => {
                    const cx = o.box.x + o.box.w / 2 - size / 4;
                    const band = o.box.h / 4;
                    return sum + overlapArea(c, { x: cx, y: o.box.y, w: size / 2, h: band }) + overlapArea(c, { x: cx, y: o.box.y + o.box.h - band, w: size / 2, h: band });
                }, 0);
                const value = core * 1e12 + covered * 1e6 + Math.abs(b.y + b.h - size - y);
                if (value < cost && !reserves.some((r) => overlaps(r.box, c))) { cost = value; best = c; }
            }
        }
        if (!inside && best) reserves.push({ id: h.id, box: best });
        taken.push(b);
    }
    return reserves;
}

/** 點到的人：先看專屬區，其次框內最前排的人；都沒點到回 null */
export function pickVenueHit(hits: readonly VenueHitEntry[], px: number, py: number, reserves = venueHitReserves(hits)): string | null {
    const own = reserves.find((r) => venueHitContains(r.box, px, py));
    if (own) return own.id;
    let best: VenueHitEntry | null = null;
    for (const h of hits) if (venueHitContains(h.box, px, py) && (!best || h.order > best.order)) best = h;
    return best ? best.id : null;
}
