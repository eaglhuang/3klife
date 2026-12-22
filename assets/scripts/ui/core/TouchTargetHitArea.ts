// @spec-source → 直式版面修正（v55）：按鈕點擊範圍下限，見 TouchTargetMath.ts
// 只覆寫 UITransform 的點擊判定（與 LobbyMissionDetailDialogComposite 同一做法）：
// 外觀、尺寸、子節點、Layout 排版都不變；只有直式（peekOrientation 為 portrait）才擴張。
import { Button, Node, UITransform, Vec2 } from 'cc';
import { peekOrientation } from './OrientationManager';
import {
    computeTouchPadding, computeTouchRoom, expandTouchRect, type TouchRect,
} from './TouchTargetMath';

function worldRect(node: Node): TouchRect | null {
    const t = node.getComponent(UITransform);
    if (!t) return null;
    const r = t.getBoundingBoxToWorld();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
}

/** 掛在可點按鈕節點上（建構時呼叫一次）。相鄰的其他按鈕會限制擴張到中線。 */
export function installMinTouchTarget(node: Node): void {
    const transform = node.getComponent(UITransform);
    if (!transform) return;
    const base = transform.hitTest.bind(transform) as (p: Vec2, windowId?: number) => boolean;
    (transform as unknown as { hitTest: (p: Vec2, windowId?: number) => boolean }).hitTest = (point: Vec2, windowId?: number): boolean => {
        if (base(point, windowId)) return true;
        if (peekOrientation() !== 'portrait') return false;
        const own = worldRect(node);
        if (!own || own.width <= 0 || own.height <= 0) return false;
        const neighbors: TouchRect[] = [];
        for (const sib of node.parent?.children ?? []) {
            if (sib === node || !sib.active || !sib.getComponent(Button)) continue;
            const r = worldRect(sib);
            if (r) neighbors.push(r);
        }
        const pad = computeTouchPadding(own, computeTouchRoom(own, neighbors));
        const e = expandTouchRect(own, pad);
        return point.x >= e.x && point.x <= e.x + e.width && point.y >= e.y && point.y <= e.y + e.height;
    };
}
