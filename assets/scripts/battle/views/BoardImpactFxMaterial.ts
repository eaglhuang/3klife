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
 * 閃光的節點與材質先還到 ImpactFxSpares 重用；放不下或棋盤重建時銷毀節點並釋放材質。
 * 重複呼叫安全：釋放後 material 設為 null，之後不會再次銷毀。
 */
export function releaseImpactFxMaterial(view: { material: ReleasableMaterial | null }): void {
    if (view.material?.isValid) {
        view.material.destroy();
    }
    view.material = null;
}

/** 閒置的閃光節點最多留幾組 */
export const IMPACT_FX_SPARE_MAX = 8;

export interface ImpactFxSpare<N, M> {
    node: N;
    material: M;
}

/** 棋盤閃光的節點＋材質重用池：節點停用保留，下一次閃光直接拿來用 */
export class ImpactFxSpares<N extends { isValid?: boolean; active: boolean; destroy(): unknown }, M extends ReleasableMaterial> {
    private readonly _items: Array<ImpactFxSpare<N, M>> = [];

    get size(): number {
        return this._items.length;
    }

    /** 收得下回 true（節點停用）；回 false 由呼叫端銷毀 */
    keep(view: { node: N; material: M | null }): boolean {
        if (this._items.length >= IMPACT_FX_SPARE_MAX || !view.node?.isValid || !view.material?.isValid) return false;
        view.node.active = false;
        this._items.push({ node: view.node, material: view.material });
        view.material = null;
        return true;
    }

    take(): ImpactFxSpare<N, M> | null {
        for (let spare = this._items.pop(); spare; spare = this._items.pop()) {
            if (spare.node.isValid && spare.material.isValid) {
                spare.node.active = true;
                return spare;
            }
            this._drop(spare);
        }
        return null;
    }

    drain(): void {
        for (const spare of this._items.splice(0)) this._drop(spare);
    }

    private _drop(spare: ImpactFxSpare<N, M>): void {
        if (spare.node.isValid) spare.node.destroy();
        releaseImpactFxMaterial(spare);
    }
}
