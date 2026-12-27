// @spec-source → 出城逛逛 UX「直式-1-大街」＋ Codex 直式樣張（artwork/life-scenes/market-street/street_main_P_base）
/**
 * LifeStreetPortrait — 直拿手機時的大街：底圖照高度鋪滿、街比螢幕寬、左右滑。
 * 純計算，不碰節點。
 */
import type { StreetLayout, Rect } from './LifeStreetModel';

/** 直式底圖寬高比（2160×2340） */
export const PORTRAIT_ART_ASPECT = 2160 / 2340;
export const PORTRAIT_STREET_ART = 'life/scenes/mkt_street_p/spriteFrame';
/** 直式大街底圖：只有秋季換圖，橫式沒有秋景圖 */
export function portraitStreetArt(season: string): string {
    return season === 'autumn' ? 'life/scenes/mkt_street_p_autumn/spriteFrame' : PORTRAIT_STREET_ART;
}
/** 石板路可走的帶（自畫面底部起的比例）：下緣避開按鈕列，上緣在店門台階下 */
export const PORTRAIT_WALK_BOTTOM = 0.16;
export const PORTRAIT_WALK_TOP = 0.48;
/** 橫式：招牌下緣約在 0.56，上緣留出頭像與頭上圖示的高度才不會蓋到招牌 */
export const LANDSCAPE_WALK_BOTTOM = 0.17;
export const LANDSCAPE_WALK_TOP = 0.43;
/** 手指移動超過這個距離就當成滑街，不當點擊 */
export const PAN_TAP_SLOP = 16;

export function portraitStreetWidth(viewW: number, viewH: number): number {
    return viewH > viewW ? Math.max(viewW, viewH * PORTRAIT_ART_ASPECT) : viewW;
}

/** 世界層的水平位移：正值看左邊；夾在兩端不露黑邊 */
export function clampPan(panX: number, worldW: number, viewW: number): number {
    const max = Math.max(0, (worldW - viewW) / 2);
    return Math.min(max, Math.max(-max, panX));
}

/** 拉近到 k 倍時，讓街上的 x 落在畫面中央；不超出街的兩端 */
export function storyCameraX(x: number, k: number, worldW: number, viewW: number): number {
    return clampPan(-x * k, worldW * k, viewW);
}

/** 把整個街區版面壓進石板路那一帶（角色不會走到屋頂與天空上） */
export function squeezeToWalkBand(layout: StreetLayout, viewH: number, from = PORTRAIT_WALK_BOTTOM, to = PORTRAIT_WALK_TOP): StreetLayout {
    const g = layout.ground;
    const bottom = -viewH / 2 + viewH * from;
    const k = (viewH * (to - from)) / g.h;
    const map = (r: Rect): Rect => ({ x: r.x, y: bottom + (r.y - g.y) * k, w: r.w, h: r.h * k });
    return {
        ...layout,
        ground: map(g),
        cells: layout.cells.map((c) => ({ ...c, cell: map(c.cell), building: map(c.building), yard: map(c.yard) })),
    };
}

/** 右邊畫面外還有幾家店（招牌中心超出可視右緣） */
export function shopsOffRight(centersX01: readonly number[], worldW: number, viewW: number, panX: number): number {
    const right = viewW / 2 - panX;
    return centersX01.filter((x) => x * worldW - worldW / 2 > right).length;
}
