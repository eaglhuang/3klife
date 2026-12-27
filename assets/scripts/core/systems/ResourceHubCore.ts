/**
 * ResourceHubCore — ResourceScope 接口的帳目層（過渡版）與實作開關。純邏輯，執行期不依賴 cc。
 *
 * 帳目規則：同一 (分包, 種類, 路徑) 只向底層載一次，所有範圍的借用歸零才 dispose；
 * 載到一半就歸零時，載完立刻 dispose。沒有閒置快取（LRU 留給正式版）。
 * 物件池每個範圍各一份，dispose 時全部銷毀。
 */
import type { Node, Prefab } from 'cc';
import type {
    AssetRequest, BorrowFilter, BorrowInfo, DirItem, Lease, LoadedAsset, PoolOpts, RefCountedLike, ResKind, ResLoadOpts,
    ResourceBackend, ResourceHub, ResourceHubFactory, ResourceHubStats, ResourceScope, SpawnSource,
} from './ResourceScope';

const DEFAULT_POOL_MAX = 8;
const PINNED = 'pinned';

interface Entry {
    readonly key: string;
    refs: number;
    loaded: LoadedAsset | null;
    ready: Promise<unknown>;
}

interface Borrow {
    readonly path: string;
    readonly kind: ResKind | 'held';
    readonly bundle: string;
    readonly since: number;
    loading: boolean;
    done: boolean;
    giveBack(): void;
}

