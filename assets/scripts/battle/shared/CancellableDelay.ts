/**
 * 可取消的延時群組（PROG-2-11317）：戰場視覺的 await 延時用它追蹤，元件銷毀（換場／再戰）時一次取消。
 *
 * 取消後未到期的 promise 不再 resolve，等待中的非同步流程就此停住，不會在舊場景上續跑。
 * 計時器函式可注入，方便單元測試。
 */
export interface CancellableDelayTimers {
    setTimeout: (fn: () => void, ms: number) => unknown;
    clearTimeout: (handle: unknown) => void;
}

export class CancellableDelayGroup {
    private readonly pending = new Map<number, unknown>();
    private nextId = 1;

    constructor(private readonly timers: CancellableDelayTimers) {}

    /** 等待 ms 毫秒後 resolve；被 cancelAll 取消則永不 resolve。 */
    wait(ms: number): Promise<void> {
        return new Promise<void>((resolve) => {
            const id = this.nextId++;
            const handle = this.timers.setTimeout(() => {
                this.pending.delete(id);
                resolve();
            }, ms);
            this.pending.set(id, handle);
        });
    }

    /** 未到期的延時數（測試與除錯用）。 */
    get size(): number {
        return this.pending.size;
    }

    /** 取消全部未到期延時。 */
    cancelAll(): void {
        for (const handle of this.pending.values()) this.timers.clearTimeout(handle);
        this.pending.clear();
    }
}
