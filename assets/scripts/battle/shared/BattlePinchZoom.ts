/**
 * BattlePinchZoom — 手機直拿戰場雙指縮放的純計算：倍率夾限、以兩指中點為錨的縮放。
 *
 * 只算數字，不碰相機與節點；換算後的視口、底圖、覆蓋層沿用 DuelStaging 的 zoomRect／zoomTiling／zoomNode。
 */
import { NO_ZOOM, type ScreenZoom } from './DuelStaging';

/** 雙指縮放上限：現在大小的 1.6 倍 */
export const PINCH_ZOOM_MAX = 1.6;

/**
 * 最小倍率：整個棋盤寬度進得了畫面。boardFrac＝棋盤寬佔螢幕寬的比例（倍率 1 時）。
 * 上限不超過 1，預設大小永遠是可選的範圍內。
 */
export function pinchZoomMin(boardFrac: number): number {
    if (!(boardFrac > 0) || !Number.isFinite(boardFrac)) return 1;
    return Math.min(1, 1 / boardFrac);
}

/** 把倍率夾在 [最小, PINCH_ZOOM_MAX]；非有限數視為預設 1 */
export function clampPinchZoom(scale: number, boardFrac: number): number {
    if (!Number.isFinite(scale)) return 1;
    return Math.min(PINCH_ZOOM_MAX, Math.max(pinchZoomMin(boardFrac), scale));
}

/** 兩指距離變化換算倍率：起手倍率 × 目前距離 ÷ 起手距離，再夾限；起手距離無效時維持起手倍率 */
export function pinchScaleFor(startScale: number, startDist: number, dist: number, boardFrac: number): number {
    if (!(startDist > 0) || !Number.isFinite(dist)) return clampPinchZoom(startScale, boardFrac);
    return clampPinchZoom(startScale * (dist / startDist), boardFrac);
}

/**
 * 以螢幕比例座標（0～1，y 向上）為錨，把倍率從 prev 換成 nextScale：錨點底下的棋盤點不動。
 * 推導：棋盤點 xb 在畫面上是 prev.s·xb + prev.tx，換倍率後要讓 nextScale·xb + tx' 仍等於錨點。
 */
export function pinchZoomAt(prev: ScreenZoom, anchor: { x: number; y: number }, nextScale: number): ScreenZoom {
    const base = prev.s > 0 ? prev : NO_ZOOM;
    const xb = (anchor.x - base.tx) / base.s;
    const yb = (anchor.y - base.ty) / base.s;
    return { s: nextScale, tx: anchor.x - nextScale * xb, ty: anchor.y - nextScale * yb };
}

/** 兩指中點（螢幕座標，y 向下）換成螢幕比例座標（0～1，y 向上）；畫面寬高無效時回 null */
export function midpointFraction(a: { x: number; y: number }, b: { x: number; y: number }, winW: number, winH: number): { x: number; y: number } | null {
    if (!(winW > 0) || !(winH > 0)) return null;
    const x = (a.x + b.x) / 2 / winW;
    const y = 1 - (a.y + b.y) / 2 / winH;
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** 兩指距離（螢幕座標） */
export function touchDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

/** 是不是預設大小（沒有任何縮放） */
export function isNoZoom(z: ScreenZoom): boolean {
    return z.s === NO_ZOOM.s && z.tx === NO_ZOOM.tx && z.ty === NO_ZOOM.ty;
}
