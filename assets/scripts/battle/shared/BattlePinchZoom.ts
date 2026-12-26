/**
 * BattlePinchZoom — 手機直拿戰場雙指縮放的純計算：倍率夾限、以兩指中點為錨的縮放。
 *
 * 只算數字，不碰相機與節點；換算後的視口、底圖、覆蓋層沿用 DuelStaging 的 zoomRect／zoomTiling／zoomNode。
 */
import { NO_ZOOM, type ScreenZoom } from './DuelStaging';

/** 雙指縮放總開關：false 時手勢不作用、「看整盤」鈕不顯示，畫面與加縮放前相同 */
export const PINCH_ZOOM_ENABLED = true;

/** 雙指縮放上限：現在大小的 1.6 倍 */
export const PINCH_ZOOM_MAX = 1.6;

/** 整盤進畫面時留的邊：全棋盤寬只用螢幕寬的這個比例，兩邊各留一點白 */
export const PINCH_FIT_RATIO = 0.96;

/**
 * 最小倍率：整個棋盤（全部格子的外框）連兩邊少量留白都進得了畫面寬。
 * boardFrac＝全棋盤寬佔螢幕寬的比例（倍率 1 時）。上限不超過 1，預設大小永遠是可選的範圍內。
 */
export function pinchZoomMin(boardFrac: number): number {
    if (!(boardFrac > 0) || !Number.isFinite(boardFrac)) return 1;
    return Math.min(1, PINCH_FIT_RATIO / boardFrac);
}

/** 是否已到最小（整盤置中的狀態） */
export function atPinchZoomMin(scale: number, boardFrac: number): boolean {
    return scale <= pinchZoomMin(boardFrac) + 1e-6;
}

/**
 * 整盤置中的變換：cx、cy＝棋盤中心在未縮放畫面上的螢幕比例座標（y 向上）。
 * 縮放後中心落在 (0.5, 0.5)，左右各多出的部分由底圖重複或鏡射補滿。
 */
export function centeredZoom(scale: number, cx: number, cy: number): ScreenZoom {
    return { s: scale, tx: 0.5 - scale * cx, ty: 0.5 - scale * cy };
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

/**
 * 兩指中點換成螢幕比例座標（0～1，y 向上）。輸入必須是 UI 座標（與 getUILocation 同一座標系：原點左下、y 向上），
 * 寬高是同一座標系的可見尺寸（view.getVisibleSize），不可混用實體像素。
 */
export function midpointFraction(a: { x: number; y: number }, b: { x: number; y: number }, visW: number, visH: number): { x: number; y: number } | null {
    if (!(visW > 0) || !(visH > 0)) return null;
    const x = (a.x + b.x) / 2 / visW;
    const y = (a.y + b.y) / 2 / visH;
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** 兩指距離（螢幕座標） */
export function touchDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * 把縮放夾在「棋盤中心仍在畫面內」：棋盤中心（未縮放的螢幕比例座標 cx、cy）縮放後落在 [0.2, 0.8]。
 * 平移（tx、ty）只被夾，倍率不變。
 */
export function clampZoomToBoard(z: ScreenZoom, cx: number, cy: number): ScreenZoom {
    const lo = 0.2;
    const hi = 0.8;
    const clampT = (t: number, c: number): number => Math.min(hi - z.s * c, Math.max(lo - z.s * c, t));
    return { s: z.s, tx: clampT(z.tx, cx), ty: clampT(z.ty, cy) };
}

/** 是不是預設大小（沒有任何縮放） */
export function isNoZoom(z: ScreenZoom): boolean {
    return z.s === NO_ZOOM.s && z.tx === NO_ZOOM.tx && z.ty === NO_ZOOM.ty;
}
