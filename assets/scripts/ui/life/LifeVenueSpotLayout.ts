/**
 * LifeVenueSpotLayout — 直拿店內「這裡能做什麼」圓鈕版面（純函式，不依賴 cc、無中文）
 *
 * 座標＝畫面中心為原點、y 往上；Rect 的 x、y 是左下角。
 * 直拿店內不直接擺熱點，全部收進右下一顆圓鈕（不壓鈕與卡、不進畫面上方三分之一），點開是貼底滿寬清單。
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
 * 圓鈕固定在右下角：信封左邊、底列正上方（各店同一位置，不隨人跑）。只讓開鈕、卡、頭像欄（buttons，含信封與底列）。
 * mail＝信封預設位置；d：圓鈕直徑；gap：間距。
 * figures＝人物點擊框（點圓鈕時人物優先）：先找整顆不壓人的位置，再退而求中心那半塊不壓人，都沒有就照舊不管人物。
 */
export function venueListButtonRect(w: number, h: number, mail: Rect, buttons: readonly Rect[], d: number, gap: number, figures: readonly Rect[] = []): Rect | null {
    const want: Rect = { x: mail.x - d - gap, y: mail.y, w: d, h: d };
    if (figures.length > 0) {
        // 中心半塊不壓人＝整顆不壓「四邊各內縮 d/4 的人物框」
        const k = d / 4;
        const cores = figures.map((f) => ({ x: f.x + k, y: f.y + k, w: Math.max(0, f.w - 2 * k), h: Math.max(0, f.h - 2 * k) }));
        const clear = nearestFree(want, [...buttons, ...figures], w, h, gap) ?? nearestFree(want, [...buttons, ...cores], w, h, gap);
        if (clear) return clear;
    }
    return nearestFree(want, buttons, w, h, gap);
}

export interface VenueListSheet {
    panel: Rect;
    title: Rect;
    /** 與項目同順序 */
    items: Rect[];
    close: Rect;
}

/** 清單面板：貼底滿寬、高度剛好包住內容；超過三項分兩欄（落單的最後一項佔滿寬）。u＝短邊/390（CSS px） */
export function venueListSheet(w: number, h: number, count: number): VenueListSheet {
    const u = Math.min(w, h) / 390;
    const pad = 12 * u;
    const gap = 8 * u;
    const rowH = 52 * u;
    const titleH = 36 * u;
    const cols = count > 3 ? 2 : 1;
    const rows = Math.ceil(count / cols);
    const full = w - pad * 2;
    const colW = (full - gap * (cols - 1)) / cols;
    const height = pad * 2 + titleH + gap + rows * (rowH + gap) + rowH;
    const bottom = -h / 2;
    const top = bottom + height;
    const title: Rect = { x: -w / 2 + pad, y: top - pad - titleH, w: full, h: titleH };
    const items: Rect[] = [];
    for (let i = 0; i < count; i++) {
        const alone = i === count - 1 && i % cols === 0;
        items.push({ x: -w / 2 + pad + (i % cols) * (colW + gap), y: title.y - (Math.floor(i / cols) + 1) * (rowH + gap), w: alone ? full : colW, h: rowH });
    }
    return { panel: { x: -w / 2, y: bottom, w, h: height }, title, items, close: { x: -w / 2 + pad, y: bottom + pad, w: full, h: rowH } };
}
