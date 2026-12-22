// @spec-source → 直拿／橫拿結算頁主將立繪（同一張圖不拉伸）
/**
 * 主將立繪「等比縮放置中」：圖在框內等比放到能完整放下（contain），不拉伸。
 * 框由呼叫端每次依「框本身當下的尺寸」傳入，不在這裡記舊值，轉向重排後才會跟著變。
 */
import { Sprite, SpriteFrame, UITransform } from 'cc';

/** 框內能放下整張圖的縮放倍率；框或圖尺寸無效時回 1 */
export function containScale(boxW: number, boxH: number, frameW: number, frameH: number): number {
    if (!(boxW > 0 && boxH > 0 && frameW > 0 && frameH > 0)) return 1;
    return Math.min(boxW / frameW, boxH / frameH);
}

/** 純計算：圖在框內等比縮放後的尺寸（可單獨測試） */
export function fitKeepRatioSize(boxW: number, boxH: number, frameW: number, frameH: number): { w: number; h: number } {
    const s = containScale(boxW, boxH, frameW, frameH);
    return { w: frameW * s, h: frameH * s };
}

/**
 * 換上立繪並依 box 等比縮放置中。box 必須是「不被本函式改動的父框或版面框」的尺寸，
 * 否則圖會把自己的框越縮越小。sprite 節點需已掛 UITransform。
 */
export function applyAvatarKeepRatio(sprite: Sprite, frame: SpriteFrame, box: { w: number; h: number }): void {
    sprite.spriteFrame = frame;
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    const tf = sprite.node.getComponent(UITransform);
    if (!tf) return;
    const { w, h } = fitKeepRatioSize(box.w, box.h, frame.originalSize.width, frame.originalSize.height);
    tf.setContentSize(w, h);
}
