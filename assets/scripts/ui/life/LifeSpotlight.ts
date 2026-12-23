/**
 * LifeSpotlight — 小劇場聚光圈的像素與外圍矩形（純函式，不 import cc）。
 * 貼圖：黑色、中心 alpha 0、smoothstep 漸暗，邊界整圈剛好等於暗幕 alpha；
 * 貼圖以外的畫面用四塊同色同 alpha、互不重疊的矩形補滿。
 */
export const SPOT_TEX_SIZE = 256;
export const SPOT_DIM_ALPHA = 100;
/** 全透明中心占半徑的比例 */
const SPOT_INNER = 0.45;

export function spotlightPixels(size: number, dimAlpha: number): Uint8Array {
    const data = new Uint8Array(size * size * 4);
    const c = (size - 1) / 2;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const t = Math.min(1, Math.max(0, (Math.hypot(x - c, y - c) / c - SPOT_INNER) / (1 - SPOT_INNER)));
            data[(y * size + x) * 4 + 3] = Math.round(dimAlpha * t * t * (3 - 2 * t));
        }
    }
    return data;
}

export interface SpotBox { x: number; y: number; w: number; h: number }

/** 貼圖要放的正方形（整數邊界，避免接縫）；畫面座標原點在中央 */
export function spotlightSquare(spot: SpotBox): SpotBox {
    const side = Math.round(Math.max(spot.w, spot.h) * 0.85) * 2;
    return { x: Math.round(spot.x + spot.w / 2) - side / 2, y: Math.round(spot.y + spot.h / 2) - side / 2, w: side, h: side };
}

/** 正方形以外、到 ±w／±h（比畫面大一倍）的四塊矩形 */
export function spotlightSurround(sq: SpotBox, w: number, h: number): SpotBox[] {
    const l = Math.min(-Math.ceil(w), sq.x);
    const r = Math.max(Math.ceil(w), sq.x + sq.w);
    const b = Math.min(-Math.ceil(h), sq.y);
    const t = Math.max(Math.ceil(h), sq.y + sq.h);
    return [
        { x: l, y: sq.y + sq.h, w: r - l, h: t - sq.y - sq.h },
        { x: l, y: b, w: r - l, h: sq.y - b },
        { x: l, y: sq.y, w: sq.x - l, h: sq.h },
        { x: sq.x + sq.w, y: sq.y, w: r - sq.x - sq.w, h: sq.h },
    ].filter((q) => q.w > 0 && q.h > 0);
}
