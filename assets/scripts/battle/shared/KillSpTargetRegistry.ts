/**
 * KillSpTargetRegistry — SP 條節點的登記處（擊殺飛入的抵達點與脈動對象）。
 * 由 ActionCommandComposite 綁定 SpRing 時寫入；type-only 引入 cc，不影響純邏輯測試。
 */
import type { Node } from 'cc';

export const killSpTarget: { node: Node | null } = { node: null };
