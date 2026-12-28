/**
 * NodeOriginSnapshot — 節點搬到別層前後的原位記錄與還原（父節點、兄弟序、本地座標、本地縮放）。
 * 原因：setParent 預設不改本地值；搬進別層後若不還原，節點重用時座標與縮放會跑掉。
 */
import { Node, Vec3 } from 'cc';

export interface NodeOriginSnapshot {
    readonly parent: Node | null;
    readonly siblingIndex: number;
    readonly position: Vec3;
    readonly scale: Vec3;
}

/** 搬移前呼叫：記下原父節點、兄弟序、本地位置與縮放（複製一份，不共用參照） */
export function captureNodeOrigin(node: Node): NodeOriginSnapshot {
    const p = node.position;
    const s = node.scale;
    return {
        parent: node.parent,
        siblingIndex: node.getSiblingIndex(),
        position: new Vec3(p.x, p.y, p.z),
        scale: new Vec3(s.x, s.y, s.z),
    };
}

/** 搬回原位：先回原父節點與兄弟序，再還原本地位置與縮放 */
export function restoreNodeOrigin(node: Node, origin: NodeOriginSnapshot): void {
    node.setParent(origin.parent);
    node.setSiblingIndex(origin.siblingIndex);
    node.position = new Vec3(origin.position.x, origin.position.y, origin.position.z);
    node.scale = new Vec3(origin.scale.x, origin.scale.y, origin.scale.z);
}
