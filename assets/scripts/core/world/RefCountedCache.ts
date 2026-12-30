/**
 * 引用計數快取（純邏輯，不依賴 cc）：同一 key 同時載入只載一次；歸還到 0 立刻卸載。
 * 天下大地圖的底圖（約 4.7 MiB RGBA＋GPU）用它，關閉面板後不再常駐。
 * 載入途中被歸還：載入完成時若已沒人要（計數 0）就直接卸載，不留殭屍貼圖。
 */
export interface RefCountedCacheOptions<T> {
    load(key: string): Promise<T | null>;
    dispose(key: string, value: T): void;
}

export class RefCountedCache<T> {
    private readonly _refs = new Map<string, number>();
    private readonly _values = new Map<string, T>();
    private readonly _pending = new Map<string, Promise<T | null>>();

    public constructor(private readonly _options: RefCountedCacheOptions<T>) {}

    public acquire(key: string): Promise<T | null> {
        this._refs.set(key, (this._refs.get(key) ?? 0) + 1);
        const hit = this._values.get(key);
        if (hit !== undefined) return Promise.resolve(hit);
        const inflight = this._pending.get(key);
        if (inflight) return inflight;
        const p = this._options.load(key).then(
            (value) => this._settle(key, value),
            () => this._settle(key, null),
        );
        this._pending.set(key, p);
        return p;
    }

    public release(key: string): void {
        const n = this._refs.get(key) ?? 0;
        if (n <= 0) return;
        if (n > 1) {
            this._refs.set(key, n - 1);
            return;
        }
        this._refs.delete(key);
        const value = this._values.get(key);
        if (value !== undefined) {
            this._values.delete(key);
            this._options.dispose(key, value);
        }
    }

    public refCount(key: string): number {
        return this._refs.get(key) ?? 0;
    }

    public isLoaded(key: string): boolean {
        return this._values.has(key);
    }

    private _settle(key: string, value: T | null): T | null {
        this._pending.delete(key);
        if (value === null) {
            // 載入失敗：這次取用不算數
            const n = this._refs.get(key) ?? 0;
            if (n > 0) this._refs.delete(key);
            return null;
        }
        if ((this._refs.get(key) ?? 0) <= 0) {
            this._options.dispose(key, value);
            return null;
        }
        this._values.set(key, value);
        return value;
    }
}