function normalizePath(path: string, kind: ResKind): string {
    const p = path.trim().replace(/\\/g, '/')
        .replace(/^db:\/\/assets\/resources\//i, '').replace(/^(assets\/)?resources\//i, '')
        .replace(/^\/+/, '').replace(/\/+/g, '/').replace(/\/+$/, '')
        .replace(/\.(png|jpg|jpeg|webp)(?=$|\/)/i, '');
    if (kind === 'sprite') return p.replace(/\/spriteFrame$/, '');
    if (kind === 'texture') return p.replace(/\/texture$/, '');
    return p;
}

function toRequest(path: string, kind: ResKind, opts: ResLoadOpts | undefined, dir: boolean): AssetRequest {
    const bundle = opts?.bundle && opts.bundle !== 'resources' ? opts.bundle : undefined;
    return { path: normalizePath(path, kind), kind, bundle, preferTexture: !!opts?.preferTexture, dir };
}

const keyOf = (r: AssetRequest): string => `${r.bundle ?? 'resources'}|${r.kind}|${r.dir ? 'dir' : 'one'}|${r.path}`;

function safely(fn: () => void): void {
    try { fn(); } catch (e) { console.warn('[ResourceScope] cleanup failed', e); }
}

class Ledger {
    private readonly entries = new Map<string, Entry>();

    constructor(private readonly backend: ResourceBackend) {}

    public get size(): number { return this.entries.size; }

    public retain(req: AssetRequest): Entry {
        const key = keyOf(req);
        const hit = this.entries.get(key);
        if (hit) { hit.refs++; return hit; }
        const entry: Entry = { key, refs: 1, loaded: null, ready: Promise.resolve() };
        this.entries.set(key, entry);
        entry.ready = new Promise<LoadedAsset>((resolve) => resolve(this.backend.load(req))).then(
            (loaded) => {
                entry.loaded = loaded;
                if (entry.refs <= 0) this.drop(entry);
                return loaded.asset;
            },
            (error) => {
                if (this.entries.get(key) === entry) this.entries.delete(key);
                throw error;
            },
        );
        return entry;
    }

    public giveBack(entry: Entry): void {
        entry.refs--;
        if (entry.refs <= 0 && entry.loaded) this.drop(entry);
    }

    private drop(entry: Entry): void {
        if (this.entries.get(entry.key) !== entry) return;
        this.entries.delete(entry.key);
        const loaded = entry.loaded!;
        safely(() => loaded.dispose());
    }
}

interface Pool { idle: Node[]; max: number }

class HubImpl implements ResourceHub {
    public readonly ledger: Ledger;
    public readonly live = new Set<ScopeImpl>();
    private seq = 0;
    private readonly pinScope: ScopeImpl;
    private readonly pins = new Map<string, { ok: Promise<boolean>; lease: Lease | null; cancelled: boolean }>();

    constructor(public readonly backend: ResourceBackend) {
        this.ledger = new Ledger(backend);
        this.pinScope = new ScopeImpl(this, PINNED, PINNED, null);
    }

    public nextId(name: string): string { return `${name}#${++this.seq}`; }

    public scope(name: string): ResourceScope {
        const s = new ScopeImpl(this, name, this.nextId(name), null);
        this.live.add(s);
        return s;
    }

    public pin(path: string, kind: ResKind, opts?: ResLoadOpts): Promise<boolean> {
        const key = keyOf(toRequest(path, kind, opts, false));
        const hit = this.pins.get(key);
        if (hit) return hit.ok;
        const pin = { ok: Promise.resolve(false), lease: null as Lease | null, cancelled: false };
        this.pins.set(key, pin);
        pin.ok = this.pinScope.load(path, kind, opts).then(
            (lease) => {
                if (pin.cancelled) { lease?.release(); return false; }
                pin.lease = lease;
                return !!lease;
            },
            () => {
                if (this.pins.get(key) === pin) this.pins.delete(key);
                return false;
            },
        );
        return pin.ok;
    }

    public unpin(path: string, kind: ResKind, opts?: ResLoadOpts): void {
        const key = keyOf(toRequest(path, kind, opts, false));
        const pin = this.pins.get(key);
        if (!pin) return;
        this.pins.delete(key);
        pin.cancelled = true;
        pin.lease?.release();
    }

    public borrows(filter: BorrowFilter = {}): BorrowInfo[] {
        const rows = new Map<string, BorrowInfo>();
        for (const s of [this.pinScope].concat(Array.from(this.live))) {
            if (filter.scope !== undefined && !s.matches(filter.scope)) continue;
            for (const b of s.items) {
                if (filter.path !== undefined && b.path !== filter.path) continue;
                const key = `${s.id}|${b.bundle}|${b.kind}|${b.path}`;
                let row = rows.get(key);
                if (!row) {
                    row = { scope: s.id, path: b.path, kind: b.kind, bundle: b.bundle, count: 0, loading: 0, since: b.since };
                    rows.set(key, row);
                }
                row.count++;
                if (b.loading) row.loading++;
                row.since = Math.min(row.since, b.since);
            }
        }
        return Array.from(rows.values());
    }

    public stats(): ResourceHubStats {
        const out: ResourceHubStats = {
            scopes: this.live.size, assets: this.ledger.size, borrows: this.pinScope.items.size,
            loading: 0, pinned: this.pins.size, liveNodes: 0, idleNodes: 0,
        };
        for (const b of this.pinScope.items) if (b.loading) out.loading++;
        for (const s of this.live) {
            out.borrows += s.items.size;
            out.liveNodes += s.liveNodes.size;
            for (const b of s.items) if (b.loading) out.loading++;
            for (const pool of s.pools.values()) out.idleNodes += pool.idle.length;
        }
        return out;
    }
}

class ScopeImpl implements ResourceScope {
    public disposed = false;
    public readonly items = new Set<Borrow>();
    public readonly pools = new Map<string, Pool>();
    public readonly liveNodes = new Map<Node, string>();
    private readonly children = new Set<ScopeImpl>();
    private readonly cleanups = new Set<() => void>();
    private readonly sourceKeys = new Map<SpawnSource, string>();

    constructor(
        private readonly hub: HubImpl,
        public readonly name: string,
        public readonly id: string,
        private readonly parent: ScopeImpl | null,
    ) {}

    public matches(filter: string): boolean {
        return this.id === filter || this.name === filter || this.id.startsWith(`${filter}/`)
            || !!this.parent?.matches(filter);
    }

    public load<T = unknown>(path: string, kind: ResKind, opts?: ResLoadOpts): Promise<Lease<T> | null> {
        return this.borrow<T>(toRequest(path, kind, opts, false));
    }

    public loadDir<T = unknown>(dir: string, kind: ResKind, opts?: ResLoadOpts): Promise<Lease<DirItem<T>[]> | null> {
        return this.borrow<DirItem<T>[]>(toRequest(dir, kind, opts, true));
    }

    public has(path: string, kind: ResKind, opts?: ResLoadOpts): boolean {
        return this.hub.backend.has(toRequest(path, kind, opts, false));
    }

    private async borrow<T>(req: AssetRequest): Promise<Lease<T> | null> {
        if (this.disposed) return null;
        const entry = this.hub.ledger.retain(req);
        const item = this.track(req.path, req.kind, req.bundle ?? 'resources', () => this.hub.ledger.giveBack(entry));
        item.loading = true;
        let asset: unknown;
        try {
            asset = await entry.ready;
        } catch (error) {
            if (item.done) return null;
            this.settle(item);
            throw error;
        }
        item.loading = false;
        if (item.done) return null;
        return { asset: asset as T, path: req.path, release: () => this.settle(item) };
    }

    private track(path: string, kind: ResKind | 'held', bundle: string, giveBack: () => void): Borrow {
        const item: Borrow = { path, kind, bundle, giveBack, since: Date.now(), loading: false, done: false };
        this.items.add(item);
        return item;
    }

    private settle(item: Borrow): void {
        if (item.done) return;
        item.done = true;
        this.items.delete(item);
        safely(item.giveBack);
    }

    public hold<T extends RefCountedLike>(asset: T, label = 'held'): Lease<T> | null {
        asset.addRef();
        if (this.disposed) { asset.decRef(); return null; }
        const item = this.track(label, 'held', 'resources', () => { asset.decRef(); });
        return { asset, path: label, release: () => this.settle(item) };
    }

    public defer(cleanup: () => void): () => void {
        let ran = false;
        const run = (): void => {
            if (ran) return;
            ran = true;
            this.cleanups.delete(run);
            safely(cleanup);
        };
        if (this.disposed) run();
        else this.cleanups.add(run);
        return run;
    }

    public spawn(source: SpawnSource, opts: PoolOpts = {}): Node | null {
        if (this.disposed) return null;
        const key = opts.key ?? this.keyOfSource(source);
        let pool = this.pools.get(key);
        if (!pool) { pool = { idle: [], max: DEFAULT_POOL_MAX }; this.pools.set(key, pool); }
        if (opts.max !== undefined) pool.max = Math.max(0, opts.max);
        let node: Node | undefined;
        while ((node = pool.idle.pop()) && !node.isValid) node = undefined;
        if (!node) node = typeof source === 'function' ? source() : this.hub.backend.instantiate(source as Prefab | Node);
        if (opts.parent) node.parent = opts.parent;
        node.active = true;
        this.liveNodes.set(node, key);
        return node;
    }

    private keyOfSource(source: SpawnSource): string {
        let key = this.sourceKeys.get(source);
        if (!key) { key = `source#${this.sourceKeys.size + 1}`; this.sourceKeys.set(source, key); }
        return key;
    }

    public recycle(node: Node): void {
        const key = this.liveNodes.get(node);
        if (key === undefined) {
            for (const pool of this.pools.values()) if (pool.idle.indexOf(node) >= 0) return;
            if (!node.isValid) return;
            if (!this.disposed) console.warn(`[ResourceScope] ${this.id} recycle 了不是自己 spawn 的節點: ${node.name}`);
            node.destroy();
            return;
        }
        this.liveNodes.delete(node);
        if (!node.isValid) return;
        const pool = this.pools.get(key)!;
        if (pool.idle.length >= pool.max) { node.destroy(); return; }
        node.active = false;
        node.removeFromParent();
        pool.idle.push(node);
    }

    public child(name: string): ResourceScope {
        const c = new ScopeImpl(this.hub, name, `${this.id}/${this.hub.nextId(name)}`, this);
        if (this.disposed) {
            c.disposed = true;
        } else {
            this.children.add(c);
            this.hub.live.add(c);
        }
        return c;
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        for (const c of Array.from(this.children)) c.dispose();
        const nodes = Array.from(this.liveNodes.keys());
        for (const pool of this.pools.values()) nodes.push(...pool.idle);
        this.liveNodes.clear();
        this.pools.clear();
        this.sourceKeys.clear();
        for (const node of nodes) safely(() => { if (node.isValid) node.destroy(); });
        for (const run of Array.from(this.cleanups).reverse()) run();
        for (const item of Array.from(this.items)) this.settle(item);
        this.parent?.children.delete(this);
        this.hub.live.delete(this);
    }
}

// ─── 實作開關 ────────────────────────────────────────────────────────────────

export const createTransitionalHub: ResourceHubFactory = (backend) => new HubImpl(backend);

const factories = new Map<string, ResourceHubFactory>([['transitional', createTransitionalHub]]);
let active = 'transitional';
/** 第一個實際建立的實作名稱 */
let built: string | null = null;

/** 正式版完成後在這裡登記 */
export function registerResourceHub(name: string, factory: ResourceHubFactory): void {
    factories.set(name, factory);
}

/** 切換實作；要在第一次使用 services().resource.scope 之前呼叫。名字沒登記回 false、維持原狀 */
export function useResourceHub(name: string): boolean {
    if (!factories.has(name)) return false;
    if (built && built !== name) console.warn(`[ResourceHub] ${name} 打開太晚：scope／pin 已經用 ${built} 建好了，這次不會生效`);
    active = name;
    return true;
}

export function createResourceHub(backend: ResourceBackend): ResourceHub {
    built ??= active;
    return factories.get(active)!(backend);
}
