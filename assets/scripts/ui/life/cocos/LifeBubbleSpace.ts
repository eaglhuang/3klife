/**
 * LifeBubbleSpace — 頭上泡泡在某個節點座標下的中心點。
 *
 * 泡泡掛在武將 view.root 底下，而 view.root 通常沒有 UITransform，
 * 所以不能取 box.parent 的 UITransform 換座標（會 null，點人直接丟錯）。
 * 改用世界座標，再換到目標節點（例如選單的 parent）的本地座標。
 */
import { Node, UITransform } from 'cc';

export function bubbleLocalCenter(box: Node, space: Node): { x: number; y: number } {
    const world = box.worldPosition;
    return space.getComponent(UITransform)!.convertToNodeSpaceAR(world);
}
