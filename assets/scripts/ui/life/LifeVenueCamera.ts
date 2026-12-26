/**
 * LifeVenueCamera — 橫拿店內選中靠右的人時，場景鏡頭向左平移（純函式，不依賴 cc、無中文）
 *
 * 座標＝畫面中心為原點、y 往上。只動場景內容（底圖、小人、點擊框），UI 不動；直拿不平移。
 * 底圖另外放大「平移量」那麼多：左緣跟著平移、右緣留在原處，所以不露邊；縱向以選中人的腳底為不動點。
 * 小人只平移不放大（站位資料不變）。
 */

/** 選中人的中心超過畫面寬的這個比例才平移 */
export const VENUE_PAN_TRIGGER = 0.66;
/** 平移後整個身體（點擊框）落在畫面左側這個比例內 */
export const VENUE_PAN_LIMIT = 0.6;
export const VENUE_PAN_SEC = 0.25;

/** dx＝平移（0 或負）、dy＝開卡上移量、footY＝底圖放大的縱向不動點 */
export interface VenueCamera { readonly dx: number; readonly dy: number; readonly footY: number }

export const VENUE_CAMERA_REST: VenueCamera = { dx: 0, dy: 0, footY: 0 };

export function venuePanDx(viewW: number, viewH: number, body: { readonly x: number; readonly w: number }): number {
    if (viewH > viewW) return 0;
    if ((body.x + body.w / 2) / viewW + 0.5 <= VENUE_PAN_TRIGGER) return 0;
    return Math.min(0, (VENUE_PAN_LIMIT - 0.5) * viewW - (body.x + body.w));
}

/** 底圖（原點在左下，原本的矩形 rect）套鏡頭後的位置與縮放 */
export function venueArtTransform(rect: { readonly x: number; readonly y: number; readonly w: number }, cam: VenueCamera): { x: number; y: number; scale: number } {
    const scale = 1 - cam.dx / rect.w;
    return { x: rect.x + cam.dx, y: cam.footY + scale * (rect.y - cam.footY) + cam.dy, scale };
}

/** 底圖上的一點（未套鏡頭的 x）現在在畫面哪裡；artX、scale 是底圖節點目前的值 */
export function venueArtPointX(px: number, rectX: number, artX: number, scale: number): number {
    return artX + scale * (px - rectX);
}
