/**
 * LifeVenueSpotLayout — 直拿店內「這裡能做什麼」圓鈕版面（純函式，不依賴 cc、無中文）
 *
 * 座標＝畫面中心為原點、y 往上；Rect 的 x、y 是左下角。
 * 直拿店內不直接擺熱點，全部收進一顆圓鈕：靠右、盡量低，不壓人與鈕、不進畫面上方三分之一（返回、跳過在那裡）。
 */
import { rectsOverlap, type Rect } from './LifeFindButtonLayout';

/** 橫向偏離右緣的代價倍數：寧可往上，也不往左跑 */
const RIGHT_WEIGHT = 3;

/** 圓鈕的最高點（上方三分之一以下） */
export function venueSpotCeiling(h: number): number {
    return h / 2 - h / 3;
}

/** 離 want 最近（橫向加權）、不壓 blockers、在畫面內且不超過上限的位置 */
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
            const d = Math.hypot((c.x - want.x) * RIGHT_WEIGHT, c.y - want.y);
            if (d < dist && !blockers.some((b) => rectsOverlap(c, b))) { best = c; dist = d; }
        }
    }
    return best;
}

/**
 * buttons：畫面上的鈕、卡、頭像欄（絕不壓）；people：人（只有實在沒位置時例外，功能不能不見）。
 * d：圓鈕直徑；gap：與右緣、其他東西的間距。
 */
export function venueListButtonRect(w: number, h: number, buttons: readonly Rect[], people: readonly Rect[], d: number, gap: number): Rect | null {
    const want: Rect = { x: w / 2 - d - gap, y: -h / 2 + gap, w: d, h: d };
    return nearestFree(want, [...buttons, ...people], w, h, gap) ?? nearestFree(want, buttons, w, h, gap);
}
