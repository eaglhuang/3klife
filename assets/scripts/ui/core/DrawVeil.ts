/**
 * DrawVeil — 被完全蓋住的節點只停繪製、不停邏輯。
 * 用 UIOpacity=0：引擎合批時整棵子樹跳過；不觸發 onDisable／onEnable，訂閱、計時、動畫照舊。
 */
import { Camera, Node, UIOpacity } from 'cc';

export function setNodeDrawn(node: Node, drawn: boolean): void {
    const veil = node.getComponent(UIOpacity) ?? (drawn ? null : node.addComponent(UIOpacity));
    if (veil) veil.opacity = drawn ? 255 : 0;
}

/**
 * 不透明的滿版窗蓋住整個戰場時：窗底下的 2D 子節點停畫，窗所在畫布以外的相機不畫任何層（仍照常清畫面）。
 * 回傳還原函式；蓋住期間被別處改過的值不覆寫。
 */
export function veilBeneath(popup: Node): () => void {
    const canvas = popup.parent;
    if (!canvas) return () => undefined;
    const veils: Array<[UIOpacity, number]> = [];
    for (const node of canvas.children) {
        if (node === popup) break;
        if (!node.active || node.getComponent(Camera)) continue;
        const veil = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
        veils.push([veil, veil.opacity]);
        veil.opacity = 0;
    }
    const cameras: Array<[Camera, number]> = [];
    for (const camera of popup.scene?.getComponentsInChildren(Camera) ?? []) {
        if (camera.node.isChildOf(canvas)) continue;
        cameras.push([camera, camera.visibility]);
        camera.visibility = 0;
    }
    return () => {
        for (const [veil, opacity] of veils) if (veil.isValid !== false && veil.opacity === 0) veil.opacity = opacity;
        for (const [camera, visibility] of cameras) if (camera.isValid !== false && camera.visibility === 0) camera.visibility = visibility;
    };
}

export interface CoverProbe {
    /** 整頁子頁開著 */
    subpage: boolean;
    /** 幕府大堂啟用中且沒有被藏起 */
    hallShown: boolean;
    hallIndex: number;
    hostIndex: number;
}

/** 大廳底層宿主是否完全看不到：子頁蓋住，或大堂（不透明滿版）疊在它上面 */
export function isUnderCover(p: CoverProbe): boolean {
    return p.subpage || (p.hallShown && p.hallIndex > p.hostIndex);
}
