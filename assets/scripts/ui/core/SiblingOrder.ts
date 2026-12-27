/**
 * SiblingOrder — 同一個父節點底下調前後順序（後面的畫在上面）。純 TS，不依賴 cc。
 * 不同父節點或缺節點時不動作。Unity 對照：Transform.SetSiblingIndex。
 */
export interface SiblingNode {
    readonly parent: unknown;
    getSiblingIndex(): number;
    setSiblingIndex(index: number): void;
}

/** 把 node 移到 target 正上方 */
export function moveAbove(node: SiblingNode | null | undefined, target: SiblingNode | null | undefined): void {
    if (!node || !target || node.parent !== target.parent) return;
    // setSiblingIndex 先抽出自己再插入：原本在下面時，目標會往前遞補一格
    const at = target.getSiblingIndex();
    node.setSiblingIndex(node.getSiblingIndex() < at ? at : at + 1);
}

/** 把 node 移到 target 正下方 */
export function moveBelow(node: SiblingNode | null | undefined, target: SiblingNode | null | undefined): void {
    if (!node || !target || node.parent !== target.parent) return;
    const at = target.getSiblingIndex();
    node.setSiblingIndex(node.getSiblingIndex() < at ? at - 1 : at);
}
