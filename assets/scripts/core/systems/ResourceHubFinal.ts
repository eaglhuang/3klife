/**
 * ResourceHubFinal — 全遊戲資源管理器正式版。純邏輯，執行期不依賴 cc。
 *
 * 借還帳目直接用 ResourceHubCore 那一份（凍結接口、已有契約測試），底下墊 ResourceIdleCache，
 * 多出：閒置快取、記憶體預算、外洩報告。接 Cocos 的部分在 ResourceFinalBackend.ts。
 */
import { createTransitionalHub } from './ResourceHubCore';
import { IdleCacheOptions, IdleCacheStats, MemoryBudget, ResourceIdleCache } from './ResourceIdleCache';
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

const DEFAULT_LEAK = { oldMs: 10 * 60_000, stuckMs: 30_000, sameScope: 4 };

const rowKey = (b: BorrowInfo): string => `${b.scope}|${b.bundle}|${b.kind}|${b.path}`;

export class FinalResourceHub implements ResourceHub {
    private readonly inner: ResourceHub;
    private readonly cache: ResourceIdleCache;
    private readonly roots = new Map<ResourceScope, number>();

    constructor(backend: ResourceBackend, options: IdleCacheOptions) {
        this.cache = new ResourceIdleCache(backend, options);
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

export function createFinalHub(backend: ResourceBackend, options: IdleCacheOptions): FinalResourceHub {
    return new FinalResourceHub(backend, options);
}
