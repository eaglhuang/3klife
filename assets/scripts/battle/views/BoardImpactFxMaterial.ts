/**
 * 棋盤落地閃光材質釋放（PROG-2-11250）。
 *
 * 獨立成不依賴 cc 的純模組：測試可直接匯入，不必把整個 BoardRenderer（Cocos 元件）拉進型別檢查。
 */

/** 只需要 isValid／destroy 兩個能力的材質形狀（對應 cc.Material）。 */
export interface ReleasableMaterial {
    readonly isValid?: boolean;
    destroy(): unknown;
}

/**
 * 閃光每次 playCellImpact 都 new 一個材質，節點銷毀後同步釋放，避免材質累積。
 * 重複呼叫安全：釋放後 material 設為 null，之後不會再次銷毀。
 */
export function releaseImpactFxMaterial(view: { material: ReleasableMaterial | null }): void {
    if (view.material?.isValid) {
        view.material.destroy();
    }
    view.material = null;
}
