/**
 * KillSpTargetRegistry — SP 條節點的登記處（擊殺飛入的抵達點與脈動對象）。
 * 由 ActionCommandComposite 綁定 SpRing 時寫入；type-only 引入 cc，不影響純邏輯測試。
 */
import type { Node } from 'cc';

export const killSpTarget: { node: Node | null } = { node: null };

/** 綁定 SP 條節點（由 ActionCommandComposite 呼叫）。 */
export function bindKillSpTarget(node: Node | null): void {
    killSpTarget.node = node;
}

/**
 * 解除綁定：只在登記的節點仍是 node 時才清除。
 * 新面板已綁定新節點時，舊面板銷毀不會把新登記清掉。
 */
export function releaseKillSpTarget(node: Node | null): void {
    if (node && killSpTarget.node === node) killSpTarget.node = null;
}
