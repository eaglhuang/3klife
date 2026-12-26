/**
 * LifeVenueSpotLayout — 直拿店內練習熱點版面（純函式，不依賴 cc、無中文）
 *
 * 座標＝畫面中心為原點、y 往上；Rect 的 x、y 是左下角。
 * 直接擺的熱點最多 VENUE_SPOT_MAX 個，彼此不疊、不壓人與鈕、不進畫面上方三分之一；放不下就不擺，
 * 改收進「這裡能做什麼」圓鈕。
 */
import { rectsOverlap, type Rect } from './LifeFindButtonLayout';

export const VENUE_SPOT_MAX = 2;

export interface VenueSpotLayout {
    /** 與 wants 同順序；null＝不直接擺（收進清單） */
    spots: (Rect | null)[];
    /** 清單圓鈕；null＝不需要（全部擺得下）或連鈕都沒地方放 */
    button: Rect | null;
}

/** 熱點與圓鈕的最高點（上方三分之一以下） */
export function venueSpotCeiling(h: number): number {
    return h / 2 - h / 3;
}

/** 離 want 最近、不壓 blockers、在畫面內且不超過上限的位置 */
function nearestFree(want: Rect, blockers: readonly Rect[], w: number, h: number, gap: number): Rect | null {
    const top = venueSpotCeiling(h);
    const inX = (x: number): number => Math.max(-w / 2, Math.min(w / 2 - want.w, x));
    const inY = (y: number): number => Math.max(-h / 2, Math.min(top - want.h, y));
    const xs = [want.x, -w / 2, w / 2 - want.w];
    const ys = [want.y, -h / 2, top - want.h];
    for (const b of blockers) {
        xs.push(b.x - want.w - gap, b.x + b.w + gap);
        ys.push(b.y - want.h - gap, b.y + b.h + gap);
    }
    let best: Rect | null = null;
    let dist = Infinity;
    for (const rx of xs) {
        for (const ry of ys) {
            const c = { x: inX(rx), y: inY(ry), w: want.w, h: want.h };
            const d = Math.hypot(c.x - want.x, c.y - want.y);
            if (d < dist && !blockers.some((b) => rectsOverlap(c, b))) { best = c; dist = d; }
        }
    }
    return best;
}

/**
 * wants：各熱點想放的位置與大小；buttons：畫面上的鈕與卡（絕不壓）；people：人（絕不壓，只有圓鈕實在沒位置時例外）。
 * buttonD：清單圓鈕直徑；gap：彼此間距。
 */
export function portraitSpotLayout(w: number, h: number, wants: readonly Rect[], buttons: readonly Rect[], people: readonly Rect[], buttonD: number, gap: number): VenueSpotLayout {
    const place = (taken: Rect[]): (Rect | null)[] => {
        let count = 0;
        return wants.map((want) => {
            if (count >= VENUE_SPOT_MAX) return null;
            const r = nearestFree(want, [...buttons, ...people, ...taken], w, h, gap);
            if (r) { taken.push(r); count++; }
            return r;
        });
    };
    const all = place([]);
    if (all.every((r) => !!r)) return { spots: all, button: null };
    const want: Rect = { x: w / 2 - buttonD - gap, y: venueSpotCeiling(h) - buttonD, w: buttonD, h: buttonD };
    const button = nearestFree(want, [...buttons, ...people], w, h, gap) ?? nearestFree(want, buttons, w, h, gap);
    return { spots: place(button ? [button] : []), button };
}
