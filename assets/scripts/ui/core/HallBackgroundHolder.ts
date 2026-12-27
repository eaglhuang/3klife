// @spec-source → 直式大廳 B 版：大廳底圖同時只留一張（總 PM 12/17）
/**
 * HallBackgroundHolder — 大廳底圖的單一持有者。季節、節慶、道具換圖都走同一個入口：
 * 新圖到手、換上畫面後才放掉上一張；快取上限 1 張，放掉的圖立刻卸載。純邏輯，不 import cc。
 */
import type { BigImageCache, BigImageHandle } from '../../core/bigimage/BigImageCache';

export class HallBackgroundHolder<T> {
    /** 畫面上那張 */
    private _shown: BigImageHandle<T> | null = null;
    /** 還在載入的下一張 */
    private _pending: BigImageHandle<T> | null = null;

    private _waiters: Array<() => void> = [];

    constructor(private readonly _cache: BigImageCache<T>) {}

    /** 目前沒有在載入中的圖時完成（載入畫面等它，回大廳才不閃黑） */
    ready(): Promise<void> {
        if (!this._pending) return Promise.resolve();
        return new Promise((resolve) => this._waiters.push(resolve));
    }

    /** 放掉畫面上與載入中的圖（離開大廳） */
    clear(): void {
        this._pending?.release();
        this._shown?.release();
        this._pending = null;
        this._shown = null;
        this._wake();
    }

    private _wake(): void {
        for (const resolve of this._waiters.splice(0)) resolve();
    }

    show(path: string, done: (asset: T | null) => void): void {
        // 上一次還沒載完就又換圖：取消它
        this._pending?.release();
        this._pending = null;
        let handle: BigImageHandle<T> | null = null;
        let settled: { asset: T | null } | null = null;
        const settle = (): void => {
            if (!handle || !settled) return;
            if (this._pending === handle) this._pending = null;
            done(settled.asset);
            if (settled.asset === null) {
                handle.release(); // 失敗保留上一張（畫面上還是它）
            } else {
                const previous = this._shown;
                this._shown = handle;
                previous?.release();
            }
            if (!this._pending) this._wake();
        };
        handle = this._cache.acquire(path, {
            onFull: (asset) => { settled = { asset }; settle(); },
            onError: () => { settled = { asset: null }; settle(); },
        });
        this._pending = handle;
        settle(); // 快取命中時回呼在 acquire 裡就發生了
    }
}
