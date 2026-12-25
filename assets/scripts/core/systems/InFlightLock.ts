// 進行中鎖：同一個動作還沒做完時，第二次直接回 busy。只在記憶體，不存檔。純邏輯，不依賴 cc。

export class InFlightLock {
    private readonly _keys = new Set<string>();

    public has(key: string): boolean {
        return this._keys.has(key);
    }

    /** 檢查與上鎖在第一個 await 之前完成；step 丟例外也會放掉 */
    public async run<T, B>(key: string, step: () => Promise<T>, busy: B): Promise<T | B> {
        if (this._keys.has(key)) return busy;
        this._keys.add(key);
        try {
            return await step();
        } finally {
            this._keys.delete(key);
        }
    }
}
