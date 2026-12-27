/**
 * ResourceHubFinal — 全遊戲資源管理器正式版。純邏輯，執行期不依賴 cc。
 *
 * 借還帳目直接用 ResourceHubCore 那一份（凍結接口、已有契約測試），底下墊 ResourceIdleCache，
 * 多出：閒置快取、記憶體預算、外洩報告。接 Cocos 的部分在 ResourceFinalBackend.ts。
 */
import { createTransitionalHub } from './ResourceHubCore';
import {
    categoryOf, IdleCacheOptions, IdleCacheStats, MEM_CATEGORIES, MemCategory, MemoryBudget, ResourceIdleCache,
} from './ResourceIdleCache';
import type {
    BorrowFilter, BorrowInfo, ResKind, ResLoadOpts, ResourceBackend, ResourceHub, ResourceHubStats, ResourceScope,
} from './ResourceScope';

export type LeakReason =
    /** 基準之後才出現、現在還在（進頁前拍基準、離頁後比對，最準） */
    | 'since-baseline'
    /** 基準之後才開、現在還沒關的頂層範圍（只掛 defer 或節點、沒有借用也抓得到） */
    | 'open-scope'
    /** 載入太久沒結果 */
    | 'stuck-loading'
    /** 借很久沒還；本來就常開的頁面也會列出 */
    | 'old-borrow'
    /** 同名範圍同時開太多，多半是忘了 dispose */
    | 'many-same-scope';

export interface LeakSuspect {
    reason: LeakReason;
    scope: string;
    /** open-scope、many-same-scope 沒有單一路徑，為空字串 */
    path: string;
    kind: BorrowInfo['kind'] | 'scope';
    count: number;
    ageMs: number;
}

export interface LeakReport {
    suspects: LeakSuspect[];
    stats: ResourceHubStats;
    cache: IdleCacheStats;
}

export interface LeakOptions {
    /** 先前的 leakBaseline() */
    baseline?: LeakBaseline;
    oldMs?: number;
    stuckMs?: number;
    sameScope?: number;
}

export interface LeakBaseline {
    readonly borrows: ReadonlyMap<string, number>;
    /** 頂層範圍 id */
    readonly scopes: ReadonlySet<string>;
}

/** 一個範圍借了多少。同一張圖被兩個範圍借，兩邊都算全額 */
export interface ScopeUsage {
    scope: string;
    borrows: number;
    /** 估算位元組；hold() 接管的資產量不到，算 0 */
    bytes: number;
    byCategory: Record<MemCategory, number>;
}

/** 不經資源管理器載入、但要算進總量的快取（BigImage 等） */
export interface ExternalPool {
    name: string;
    category: MemCategory;
    bytes(): number;
    /** 放掉沒人用的；切畫面與記憶體警告時呼叫 */
    trim?(): void;
}

/** 模組層級的快取在載入時登記一次，之後裝的管理器都看得到 */
const sharedPools = new Set<ExternalPool>();

export function registerExternalPool(pool: ExternalPool): () => void {
    sharedPools.add(pool);
    return () => { sharedPools.delete(pool); };
}

const noBytes = (): Record<MemCategory, number> => ({ texture: 0, image: 0, audio: 0, other: 0 });

const DEFAULT_LEAK = { oldMs: 10 * 60_000, stuckMs: 30_000, sameScope: 4 };

const rowKey = (b: BorrowInfo): string => `${b.scope}|${b.bundle}|${b.kind}|${b.path}`;

export class FinalResourceHub implements ResourceHub {
    private readonly inner: ResourceHub;
    private readonly cache: ResourceIdleCache;
    private readonly roots = new Map<ResourceScope, number>();
    private readonly externals = new Set<ExternalPool>();

    constructor(backend: ResourceBackend, options: IdleCacheOptions) {
        this.cache = new ResourceIdleCache(backend, options);
        this.cache.setExternalBytes((category) => {
            let sum = 0;
            this.pools().forEach((pool) => { if (pool.category === category) sum += pool.bytes(); });
            return sum;
        });
        this.inner = createTransitionalHub(this.cache);
    }

    public scope(name: string): ResourceScope {
        const s = this.inner.scope(name);
        this.roots.set(s, Date.now());
        s.defer(() => { this.roots.delete(s); });
        return s;
    }

    public pin(path: string, kind: ResKind, opts?: ResLoadOpts): Promise<boolean> { return this.inner.pin(path, kind, opts); }
    public unpin(path: string, kind: ResKind, opts?: ResLoadOpts): void { this.inner.unpin(path, kind, opts); }
    public borrows(filter?: BorrowFilter): BorrowInfo[] { return this.inner.borrows(filter); }
    /** 閒置快取不算在內，另見 cacheStats() */
    public stats(): ResourceHubStats { return this.inner.stats(); }

    public cacheStats(): IdleCacheStats { return this.cache.stats(); }
    public budget(): MemoryBudget { return this.cache.getBudget(); }
    public setBudget(budget: Partial<MemoryBudget>): void { this.cache.setBudget(budget); }
    public sweep(): void { this.cache.sweep(); }
    public trimIdle(maxBytes?: number): void { this.cache.trimIdle(maxBytes); }

