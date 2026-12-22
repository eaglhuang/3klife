// @spec-source → 直式版面修正（v55）：按鈕點擊範圍下限，見 TouchTargetMath.ts
// 只覆寫 UITransform 的點擊判定：外觀、尺寸、子節點、Layout 排版都不變；只有直式才擴張。
// 引擎傳進 hitTest 的是螢幕座標，所以不自己比座標：判定當下把尺寸與錨點暫時換成放大後的值，
// 再走引擎原本的 hitTest（相機換算與捲動區遮罩都照舊），判定完立刻還原。
import { Button, Node, UITransform, Vec2 } from 'cc';
import { peekOrientation } from './OrientationManager';
import {
    computeTouchPadding, computeTouchRoom, expandedAnchor, type TouchRect,
} from './TouchTargetMath';

/** 節點自己的範圍（世界座標，不含子節點） */
function worldRect(node: Node, transform: UITransform): TouchRect {
    const scale = node.worldScale;
    const pos = node.worldPosition;
    const width = transform.contentSize.width * Math.abs(scale.x);
    const height = transform.contentSize.height * Math.abs(scale.y);
    return { x: pos.x - transform.anchorPoint.x * width, y: pos.y - transform.anchorPoint.y * height, width, height };
}

/** 掛在可點按鈕節點上（建構時呼叫一次）。相鄰的其他按鈕會限制擴張到中線。 */
export function installMinTouchTarget(node: Node): void {
    const transform = node.getComponent(UITransform);
    if (!transform || typeof transform.hitTest !== 'function') return;
    const base = transform.hitTest.bind(transform) as (p: Vec2, windowId?: number) => boolean;
    (transform as unknown as { hitTest: (p: Vec2, windowId?: number) => boolean }).hitTest = (point: Vec2, windowId?: number): boolean => {
        if (base(point, windowId)) return true;
        if (peekOrientation() !== 'portrait') return false;
        const own = worldRect(node, transform);
        const sx = Math.abs(node.worldScale.x);
        const sy = Math.abs(node.worldScale.y);
        if (own.width <= 0 || own.height <= 0) return false;
        const neighbors: TouchRect[] = [];
        for (const sib of node.parent?.children ?? []) {
            if (sib === node || !sib.active || !sib.getComponent(Button)) continue;
            const t = sib.getComponent(UITransform);
            if (t) neighbors.push(worldRect(sib, t));
        }
        const pad = computeTouchPadding(own, computeTouchRoom(own, neighbors));
        const padX = pad.left + pad.right;
        const padY = pad.top + pad.bottom;
        if (padX <= 0 && padY <= 0) return false;
        // getter 回傳引擎內部物件：直接改欄位不會發 SIZE_CHANGED，Layout 不會重排
        const size = transform.contentSize;
        const anchor = transform.anchorPoint;
        const { width, height } = size;
        const { x: ax, y: ay } = anchor;
        try {
            (size as { width: number }).width = width + padX / sx;
            (size as { height: number }).height = height + padY / sy;
            (anchor as { x: number }).x = expandedAnchor(ax, width, pad.left / sx, pad.right / sx);
            (anchor as { y: number }).y = expandedAnchor(ay, height, pad.bottom / sy, pad.top / sy);
            return base(point, windowId);
        } finally {
            (size as { width: number }).width = width;
            (size as { height: number }).height = height;
            (anchor as { x: number }).x = ax;
            (anchor as { y: number }).y = ay;
        }
    };
}
