// @spec-source → 直拿／橫拿結算頁主將立繪（同一張圖不拉伸）
/**
 * 主將立繪「等比縮放置中」：圖在框內等比放到能完整放下（contain），框的位置不動。
 * 之前用 CUSTOM／TRIMMED 會把圖硬拉成框的寬高，直式左欄變窄長。
 * 框尺寸在第一次套用時記下，之後換圖都以同一個框計算，不會越縮越小。
 */
import { Node, Sprite, SpriteFrame, UITransform } from 'cc';

const boxes = new WeakMap<Node, { w: number; h: number }>();

/** 框內能放下整張圖的縮放倍率；框或圖尺寸無效時回 1 */
export function containScale(boxW: number, boxH: number, frameW: number, frameH: number): number {
    if (!(boxW > 0 && boxH > 0 && frameW > 0 && frameH > 0)) return 1;
    return Math.min(boxW / frameW, boxH / frameH);
}

/** 換上立繪並依框等比縮放置中；sprite 節點需已掛 UITransform */
export function applyAvatarKeepRatio(sprite: Sprite, frame: SpriteFrame): void {
    const tf = sprite.node.getComponent(UITransform);
    if (!tf) {
        sprite.spriteFrame = frame;
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        return;
    }
    let box = boxes.get(sprite.node);
    if (!box) {
        box = { w: tf.contentSize.width, h: tf.contentSize.height };
        boxes.set(sprite.node, box);
    }
    sprite.spriteFrame = frame;
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    const { width: fw, height: fh } = frame.originalSize;
    const s = containScale(box.w, box.h, fw, fh);
    tf.setContentSize(fw * s, fh * s);
}