    /** 回傳取消登記的函式 */
    public external(pool: ExternalPool): () => void {
        this.externals.add(pool);
        return () => { this.externals.delete(pool); };
    }

    private pools(): ExternalPool[] { return Array.from(sharedPools).concat(Array.from(this.externals)); }

    /** 換場景、關大型畫面後呼叫：放掉外部快取裡沒人用的，再依上限與時限淘汰（閒置資產照最近使用留著） */
    public screenChanged(): void {
        this.pools().forEach((pool) => pool.trim?.());
        this.cache.sweep();
    }

    /** 各類目前總量（使用中＋閒置＋外部） */
    public totals(): Record<MemCategory, number> {
        const out = noBytes();
        MEM_CATEGORIES.forEach((c) => { out[c] = this.cache.bytesIn(c); });
        return out;
    }

    /** 誰借了多少，大的在前 */
    public usage(): ScopeUsage[] {
        const rows = new Map<string, ScopeUsage>();
        for (const b of this.borrows()) {
            const row = rows.get(b.scope) ?? { scope: b.scope, borrows: 0, bytes: 0, byCategory: noBytes() };
            rows.set(b.scope, row);
            row.borrows += b.count;
            if (b.kind === 'held') continue;
            const bytes = this.cache.bytesOf(b.bundle, b.kind, b.path);
            row.bytes += bytes;
            row.byCategory[categoryOf(b.kind)] += bytes;
        }
        return Array.from(rows.values()).sort((a, b) => b.bytes - a.bytes);
    }

    public leakBaseline(): LeakBaseline {
        return {
            borrows: new Map(this.borrows().map((b) => [rowKey(b), b.count] as [string, number])),
            scopes: new Set(Array.from(this.roots.keys()).map((s) => s.id)),
        };
    }

    /**
     * 常駐（pin）的不列。給了 baseline 就以比對為準，不再列 old-borrow、many-same-scope。
     * 看不到：沒有借用的子範圍、範圍已關但底層一直沒回應的載入（後者看 stats.assets 是否歸零）。
     */
    public leakReport(options: LeakOptions = {}): LeakReport {
        const { oldMs, stuckMs, sameScope } = { ...DEFAULT_LEAK, ...options };
        const now = Date.now();
        const suspects: LeakSuspect[] = [];
        for (const b of this.borrows()) {
            if (b.scope === 'pinned') continue;
            const ageMs = now - b.since;
            const row = { scope: b.scope, path: b.path, kind: b.kind, ageMs };
            const extra = options.baseline ? b.count - (options.baseline.borrows.get(rowKey(b)) ?? 0) : 0;
            if (extra > 0) suspects.push({ reason: 'since-baseline', ...row, count: extra });
            else if (b.loading === b.count && ageMs >= stuckMs) suspects.push({ reason: 'stuck-loading', ...row, count: b.loading });
            else if (!options.baseline && ageMs >= oldMs) suspects.push({ reason: 'old-borrow', ...row, count: b.count });
        }
        const { baseline } = options;
        const byName = new Map<string, { count: number; first: number }>();
        this.roots.forEach((openedAt, s) => {
            if (baseline) {
                if (!baseline.scopes.has(s.id)) {
                    suspects.push({ reason: 'open-scope', scope: s.id, path: '', kind: 'scope', count: 1, ageMs: now - openedAt });
                }
                return;
            }
            const row = byName.get(s.name);
            if (row) { row.count++; row.first = Math.min(row.first, openedAt); }
            else byName.set(s.name, { count: 1, first: openedAt });
        });
        byName.forEach(({ count, first }, name) => {
            if (count >= sameScope) {
                suspects.push({ reason: 'many-same-scope', scope: name, path: '', kind: 'scope', count, ageMs: now - first });
            }
        });
        suspects.sort((a, b) => b.ageMs - a.ageMs);
        return { suspects, stats: this.stats(), cache: this.cacheStats() };
    }
}

const mb = (bytes: number): string => `${(bytes / 1024 / 1024).toFixed(1)}MB`;

/** 給開發者看的純文字，不進畫面 */
export function formatLeakReport(report: LeakReport): string {
    const { suspects, stats, cache } = report;
    const head = `[資源] 範圍 ${stats.scopes}、借用 ${stats.borrows}、常駐 ${stats.pinned}；`
        + `使用中約 ${mb(cache.usedBytes)}、閒置約 ${mb(cache.idleBytes)}${cache.overBudget ? '（超過預算）' : ''}；疑似外洩 ${suspects.length}`;
    return [head, ...suspects.map((s) =>
        `  ${s.reason}  ${s.scope}  ${s.path || '-'} (${s.kind}) ×${s.count}  ${Math.round(s.ageMs / 1000)}s`)].join('\n');
}

export function formatUsage(rows: readonly ScopeUsage[], totals: Record<MemCategory, number>): string {
    const head = `[資源] 貼圖 ${mb(totals.texture)}、原圖 ${mb(totals.image)}、音訊 ${mb(totals.audio)}、其他 ${mb(totals.other)}`;
    return [head, ...rows.map((r) => `  ${r.scope}  ${mb(r.bytes)}（${r.borrows} 筆）`)].join('\n');
}

export function createFinalHub(backend: ResourceBackend, options: IdleCacheOptions): FinalResourceHub {
    return new FinalResourceHub(backend, options);
}
