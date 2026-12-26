// @spec-source → 急件 20261227-0750：橫轉後第一格不可看到放大的直版版面
/**
 * RotationCover — 轉向重載前的整面遮罩（擋畫面也擋點擊），跟著舊場景一起銷毀。
 */
import { Color, Node, UITransform } from 'cc';
import { makeBox, newUiNode, placeBox } from '../life/cocos/LifeUiKit';

export const ROTATION_COVER_NAME = 'RotationCover';
export const ROTATION_COVER_MAX_SEC = 8;

/** 邊長取兩個設計方向的長邊兩倍以上，轉向瞬間畫布尺寸還沒更新也蓋得滿 */
const SIZE = 6000;

export function createRotationCover(parent: Node): Node {
    const root = newUiNode(ROTATION_COVER_NAME, parent);
    root.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
    root.getComponent(UITransform)!.setContentSize(SIZE, SIZE);
    // 掛著觸控事件就會吃掉點擊，底下點不到
    root.on(Node.EventType.TOUCH_END, () => undefined);
    const fill = makeBox(root, 'Fill', new Color(16, 12, 10, 255));
    placeBox(fill, 0, 0, SIZE, SIZE);
    fill.setPosition(-SIZE / 2, -SIZE / 2, 0);
    return root;
}
