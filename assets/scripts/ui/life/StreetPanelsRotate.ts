/** 大街子頁遇到轉向的共用處理（不碰 cc）。 */

/** 開著時有進度或次數在身上的面板：重開會白扣或重擲，所以畫面先不轉，關掉後才轉 */
export const STREET_PROGRESS_PANELS: readonly string[] = ['LifeShopGame', 'CookingShopPanel', 'LifeEncounter', 'LifeHorseEvent', 'LifeMarriagePage'];

export interface StreetPageNode {
    readonly name: string;
    readonly active: boolean;
    readonly isValid: boolean;
    removeFromParent(): void;
    destroy(): unknown;
}

export function streetHoldsRotation(children: readonly StreetPageNode[]): boolean {
    return children.some((c) => c.active && STREET_PROGRESS_PANELS.indexOf(c.name) >= 0);
}

/**
 * 尺寸換了之後呼叫：開著且登記過重開方法的頁面，關掉再用新尺寸開一份（維持上下順序）；
 * 收起來沒銷毀的進度面板尺寸是舊的，丟掉，下次開會重建。
 */
export function rotateStreetPages(
    children: readonly StreetPageNode[],
    closers: Record<string, () => void>,
    reopeners: Readonly<Record<string, () => void>>,
): void {
    const drop = (node: StreetPageNode): void => {
        if (!node.isValid) return;
        node.removeFromParent(); // destroy 要到幀尾才生效；先摘掉，重開時的同名檢查才不會擋
        node.destroy();
    };
    const snapshot = children.slice();
    const open = snapshot.filter((c) => c.active && !!reopeners[c.name]);
    for (const node of snapshot) if (!node.active && STREET_PROGRESS_PANELS.indexOf(node.name) >= 0) drop(node);
    for (const node of open) {
        const close = closers[node.name];
        delete closers[node.name];
        close?.();
        drop(node);
    }
    for (const node of open) reopeners[node.name]();
}
