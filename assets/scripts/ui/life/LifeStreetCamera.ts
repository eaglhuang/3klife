/**
 * LifeStreetCamera — 橫拿大街的鏡頭（純計算）：整個世界層一起放大平移，固定介面鈕不在世界層裡。
 * 世界座標以畫面中心為原點、y 向上；畫面座標 = 世界座標 × k + (panX, camY)。
 */
import { bigHeadSize, cssUnit } from './LifeStreetStyle';

/** 橫拿時人頭直徑下限（CSS px）；路人是它的 0.98 倍，所以取 45 讓路人也有 44 */
export const STREET_HEAD_MIN_CSS = 45;

export interface CamRect { x: number; y: number; w: number; h: number }

/** 鏡頭倍率：直拿不變（1） */
export function streetCamZoom(viewW: number, viewH: number): number {
    if (viewW <= viewH) return 1;
    return Math.max(1, (STREET_HEAD_MIN_CSS * cssUnit(viewW, viewH)) / bigHeadSize(viewH));
}

/** 上下位移上限：正值貼齊街的下緣（開場），負值貼齊上緣（看上排店） */
export function camMaxY(viewH: number, k: number): number {
    return ((k - 1) * viewH) / 2;
}

export function clampCamY(y: number, viewH: number, k: number): number {
    const max = camMaxY(viewH, k);
    return Math.min(max, Math.max(-max, y));
}

/** 畫面固定的框換成世界座標 */
export function screenToWorldRect(r: CamRect, panX: number, camY: number, k: number): CamRect {
    return { x: (r.x - panX) / k, y: (r.y - camY) / k, w: r.w / k, h: r.h / k };
}

export function screenToWorldPoint(p: { x: number; y: number }, panX: number, camY: number, k: number): { x: number; y: number } {
    return { x: (p.x - panX) / k, y: (p.y - camY) / k };
}
