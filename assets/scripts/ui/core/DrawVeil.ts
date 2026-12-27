/**
 * DrawVeil — 被完全蓋住的節點只停繪製、不停邏輯。
 * 用 UIOpacity=0：引擎合批時整棵子樹跳過；不觸發 onDisable／onEnable，訂閱、計時、動畫照舊。
 */
import { Node, UIOpacity } from 'cc';

export function setNodeDrawn(node: Node, drawn: boolean): void {
    const veil = node.getComponent(UIOpacity) ?? (drawn ? null : node.addComponent(UIOpacity));
    if (veil) veil.opacity = drawn ? 255 : 0;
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
