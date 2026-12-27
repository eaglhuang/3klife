/**
 * BuildOrDiscard — 建頁中途丟例外時，把這次新掛上的節點清掉再把例外丟出去。
 * 否則呼叫端拿不到參照、關不掉那一頁，大廳會一直被當成「子頁開著」而透明。
 */
export interface DiscardableNode {
    active: boolean;
    destroy(): unknown;
}

export function buildOrDiscard<T>(parent: { readonly children: readonly DiscardableNode[] }, build: () => T): T {
    const before = new Set(parent.children);
    try {
        return build();
    } catch (error) {
        for (const child of parent.children.slice()) {
            if (before.has(child)) continue;
            child.active = false;
            child.destroy();
        }
        throw error;
    }
}
