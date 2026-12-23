// @spec-source → 出城逛逛 UX「直式-1-大街」＋ Codex 直式樣張（artwork/life-scenes/market-street/street_main_P_base）
/**
 * LifeStreetPortrait — 直拿手機時的大街：底圖照高度鋪滿、街比螢幕寬、左右滑。
 * 純計算，不碰節點。
 */
import type { StreetLayout, Rect } from './LifeStreetModel';

/** 直式底圖寬高比（2160×2340） */
export const PORTRAIT_ART_ASPECT = 2160 / 2340;
export const PORTRAIT_STREET_ART = 'life/scenes/mkt_street_p/spriteFrame';
/** 石板路可走的帶（自畫面底部起的比例）：下緣避開按鈕列，上緣在店門台階下 */
export const PORTRAIT_WALK_BOTTOM = 0.16;
export const PORTRAIT_WALK_TOP = 0.48;
/** 橫式：招牌下緣約在 0.56，上緣留出頭像與頭上圖示的高度才不會蓋到招牌 */
export const LANDSCAPE_WALK_BOTTOM = 0.17;
export const LANDSCAPE_WALK_TOP = 0.43;
/** 手指移動超過這個距離就當成滑街，不當點擊 */
export const PAN_TAP_SLOP = 16;

/**
 * 直屏大街攝影機開關（預設關）。開了：直拿時世界高度＝橫屏世界高度、寬度＝橫屏世界寬度，
 * 縮放與人物大小同橫屏，上下留白置中，左右照舊滑動。關閉時行為與原本的直式大街完全相同。
 */
export const STREET_PORTRAIT_CAM_MATCH_LANDSCAPE_HEIGHT = false;
/** 橫屏大街的世界尺寸（設計單位，與 PortraitScaleFit 的橫式設計寬高相同） */
export const LANDSCAPE_WORLD_W = 1920;
export const LANDSCAPE_WORLD_H = 1080;

export function portraitStreetWidth(viewW: number, viewH: number): number {
    return viewH > viewW ? Math.max(viewW, viewH * PORTRAIT_ART_ASPECT) : viewW;
}

/** 攝影機開啟時，直拿大街的世界寬高（只在直拿、開關開時用） */
export function camMatchWorldSize(): { w: number; h: number } {
    return { w: LANDSCAPE_WORLD_W, h: LANDSCAPE_WORLD_H };
}

/** 世界層的水平位移：正值看左邊；夾在兩端不露黑邊 */
export function clampPan(panX: number, worldW: number, viewW: number): number {
    const max = Math.max(0, (worldW - viewW) / 2);
    return Math.min(max, Math.max(-max, panX));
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
