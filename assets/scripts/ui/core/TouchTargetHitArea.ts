// @spec-source → 直式版面修正（v55）：按鈕點擊範圍下限，見 TouchTargetMath.ts
// 只覆寫 UITransform 的點擊判定：外觀、尺寸、子節點、Layout 排版都不變；只有直式才擴張。
// 引擎傳進 hitTest 的是螢幕座標，所以不自己比座標：判定當下把尺寸與錨點暫時換成放大後的值，
// 再走引擎原本的 hitTest（相機換算與捲動區遮罩都照舊），判定完立刻還原。
import { Button, Node, UITransform, Vec2 } from 'cc';
import { peekOrientation } from './OrientationManager';
import {
    computeTouchPadding, computeTouchRoom, expandedAnchor, type TouchRect,
} from './TouchTargetMath';
import { currentScreenCssScale } from './ReadableText';

/** 引擎 3.8.8 UITransform 用到的欄位（測試用型別宣告沒有這幾個） */
interface HitTransform {
    readonly contentSize: { width: number; height: number };
    readonly anchorPoint: { x: number; y: number };
    hitTest(screenPoint: Vec2, windowId?: number): boolean;
}
interface PlacedNode {
    readonly worldScale: { x: number; y: number };
    readonly worldPosition: { x: number; y: number };
}
const asPlaced = (node: Node): PlacedNode => node as unknown as PlacedNode;
const hitTransformOf = (node: Node): HitTransform | null => node.getComponent(UITransform) as unknown as HitTransform | null;

/** 節點自己的範圍（世界座標，不含子節點） */
function worldRect(node: Node, transform: HitTransform): TouchRect {
    const scale = asPlaced(node).worldScale;
    const pos = asPlaced(node).worldPosition;
    const width = transform.contentSize.width * Math.abs(scale.x);
    const height = transform.contentSize.height * Math.abs(scale.y);
    return { x: pos.x - transform.anchorPoint.x * width, y: pos.y - transform.anchorPoint.y * height, width, height };
}

const cssInstalled = new WeakSet<Node>();

/** 指定 css px 下限、直橫都擴張（個別小鈕用；重複呼叫只掛一次） */
export function installCssTouchTarget(node: Node, css: number): void {
    if (cssInstalled.has(node)) return;
    cssInstalled.add(node);
    installMinTouchTarget(node, css);
}

/**
 * 掛在可點按鈕節點上（建構時呼叫一次）。相鄰的其他按鈕會限制擴張到中線。
 * min 是直式的設計單位下限（版面 JSON 的 touchMin）；只讓「同層」按鈕，所以放大超過預設值
 * 要逐鈕開啟，並由 tests/TouchTargetPages.test.ts 證明不搶到別的按鈕。
 */
export function installMinTouchTarget(node: Node, css?: number, min?: number): void {
    const transform = hitTransformOf(node);
    if (!transform || typeof transform.hitTest !== 'function') return;
    const base = transform.hitTest.bind(transform);
    transform.hitTest = (point: Vec2, windowId?: number): boolean => {
        if (base(point, windowId)) return true;
        if (!css && peekOrientation() !== 'portrait') return false;
        const own = worldRect(node, transform);
        const sx = Math.abs(asPlaced(node).worldScale.x);
        const sy = Math.abs(asPlaced(node).worldScale.y);
        if (own.width <= 0 || own.height <= 0) return false;
        const neighbors: TouchRect[] = [];
        for (const sib of node.parent?.children ?? []) {
            if (sib === node || !sib.active || !sib.getComponent(Button)) continue;
            const t = hitTransformOf(sib);
            if (t) neighbors.push(worldRect(sib, t));
        }
        const pad = computeTouchPadding(own, computeTouchRoom(own, neighbors), css ? css / currentScreenCssScale() : min);
        const padX = pad.left + pad.right;
        const padY = pad.top + pad.bottom;
        if (padX <= 0 && padY <= 0) return false;
        // getter 回傳引擎內部物件：直接改欄位不會發 SIZE_CHANGED，Layout 不會重排
        const size = transform.contentSize;
        const anchor = transform.anchorPoint;
        const { width, height } = size;
        const { x: ax, y: ay } = anchor;
        try {
            size.width = width + padX / sx;
            size.height = height + padY / sy;
            anchor.x = expandedAnchor(ax, width, pad.left / sx, pad.right / sx);
            anchor.y = expandedAnchor(ay, height, pad.bottom / sy, pad.top / sy);
            return base(point, windowId);
        } finally {
            size.width = width;
            size.height = height;
            anchor.x = ax;
            anchor.y = ay;
        }
    };
}
