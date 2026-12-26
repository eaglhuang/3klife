/**
 * LifeVenueSpotLayout — 直拿店內「這裡能做什麼」圓鈕版面（純函式，不依賴 cc、無中文）
 *
 * 座標＝畫面中心為原點、y 往上；Rect 的 x、y 是左下角。
 * 直拿店內不直接擺熱點，全部收進右下一顆圓鈕（不壓鈕與卡、不進畫面上方三分之一），點開是貼著圓鈕往上展開的小面板（見 venueMenuSheet）。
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

export interface VenueMenuSheet {
    /** 小面板外框（場景座標，左下角為 Rect 原點） */
    panel: Rect;
    /** 標題列（在面板上緣，不捲） */
    title: Rect;
    /** 項目可視窗（捲動時只在這裡面露出） */
    view: Rect;
    /** 與項目同順序；位置是「未捲動」時的場景座標（第一項貼可視窗上緣） */
    items: Rect[];
    /** 項目總高（不含內距） */
    contentH: number;
    /** 項目超過可視窗、要能捲 */
    scrollable: boolean;
}

/** 面板寬上限（占畫面寬）：橫拿 35%、直拿 70%；寬度目標 240 CSS px，超過上限就取上限 */
export const VENUE_MENU_MAX_W_RATIO = { landscape: 0.35, portrait: 0.7 } as const;
/** 面板高上限（占畫面高） */
export const VENUE_MENU_MAX_H_RATIO = 0.5;

/**
 * 「這裡能做什麼」小面板：貼著右下圓鈕（anchor）往上展開，右緣對齊圓鈕右緣；不壓圓鈕、不蓋滿畫面。
 * 每項高 56 CSS px；高度隨項目數，超過畫面一半（或圓鈕上方可用空間）就捲動。u＝短邊/390（CSS px）。
 * 沒有項目（count＝0）時面板只剩標題列。
 */
export function venueMenuSheet(w: number, h: number, count: number, anchor: Rect): VenueMenuSheet {
    const u = Math.min(w, h) / 390;
    const landscape = w > h;
    const edge = 8 * u;
    const pad = 10 * u;
    const gap = 8 * u;
    const rowH = 56 * u;
    const titleH = 34 * u;
    const ratio = landscape ? VENUE_MENU_MAX_W_RATIO.landscape : VENUE_MENU_MAX_W_RATIO.portrait;
    const panelW = Math.min(w * ratio, 240 * u);
    const contentH = count > 0 ? count * rowH + (count - 1) * gap : 0;
    // 圓鈕上緣往上可用的高度（上緣留 edge），再與畫面一半取小
    const bottom = anchor.y + anchor.h + edge * 0.75;
    const room = h / 2 - edge - bottom;
    const maxH = Math.max(0, Math.min(h * VENUE_MENU_MAX_H_RATIO, room));
    const fullH = pad * 2 + titleH + contentH;
    const panelH = Math.min(fullH, maxH);
    const scrollable = fullH > maxH;
    // 右緣對齊圓鈕右緣，並限制在畫面內
    const x = Math.max(-w / 2 + edge, Math.min(anchor.x + anchor.w - panelW, w / 2 - edge - panelW));
    const panel: Rect = { x, y: bottom, w: panelW, h: panelH };
    const title: Rect = { x: x + pad, y: bottom + panelH - pad - titleH, w: panelW - pad * 2, h: titleH };
    const view: Rect = { x: x + pad, y: bottom + pad, w: panelW - pad * 2, h: Math.max(0, panelH - pad * 2 - titleH) };
    const top = view.y + view.h;
    const items: Rect[] = [];
    for (let i = 0; i < count; i++) {
        items.push({ x: view.x, y: top - (i + 1) * rowH - i * gap, w: view.w, h: rowH });
    }
    return { panel, title, view, items, contentH, scrollable };
}
