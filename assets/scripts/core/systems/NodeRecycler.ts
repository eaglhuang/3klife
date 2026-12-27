/**
 * NodeRecycler — 共用的節點回收池（純邏輯，不依賴 cc，可直接單元測試）。
 *
 * 特效每播一次就 new 一組節點，會讓節點數與 GC 一直累積。這裡改成依 key 歸還、依 key 重用：
 *   - acquire(key, factory, reset?)：有空閒節點就拿來重用（先 reset 再給），沒有才呼叫 factory 建新的。
 *   - release(key, node)：播完歸還；每個 key 的空閒數超過上限時，丟掉最舊的（destroy）。
 *   - clear()：離開戰場等情境全部銷毀。
 * createdCount 只計 factory 建立的次數，連播時應該停住不增加。
 */

export interface RecyclableNode {
    readonly isValid: boolean;
    destroy(): boolean | void;
}

export class NodeRecycler<T extends RecyclableNode> {
    /** 每個 key 的空閒節點；陣列前面＝最舊 */
    private readonly free = new Map<string, T[]>();
    private created = 0;

    constructor(private readonly maxFreePerKey = 4) {}

    /** 建立過的新節點數（不含重用） */
    get createdCount(): number {
        return this.created;
    }

    /** 某 key 目前空閒的節點數 */
    freeCount(key: string): number {
        return this.free.get(key)?.length ?? 0;
    }

    acquire(key: string, factory: () => T, reset?: (node: T) => void): T {
        const list = this.free.get(key) ?? [];
        this.free.set(key, list);
        let node: T | undefined;
        while (list.length > 0 && node === undefined) {
            const candidate = list.pop();
            if (candidate?.isValid) node = candidate;
        }
        if (node !== undefined) {
            reset?.(node);
            return node;
        }
        this.created += 1;
        return factory();
    }

    release(key: string, node: T): void {
        if (!node.isValid) return;
        const list = this.free.get(key) ?? [];
        this.free.set(key, list);
        list.push(node);
        while (list.length > this.maxFreePerKey) {
            const oldest = list.shift();
            if (oldest?.isValid) oldest.destroy();
        }
    }

    /** 全部空閒節點銷毀（離開戰場時呼叫）；使用中的節點不在池內，由持有者自己處理 */
    clear(): void {
        for (const list of this.free.values()) {
            for (const node of list) if (node.isValid) node.destroy();
        }
        this.free.clear();
    }
}
