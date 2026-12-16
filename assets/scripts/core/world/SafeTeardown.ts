/**
 * SafeTeardown — 場景銷毀時的安全收尾小工具（純邏輯，不依賴 cc，可單元測試）。
 *
 * 換場景時引擎會先銷毀節點與元件：Graphics 等元件的 .node 變成 null、節點 isValid 為 false。
 * 此時 onDestroy 裡再去碰 `comp.node.isValid` 或 `node.active` 會丟 TypeError，
 * 例外從 _destroyImmediate 一路往上，換場景就被打斷（線上版換季後「確認出戰」進不了戰場）。
 * 規則：每個收尾步驟獨立執行、互不影響，失效的節點直接略過，重複呼叫也安全。
 */
export interface MaybeValid {
    readonly isValid?: boolean;
}

/** 物件還活著：非 null、且沒被引擎標成失效。 */
export function isAlive<T extends MaybeValid>(n: T | null | undefined): n is T {
    return !!n && n.isValid !== false;
}

/** 依序執行所有收尾步驟；某步丟例外不影響後面的步驟，回傳被吞掉的例外數（測試與除錯用）。 */
export function runAllSafely(steps: ReadonlyArray<() => void>): number {
    let swallowed = 0;
    for (const step of steps) {
        try {
            step();
        } catch {
            swallowed++;
        }
    }
    return swallowed;
}

/** 只對還活著的節點呼叫 destroy；null、已失效都略過。 */
export function destroyAlive<T extends MaybeValid & { destroy(): unknown }>(nodes: ReadonlyArray<T | null | undefined>): number {
    let n = 0;
    for (const node of nodes) {
        if (!isAlive(node)) continue;
        node.destroy();
        n++;
    }
    return n;
}
