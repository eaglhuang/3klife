// @spec-source → 場景大圖共用載入器；PROG-2-12215
/**
 * BigImageCache — 場景大圖的引用計數＋LRU＋記憶體預算快取（純邏輯，不 import cc）。
 *
 * 為什麼：場景大圖（生活圈場景、天下地圖底圖）一張 2K 圖約 16MB 以上，離開畫面不卸載，手機很快閃退。
 *
 * 規則：
 * - acquire() 回傳 handle；handle.release() 才算離開。引用數為 0 的項目進入「可淘汰」池。
 * - 可淘汰池依「最久未用」淘汰，直到張數 <= maxEntries 且估算位元組 <= budgetBytes。
 * - 被引用中（refs>0）、載入中的項目一律不淘汰（因此暫時可超過上限，放開後立即補淘汰）。
 * - thumbPath：先載縮圖並回呼 onThumb，大圖完成後回呼 onFull；縮圖在大圖到手或 handle 釋放時放手。
 * - 呼叫端提早 release()：之後所有回呼都不再觸發；載入仍會完成並落入快取（引用數 0、可被淘汰），不洩漏。
 * - preload(path)：只載入不持有，結果受同一套 LRU／預算管理。
 *
 * Cocos 呼叫（resources.load／addRef／decRef）由 BigImageLoaderCc.ts 注入（BigImageLoader 介面），本檔可單測。
 */

/** 注入的載入器介面；T 通常是 SpriteFrame，但本檔不依賴 cc。 */
export interface BigImageLoader<T> {
    /** 非同步載入；done 只能呼叫一次。 */
    load(path: string, done: (err: unknown | null, asset?: T) => void): void;
    /** 估算位元組（寬×高×4）。 */
    sizeOf(asset: T): number;
    /** 快取持有：Cocos 端對應 asset.addRef()。 */
    retain(asset: T): void;
    /** 快取放手：Cocos 端對應 asset.decRef()（引用歸零時引擎釋放貼圖）。 */
    dispose(asset: T): void;
}

export interface BigImageCacheOptions {
    /** 最多保留幾張（含預載、不含被引用中超出的部分）。預設 3。 */
    maxEntries?: number;
    /** 估算記憶體預算（位元組）。預設 64MB。 */
    budgetBytes?: number;
}

export interface AcquireOptions<T> {
    /** 縮圖路徑；先載先顯示。 */
    thumbPath?: string;
    onThumb?: (asset: T) => void;
    onFull?: (asset: T) => void;
    onError?: (err: unknown) => void;
}

export interface BigImageHandle<T> {
    readonly path: string;
    /** 大圖已到手時回傳資產，否則 null。 */
    readonly asset: T | null;
    /** 目前可顯示的資產：大圖優先，否則縮圖。 */
    readonly displayAsset: T | null;
    readonly released: boolean;
    release(): void;
}

export interface BigImageStats {
    entries: number;
    loading: number;
    bytes: number;
    hits: number;
    misses: number;
    evictions: number;
    maxEntries: number;
    budgetBytes: number;
}

interface Entry<T> {
    path: string;
    state: 'loading' | 'ready';
    asset: T | null;
    bytes: number;
    refs: number;
    lastUsed: number;
    waiters: Array<(err: unknown | null, asset?: T) => void>;
}

export const DEFAULT_MAX_ENTRIES = 3;
export const DEFAULT_BUDGET_BYTES = 64 * 1024 * 1024;

export class BigImageCache<T> {
    private readonly entries = new Map<string, Entry<T>>();
    private tick = 0;
    private hits = 0;
    private misses = 0;
    private evictions = 0;
    private maxEntries: number;
    private budgetBytes: number;

    constructor(private readonly loader: BigImageLoader<T>, opts: BigImageCacheOptions = {}) {
        this.maxEntries = Math.max(1, opts.maxEntries ?? DEFAULT_MAX_ENTRIES);
        this.budgetBytes = Math.max(0, opts.budgetBytes ?? DEFAULT_BUDGET_BYTES);
    }

    configure(opts: BigImageCacheOptions): void {
        if (opts.maxEntries !== undefined) this.maxEntries = Math.max(1, opts.maxEntries);
        if (opts.budgetBytes !== undefined) this.budgetBytes = Math.max(0, opts.budgetBytes);
        this.evict();
    }

