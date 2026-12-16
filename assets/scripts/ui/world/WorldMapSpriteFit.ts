/**
 * WorldMapSpriteFit — 大地圖貼圖尺寸固定（PROG-2-12376）
 *
 * Cocos Sprite 預設 sizeMode＝TRIMMED：指定 spriteFrame 時節點大小會被改成貼圖原尺寸。
 * 州色疊圖貼圖是 640×480（地圖 1280×960 的一半），不處理會只蓋住地圖中央一半。
 * 這裡把 sizeMode 設成 CUSTOM，並在每次換圖後把節點大小設回地圖大小。
 */
import { Sprite, UITransform } from 'cc';

/** 設為 CUSTOM 並把節點大小設成 w×h；換 spriteFrame 前後都可重複呼叫。 */
export function fitSpriteToSize(sprite: Sprite | null | undefined, w: number, h: number): void {
    if (!sprite) return;
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    const host = (sprite as unknown as { node: { getComponent(c: typeof UITransform): UITransform | null } }).node;
    const ui = host.getComponent(UITransform);
    if (ui) ui.setContentSize(w, h);
}
