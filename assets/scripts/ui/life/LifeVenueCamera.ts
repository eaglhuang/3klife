/**
 * LifeVenueCamera — 店內選中武將開卡時的場景鏡頭（純函式，不依賴 cc、無中文）
 *
 * 座標＝畫面中心為原點、y 往上。底圖、小人（含泡泡、點擊框）、練習熱點套同一個變換「畫面＝scale×場景＋(dx,dy)」，
 * 彼此相對位置不變；UI 不動。底圖永遠蓋滿畫面，所以平移與上移的量受放大倍率限制。
 */

/** 橫拿選中人的中心超過畫面寬的這個比例才往左移 */
export const VENUE_PAN_TRIGGER = 0.66;
/** 往左移的目標：身體右緣落在畫面左側這個比例內（放大倍率到頂就盡量靠近） */
export const VENUE_PAN_LIMIT = 0.6;
export const VENUE_PAN_SEC = 0.25;
export const VENUE_ZOOM_MAX = 1.4;
/** 上移時頭頂不超過畫面中心以上這個比例（讓開頁首列） */
const HEAD_CEIL = 0.36;

export interface VenueCamera { readonly scale: number; readonly dx: number; readonly dy: number }

export const VENUE_CAMERA_REST: VenueCamera = { scale: 1, dx: 0, dy: 0 };

interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/**
 * art＝底圖原本的矩形（高＝畫面高、寬不小於畫面）；body＝選中人的點擊框；footY、headY＝他的腳底與頭頂；
 * blockTop＝他的腰要高過的線（狀態卡與互動鈕的上緣）。
 */
export function venueCamera(viewW: number, viewH: number, art: Box, body: { readonly x: number; readonly w: number; readonly footY: number; readonly headY: number }, blockTop: number): VenueCamera {
    const bottom = -viewH / 2;
    const cx = body.x + body.w / 2;
    const right = body.x + body.w;
    const waist = (body.footY + body.headY) / 2;
    const pan = viewH <= viewW && cx / viewW + 0.5 > VENUE_PAN_TRIGGER;
    const limit = (VENUE_PAN_LIMIT - 0.5) * viewW;
    // 貼著底邊放大時，腰要多大倍率才高過 blockTop；頭頂不頂到頁首
    let up = 1;
    if (waist < blockTop) {
        up = waist > bottom ? (blockTop - bottom) / (waist - bottom) : VENUE_ZOOM_MAX;
        if (body.headY > bottom) up = Math.min(up, (viewH * HEAD_CEIL - bottom) / (body.headY - bottom));
    }
    // 貼著右邊放大時，右緣要多大倍率才進目標
    let left = 1;
    if (pan) left = viewW / 2 > right ? (viewW / 2 - limit) / (viewW / 2 - right) : VENUE_ZOOM_MAX;
    const scale = clamp(Math.max(up, left), 1, VENUE_ZOOM_MAX);
    // 預設以選中人的中線與腳底為不動點，再往需要的方向移，最後夾在底圖蓋滿畫面的範圍內
    let dx = cx * (1 - scale);
    if (pan) dx = Math.min(dx, limit - scale * right);
    dx = clamp(dx, viewW / 2 - scale * (art.x + art.w), -viewW / 2 - scale * art.x);
    let dy = Math.max(body.footY * (1 - scale), blockTop - scale * waist);
    if (waist >= blockTop) dy = body.footY * (1 - scale);
    dy = clamp(dy, viewH / 2 - scale * (art.y + art.h), bottom - scale * art.y);
    return { scale, dx: dx || 0, dy: dy || 0 };
}

/** 場景矩形套鏡頭後在畫面哪裡 */
export function venueCameraRect(cam: VenueCamera, r: Box): { x: number; y: number; w: number; h: number } {
    return { x: cam.scale * r.x + cam.dx, y: cam.scale * r.y + cam.dy, w: cam.scale * r.w, h: cam.scale * r.h };
}

/** 畫面座標反算回場景座標（點擊用） */
export function venueCameraInverse(cam: VenueCamera, x: number, y: number): { x: number; y: number } {
    return { x: (x - cam.dx) / cam.scale, y: (y - cam.dy) / cam.scale };
}

/** 底圖（原點在左下）套鏡頭後的節點位置與縮放 */
export function venueArtTransform(rect: { readonly x: number; readonly y: number }, cam: VenueCamera): { x: number; y: number; scale: number } {
    return { x: cam.scale * rect.x + cam.dx, y: cam.scale * rect.y + cam.dy, scale: cam.scale };
}