    /** 取得大圖；回傳 handle，離開畫面務必呼叫 handle.release()。 */
    acquire(path: string, opts: AcquireOptions<T> = {}): BigImageHandle<T> {
        let full: T | null = null;
        let thumb: T | null = null;
        let released = false;
        let thumbEntry: Entry<T> | null = null;
        const fullEntry = this.ref(path);

        const dropThumb = (): void => {
            if (thumbEntry) { this.unref(thumbEntry); thumbEntry = null; }
        };
        const handle: BigImageHandle<T> = {
            path,
            get asset() { return full; },
            get displayAsset() { return full ?? thumb; },
            get released() { return released; },
            release: () => {
                if (released) return;
                released = true;
                dropThumb();
                this.unref(fullEntry);
                this.evict();
            },
        };

        this.whenReady(fullEntry, (err, asset) => {
            if (released) return; // 已離開：不回呼；項目留在快取由 LRU 管
            if (err || !asset) { dropThumb(); opts.onError?.(err ?? new Error('load failed')); return; }
            full = asset;
            dropThumb();
            opts.onFull?.(asset);
        });

        if (opts.thumbPath && opts.thumbPath !== path && fullEntry.state !== 'ready') {
            thumbEntry = this.ref(opts.thumbPath);
            this.whenReady(thumbEntry, (err, asset) => {
                if (released || full || err || !asset) return; // 大圖先到或已離開就不用縮圖
                thumb = asset;
                opts.onThumb?.(asset);
            });
        }
        return handle;
    }

    /** 預載：只載入、不持有；受 LRU／預算管理。 */
    preload(path: string): void {
        const e = this.entries.get(path);
        if (e) { e.lastUsed = ++this.tick; return; }
        const fresh = this.create(path);
        this.whenReady(fresh, () => undefined);
    }

    has(path: string): boolean {
        const e = this.entries.get(path);
        return !!e && e.state === 'ready';
    }

    refCount(path: string): number {
        return this.entries.get(path)?.refs ?? 0;
    }

    stats(): BigImageStats {
        let bytes = 0;
        let loading = 0;
        this.entries.forEach((e) => { if (e.state === 'ready') bytes += e.bytes; else loading++; });
        return {
            entries: this.entries.size - loading, loading, bytes,
            hits: this.hits, misses: this.misses, evictions: this.evictions,
            maxEntries: this.maxEntries, budgetBytes: this.budgetBytes,
        };
    }

    /** 清空所有「無人引用」項目（切換大區域時用）。 */
    purgeUnreferenced(): void {
        const saved = [this.maxEntries, this.budgetBytes];
        this.maxEntries = 0; this.budgetBytes = 0;
        this.evict();
        this.maxEntries = saved[0]; this.budgetBytes = saved[1];
    }

    /** 指定前綴的圖不留快取（離開佔記憶體的畫面時用）：沒人引用的立即放掉，還在載的載完就放；仍被引用的不動 */
    purge(prefix: string): void {
        this.entries.forEach((e) => {
            if (!e.path.startsWith(prefix) || e.refs > 0) return;
            if (e.state !== 'ready') { this.whenReady(e, () => this.drop(e)); return; }
            this.drop(e);
        });
    }

    private drop(e: Entry<T>): void {
        if (e.refs > 0 || this.entries.get(e.path) !== e) return;
        this.entries.delete(e.path);
        this.evictions++;
        if (e.asset !== null) this.loader.dispose(e.asset);
    }

    private ref(path: string): Entry<T> {
        let e = this.entries.get(path);
        if (e) { this.hits++; } else { e = this.create(path); }
        e.refs++;
        e.lastUsed = ++this.tick;
        return e;
    }

    private unref(e: Entry<T>): void {
        e.refs = Math.max(0, e.refs - 1);
        e.lastUsed = ++this.tick;
    }

    private create(path: string): Entry<T> {
        this.misses++;
        const e: Entry<T> = { path, state: 'loading', asset: null, bytes: 0, refs: 0, lastUsed: ++this.tick, waiters: [] };
        this.entries.set(path, e);
        this.loader.load(path, (err, asset) => {
            const waiters = e.waiters;
            e.waiters = [];
            if (err || asset === undefined || asset === null) {
                if (this.entries.get(path) === e) this.entries.delete(path); // 失敗不進快取，下次重試
                waiters.forEach((w) => w(err ?? new Error('empty asset')));
                return;
            }
            this.loader.retain(asset);
            e.asset = asset;
            e.bytes = this.loader.sizeOf(asset);
            e.state = 'ready';
            e.lastUsed = ++this.tick;
            waiters.forEach((w) => w(null, asset));
            this.evict();
        });
        return e;
    }

    private whenReady(e: Entry<T>, cb: (err: unknown | null, asset?: T) => void): void {
        if (e.state === 'ready' && e.asset !== null) cb(null, e.asset);
        else e.waiters.push(cb);
    }

    /** 淘汰最久未用且 refs==0、已載完的項目，直到張數與預算都達標。 */
    private evict(): void {
        for (;;) {
            let count = 0;
            let bytes = 0;
            this.entries.forEach((e) => { if (e.state === 'ready') { count++; bytes += e.bytes; } });
            if (count <= this.maxEntries && bytes <= this.budgetBytes) return;
            let victim: Entry<T> | null = null;
            this.entries.forEach((e) => {
                if (e.state !== 'ready' || e.refs > 0) return;
                if (!victim || e.lastUsed < victim.lastUsed) victim = e;
            });
            if (!victim) return; // 全被引用中：暫時超額，放手後再補淘汰
            const v = victim as Entry<T>;
            this.entries.delete(v.path);
            this.evictions++;
            if (v.asset !== null) this.loader.dispose(v.asset);
        }
    }
}
