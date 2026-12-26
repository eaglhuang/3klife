/**
 * ResourceHubFinal.test.ts — 資源管理器正式版：契約、閒置快取、預算、外洩報告、壓力測試。
 * 引擎全是假的（假 resources／假引用計數），不等於真 Cocos 的載入與釋放時序。
 */
import { assert, TestSuite } from './TestRunner';
import { buildResourceHubContract } from './ResourceScopeContract.test';
import { createLegacyBackend, LegacyResourceApi } from '../assets/scripts/core/systems/ResourceLegacyBackend';
import { createResourceHub, useResourceHub } from '../assets/scripts/core/systems/ResourceHubCore';
import { createFinalHub, FinalResourceHub, formatLeakReport } from '../assets/scripts/core/systems/ResourceHubFinal';
import { createFinalBackend, finalResourceHub, installFinalResourceHub } from '../assets/scripts/core/systems/ResourceFinalBackend';
import { IdleCacheOptions, MEMORY_BUDGETS, MemoryBudget } from '../assets/scripts/core/systems/ResourceIdleCache';
import type { ResKind, ResourceBackend, ResourceScope } from '../assets/scripts/core/systems/ResourceScope';

const ROOMY: MemoryBudget = { totalBytes: 1e9, idleBytes: 1e9, idleEntries: 1000, idleMs: 1e9 };
const NO_IDLE: MemoryBudget = { ...ROOMY, idleBytes: 0, idleEntries: 0 };

class FakeNode {
    isValid = true;
    active = false;
    parent: unknown = null;
    name = 'fake';
    destroy(): void { this.isValid = false; this.parent = null; }
    removeFromParent(): void { this.parent = null; }
}

/** 每張貼圖 100×100（40,000 bytes）；路徑以 big 開頭的是 1000×1000 */
function simpleBackend() {
    const loads: string[] = [];
    const disposed: string[] = [];
    const assets: any[] = [];
    const backend: ResourceBackend = {
        load: async (req) => {
            loads.push(req.path);
            if (req.path.startsWith('bad')) throw new Error(req.path);
            const side = req.path.startsWith('big') ? 1000 : 100;
            const asset = { path: req.path, width: side, height: side, isValid: true };
            assets.push(asset);
            return { asset, dispose: () => { disposed.push(req.path); } };
        },
        has: () => true,
        instantiate: () => new FakeNode() as any,
    };
    return { backend, loads, disposed, assets };
}

const setup = (budget: Partial<MemoryBudget> = {}, extra: Partial<IdleCacheOptions> = {}) => {
    const f = simpleBackend();
    return { ...f, hub: createFinalHub(f.backend, { budget: { ...ROOMY, ...budget }, ...extra }) };
};

async function useOnce(hub: FinalResourceHub, ...paths: string[]): Promise<void> {
    for (const p of paths) {
        const s = hub.scope('Page');
        await s.load(p, 'texture');
        s.dispose();
    }
}

async function muted<T>(fn: () => T | Promise<T>): Promise<T> {
    const warn = console.warn;
    console.warn = () => undefined;
    try { return await fn(); } finally { console.warn = warn; }
}

export function createResourceHubFinalContractSuite(): TestSuite {
    // 契約寫明「最後一個歸還立刻放」，和閒置快取的目的相反，所以用不留閒置的設定跑
    return buildResourceHubContract('正式版，不留閒置', (b) => createFinalHub(b, { budget: NO_IDLE }));
}

export function createResourceHubFinalExpiringContractSuite(): TestSuite {
    return buildResourceHubContract('正式版，經過閒置區、時限 0', (b) => createFinalHub(b, { budget: { ...ROOMY, idleMs: 0 } }));
}

export function createResourceIdleCacheSuite(): TestSuite {
    const suite = new TestSuite('資源正式版：閒置快取與預算');

    suite.test('歸零先留著，再借不重載；清閒置才放，且只放一次', async () => {
        const { hub, loads, disposed } = setup();
        await useOnce(hub, 'a', 'a');
        assert.equals('a', loads.join());
        assert.equals(0, disposed.length);
        assert.equals(0, hub.stats().assets + hub.stats().borrows);
        assert.equals(1, hub.cacheStats().idleEntries);
        hub.trimIdle();
        hub.trimIdle();
        assert.equals('a', disposed.join());
        assert.equals(0, hub.cacheStats().idleBytes + hub.cacheStats().usedBytes);
    });

    suite.test('閒置時同一路徑兩邊同時再借：不重載，共用同一份', async () => {
        const { hub, loads, disposed } = setup();
        await useOnce(hub, 'a');
        const a = hub.scope('A');
        const b = hub.scope('B');
        const [la, lb] = await Promise.all([a.load('a', 'texture'), b.load('a', 'texture')]);
        assert.isTrue(la!.asset === lb!.asset);
        a.dispose();
        hub.trimIdle();
        assert.equals(0, disposed.length);
        b.dispose();
        hub.trimIdle();
        assert.equals(1, loads.length);
        assert.equals(1, disposed.length);
    });

    suite.test('同時借 100 次只載一次', async () => {
        const { hub, loads } = setup();
        const scopes = Array.from({ length: 100 }, () => hub.scope('P'));
        await Promise.all(scopes.map((s) => s.load('a', 'texture')));
        assert.equals(1, loads.length);
        scopes.forEach((s) => s.dispose());
        assert.equals(0, hub.stats().borrows);
    });

    suite.test('超過份數先淘汰最久沒用的，重新用過的往後排', async () => {
        const { hub, disposed } = setup({ idleEntries: 2 });
        await useOnce(hub, 'a', 'b', 'a', 'c');
        assert.equals('b', disposed.join());
    });

    suite.test('超過閒置位元組：淘汰到上限內；單份就超過的直接放，不擠掉別人', async () => {
        const { hub, disposed } = setup({ idleBytes: 80_000 });
        await useOnce(hub, 'a', 'b', 'big');
        assert.equals('big', disposed.join());
        await useOnce(hub, 'c');
        assert.equals('big,a', disposed.join());
        assert.equals(80_000, hub.cacheStats().idleBytes);
    });

    suite.test('總預算：新載入會擠掉閒置的，使用中的不放並標示超過', async () => {
        const { hub, disposed } = setup({ totalBytes: 100_000 });
        await useOnce(hub, 'a');
        const s = hub.scope('Now');
        await s.load('b', 'texture');
        await s.load('c', 'texture');
        assert.equals('a', disposed.join());
        assert.isFalse(hub.cacheStats().overBudget);
        await s.load('d', 'texture');
        assert.equals('a', disposed.join());
        assert.isTrue(hub.cacheStats().overBudget);
    });

    suite.test('閒置逾時：sweep 時放掉到期的，沒到期的留著', async () => {
        let t = 0;
        const { hub, disposed } = setup({ idleMs: 100 }, { now: () => t });
        await useOnce(hub, 'a');
        t = 60;
        await useOnce(hub, 'b');
        t = 100;
        hub.sweep();
        assert.equals('a', disposed.join());
    });

    suite.test('執行中調低預算立刻淘汰；手機檔小於桌機檔', async () => {
        const { hub, disposed } = setup();
        await useOnce(hub, 'a', 'b');
        hub.setBudget({ idleEntries: 1 });
        assert.equals('a', disposed.join());
        const { mobile, desktop } = MEMORY_BUDGETS;
        assert.isTrue(mobile.totalBytes < desktop.totalBytes && mobile.idleBytes < desktop.idleBytes);
    });

    suite.test('閒置期間被別處銷毀：再借會重載，不借出壞掉的', async () => {
        const { hub, loads, disposed, assets } = setup();
        await useOnce(hub, 'a');
        assets[0].isValid = false;
        const lease = await hub.scope('A').load<any>('a', 'texture');
        assert.isTrue(lease!.asset.isValid);
        assert.equals(2, loads.length);
        assert.equals('a', disposed.join());
        assert.equals(40_000, hub.cacheStats().usedBytes);
        assert.equals(0, hub.cacheStats().idleBytes);
    });

    suite.test('閒置的整目錄裡壞一個，或 sprite 的貼圖壞了：都要重載', async () => {
        const made: any[] = [];
        const hub = createFinalHub({
            ...simpleBackend().backend,
            load: async (req) => {
                const texture = { width: 10, height: 10, isValid: true };
                made.push(texture);
                return { asset: req.dir ? [{ name: 'a', asset: { isValid: true } }, { name: 'b', asset: texture }] : { texture, isValid: true }, dispose: () => undefined };
            },
        }, { budget: ROOMY });
        for (let i = 0; i < 2; i++) {
            const s = hub.scope('A');
            await s.load('x', 'sprite');
            await s.loadDir('d', 'audio');
            s.dispose();
            made.forEach((t) => { t.isValid = false; });
        }
        assert.equals(4, made.length);
    });

    suite.test('還掉壞掉的那份時又同步借、關範圍：不會借到空的，也不漏放', async () => {
        const f = simpleBackend();
        let onDispose = (): void => undefined;
        const hub = createFinalHub({
            ...f.backend, load: async (r) => { const l = await f.backend.load(r); return { asset: l.asset, dispose: () => { l.dispose(); onDispose(); } }; },
        }, { budget: ROOMY });
        await useOnce(hub, 'a');
        f.assets[0].isValid = false;
        const closing = hub.scope('Closing');
        const other = hub.scope('Other');
        let again: Promise<any> = Promise.resolve(null);
        onDispose = () => { onDispose = () => undefined; again = other.load('a', 'texture'); closing.dispose(); };
        assert.isTrue((await closing.load('a', 'texture')) === null);
        assert.isTrue((await again).asset.isValid);
        other.dispose();
        hub.trimIdle();
        assert.equals(0, hub.stats().assets + hub.cacheStats().usedBytes + hub.cacheStats().idleBytes);
        assert.equals(f.loads.length, f.disposed.length);
    });

    suite.test('估算：合圖後看原圖、圖集與骨架加總、聲音依長度、量不到用固定值', async () => {
        const tex = (side: number) => ({ width: side, height: side });
        const byPath: Record<string, unknown> = {
            merged: { texture: tex(2048), original: { _texture: tex(10) } },
            atlas: { getSpriteFrames: () => [{ texture: tex(10) }, { texture: tex(20) }] },
            spine: { textures: [tex(10), tex(20)] },
            audio: { getDuration: () => 0.1 },
        };
        const bytes = async (path: string, kind: ResKind): Promise<number> => {
            const hub = createFinalHub({ ...simpleBackend().backend, load: async () => ({ asset: byPath[path] ?? {}, dispose: () => undefined }) }, { budget: ROOMY });
            const s = hub.scope('A');
            await s.load(path, kind);
            const used = hub.cacheStats().usedBytes;
            s.dispose();
            hub.trimIdle();
            assert.equals(0, Math.abs(hub.cacheStats().usedBytes) + Math.abs(hub.cacheStats().idleBytes));
            return used;
        };
        assert.equals(400, await bytes('merged', 'sprite'));
        assert.equals(2000, await bytes('atlas', 'atlas'));
        assert.equals(2000, await bytes('spine', 'spine'));
        assert.equals(35_280, await bytes('audio', 'audio'));
        assert.equals(4096, await bytes('mat', 'material'));
    });

    suite.test('同一物件兩次量到不同大小：兩本帳用同一個數字', async () => {
        const shared = {};
        const { hub } = setup({}, { measure: (req) => new Map([[shared, req.path === 'a' ? 100 : 900]]) });
        await useOnce(hub, 'a');
        const s = hub.scope('A');
        await s.load('b', 'texture');
        assert.equals(0, hub.cacheStats().idleBytes);
        s.dispose();
        hub.trimIdle();
        assert.equals(0, hub.cacheStats().idleBytes + hub.cacheStats().usedBytes);
    });

    suite.test('量大小時丟錯：照樣借得到、還得掉', async () => {
        const { hub, disposed } = setup({}, { measure: () => { throw new Error('boom'); } });
        await muted(() => useOnce(hub, 'a'));
        hub.trimIdle();
        assert.equals('a', disposed.join());
    });

    suite.test('trimIdle 只縮到指定大小；setBudget 忽略 undefined', async () => {
        const { hub, disposed } = setup();
        await useOnce(hub, 'a', 'b', 'c');
        hub.setBudget({ idleMs: undefined, idleEntries: undefined });
        assert.equals(0, disposed.length);
        hub.trimIdle(80_000);
        assert.equals('a', disposed.join());
    });

    suite.test('多張小圖共用一張大圖時只算一次；估算不受事後換圖影響', async () => {
        const atlas = { width: 100, height: 100 };
        const frames: any[] = [];
        const hub = createFinalHub({
            ...simpleBackend().backend,
            load: async () => { const asset = { texture: atlas as unknown }; frames.push(asset); return { asset, dispose: () => undefined }; },
        }, { budget: ROOMY });
        const s = hub.scope('A');
        await s.load('a', 'sprite');
        await s.load('b', 'sprite');
        assert.equals(40_000, hub.cacheStats().usedBytes);
        frames[0].texture = { width: 2048, height: 2048 };
        s.dispose();
        assert.equals(0, hub.cacheStats().usedBytes);
        assert.equals(40_000, hub.cacheStats().idleBytes);
        hub.trimIdle();
        assert.equals(0, hub.cacheStats().idleBytes);
    });

    suite.test('載入失敗不留帳，下次重載', async () => {
        const { hub, loads } = setup();
        const s = hub.scope('A');
        for (let i = 0; i < 2; i++) assert.equals('fail', await s.load('bad', 'texture').then(() => 'ok', () => 'fail'));
        assert.equals(2, loads.length);
        assert.equals(0, hub.cacheStats().usedEntries + hub.cacheStats().idleEntries + hub.stats().borrows);
    });

    suite.test('底層放的時候丟錯：帳照樣歸零', async () => {
        const f = simpleBackend();
        const hub = createFinalHub({
            ...f.backend, load: async () => ({ asset: {}, dispose: () => { throw new Error('boom'); } }),
        }, { budget: ROOMY });
        await useOnce(hub, 'a');
        await muted(() => hub.trimIdle());
        assert.equals(0, hub.cacheStats().idleEntries + hub.cacheStats().idleBytes);
    });

    return suite;
}

export function createResourceLeakReportSuite(): TestSuite {
    const suite = new TestSuite('資源正式版：外洩報告');

    suite.test('進頁前拍基準，離頁後只列多出來的；常駐不列', async () => {
        const { hub } = setup();
        const world = hub.scope('World');
        await world.load('bg', 'texture');
        const baseline = hub.leakBaseline();
        const page = hub.scope('Page');
        await page.load('a', 'texture');
        await hub.pin('font', 'font');
        const { suspects } = hub.leakReport({ baseline });
        assert.equals('open-scope Page#2  1,since-baseline Page#2 a 1', suspects.map((s) => `${s.reason} ${s.scope} ${s.path} ${s.count}`).sort().join());
        page.dispose();
        assert.equals(0, hub.leakReport({ baseline }).suspects.length);
    });

    suite.test('同一範圍重複借同一張、忘了還也抓得到', async () => {
        const { hub } = setup();
        const s = hub.scope('World');
        await s.load('a', 'texture');
        const baseline = hub.leakBaseline();
        await s.load('a', 'texture');
        const { suspects } = hub.leakReport({ baseline, oldMs: 0, stuckMs: 0, sameScope: 1 });
        assert.equals('since-baseline 1', suspects.map((x) => `${x.reason} ${x.count}`).join());
    });

    suite.test('只掛 defer、沒借東西的頁面忘了關：和基準比對也抓得到', () => {
        const { hub } = setup();
        const baseline = hub.leakBaseline();
        const page = hub.scope('Page');
        page.defer(() => undefined);
        assert.equals('open-scope', hub.leakReport({ baseline }).suspects.map((x) => x.reason).join());
        page.dispose();
        assert.equals(0, hub.leakReport({ baseline }).suspects.length);
    });

    suite.test('舊的那筆載好了、剛又借同一張：不算卡在載入', async () => {
        const { hub } = setup();
        const s = hub.scope('A');
        await s.load('a', 'texture');
        const p = s.load('a', 'texture');
        assert.equals(0, hub.leakReport({ stuckMs: 0 }).suspects.length);
        await p;
    });

    suite.test('借太久、卡在載入、同名範圍過多', async () => {
        const f = simpleBackend();
        const hub = createFinalHub({ ...f.backend, load: (r) => (r.path === 'hang' ? new Promise(() => undefined) : f.backend.load(r)) }, { budget: ROOMY });
        const s = hub.scope('A');
        await s.load('a', 'texture');
        void s.load('hang', 'texture');
        for (let i = 0; i < 4; i++) hub.scope('Popup');
        hub.scope('Closed').dispose();
        const report = hub.leakReport({ oldMs: 0, stuckMs: 0 });
        assert.equals('many-same-scope Popup,old-borrow a,stuck-loading hang',
            report.suspects.map((x) => `${x.reason} ${x.path || x.scope}`).sort().join());
        assert.contains(formatLeakReport(report), '疑似外洩 3');
        assert.equals(1, hub.leakReport().suspects.length);
    });

    return suite;
}

// ─── 假引擎：引用計數、延後銷毀、合圖 ─────────────────────────────────────────

class FakeAsset {
    ref = 0;
    isValid = true;
    name = '';
    constructor(protected readonly engine: FakeEngine, public path: string) {}
    addRef(): this {
        if (!this.isValid) this.engine.errors.push(`addRef 已銷毀 ${this.path}`);
        this.ref++;
        return this;
    }
    decRef(): this {
        if (this.ref <= 0) this.engine.errors.push(`多扣 ${this.path}`);
        this.ref--;
        if (this.ref <= 0) this.engine.dying.add(this);
        return this;
    }
    destroy(): void {
        if (!this.isValid) this.engine.errors.push(`重複銷毀 ${this.path}`);
        this.isValid = false;
    }
}
class FakeTexture extends FakeAsset { width = 256; height = 256; }
class FakeFrame extends FakeAsset { texture: unknown = null; }
class FakeJson extends FakeAsset { json = { path: this.path }; }

class FakeEngine {
    errors: string[] = [];
    brokenFrames = false;
    loads = 0;
    readonly dying = new Set<FakeAsset>();
    readonly live = new Map<string, FakeAsset>();
    readonly wrapped: any[] = [];
    readonly atlas = new FakeTexture(this, 'ENGINE-ATLAS');
    private queue: Array<() => void> = [];

    constructor() {
        // 引擎自己的大圖，誰都不可以動
        this.atlas.decRef = () => { this.errors.push('動到引擎合圖'); return this.atlas; };
        this.atlas.destroy = () => { this.errors.push('銷毀引擎合圖'); };
    }

    private exists(path: string, type: unknown, cc: any): boolean {
        if (path.startsWith('bad')) return false;
        if (type === cc.SpriteFrame) return !path.startsWith('png') && path.endsWith('/spriteFrame');
        return type !== cc.Texture2D || path.endsWith('/texture');
    }

    private make(path: string, type: unknown, cc: any): FakeAsset | null {
        const base = path.replace(/\/(spriteFrame|texture)$/, '');
        if (!this.exists(path, type, cc) || (this.brokenFrames && type === cc.SpriteFrame)) return null;
        if (type === cc.SpriteFrame) {
            const frame = new FakeFrame(this, path);
            const texture = this.get(`${base}/texture`, cc.Texture2D, cc)!.addRef();
            frame.texture = texture;
            const destroy = frame.destroy.bind(frame);
            frame.destroy = () => { destroy(); texture.decRef(); };
            return frame;
        }
        if (type === cc.Texture2D) return new FakeTexture(this, path);
        if (type === cc.JsonAsset) return new FakeJson(this, path);
        return new FakeAsset(this, path);
    }

    private get(path: string, type: unknown, cc: any): FakeAsset | null {
        const hit = this.live.get(path);
        if (hit) return hit;
        const made = this.make(path, type, cc);
        if (made) { this.live.set(path, made); this.loads++; }
        return made;
    }

    bundle(cc: any): any {
        return {
            load: (path: string, type: unknown, cb: (e: unknown, a: unknown) => void) => {
                this.queue.push(() => { const a = this.get(path, type, cc); cb(a ? null : new Error(path), a); });
            },
            getInfoWithPath: (path: string, type: unknown) => this.exists(path, type, cc),
            loadDir: (path: string, type: unknown, cb: (e: unknown, a: unknown) => void) => {
                this.queue.push(() => cb(null, [0, 1, 2].map((i) => this.get(`${path}/${i}`, type, cc))));
            },
        };
    }

    /** 一幀：回應排隊中的載入，然後銷毀歸零的（引擎在幀尾才真的放） */
    async frame(): Promise<void> {
        const microtasks = async (): Promise<void> => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
        await microtasks();   // 讓剛發出的載入先排進來
        this.queue.splice(0).forEach((run) => run());
        await microtasks();
        while (this.dying.size > 0) {
            const batch = Array.from(this.dying);
            this.dying.clear();
            for (const a of batch) {
                if (a.ref > 0 || !a.isValid) continue;
                a.destroy();
                this.live.delete(a.path);
            }
        }
    }
}

async function withEngine(run: (engine: FakeEngine, hub: FinalResourceHub) => Promise<void>, budget: MemoryBudget): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const cc = require('cc');
    const real = { SpriteFrame: cc.SpriteFrame, resources: cc.resources, getBundle: cc.assetManager.getBundle, isValid: cc.isValid };
    cc.isValid = (x: any) => !!x && x.isValid !== false;
    const engine = new FakeEngine();
    const bundle = engine.bundle(cc);
    cc.SpriteFrame = class {
        isValid = true;
        texture: unknown = null;
        refCount = 0;
        constructor() { engine.wrapped.push(this); }
        addRef(): void { this.refCount++; }
        decRef(): void { if (--this.refCount < 0) engine.errors.push('多扣自包 frame'); }
        destroy(): void { if (!this.isValid) engine.errors.push('重複銷毀自包 frame'); this.isValid = false; }
    };
    cc.resources = bundle;
    cc.assetManager.getBundle = () => bundle;
    const resident = async (p: string) => ({ p });
    const rm: LegacyResourceApi = {
        loadSpriteFrame: resident, releaseSpriteFrame: () => undefined, loadJson: resident,
        loadPrefab: resident, loadBundlePrefab: resident, loadFont: resident,
    };
    const legacy = { ...createLegacyBackend(rm), instantiate: () => new FakeNode() as any };
    try {
        await run(engine, createFinalHub(createFinalBackend(legacy), { budget, skipIdle: (r) => r.kind === 'prefab' && !r.dir }));
    } finally {
        cc.SpriteFrame = real.SpriteFrame;
        cc.resources = real.resources;
        cc.isValid = real.isValid;
        cc.assetManager.getBundle = real.getBundle;
    }
}

/** 固定種子，失敗可重現 */
function seeded(seed: number): (n: number) => number {
    let x = seed;
    return (n) => { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; return (x >>> 8) % n; };
}

export function createResourceFinalBackendSuite(): TestSuite {
    const suite = new TestSuite('資源正式版：接引擎（假引擎）');

    suite.test('json、font、sprite、貼圖型 sprite、整目錄：歸零後引擎真的全放', async () => {
        await withEngine(async (engine, hub) => {
            const s = hub.scope('A');
            const all = [s.load('d/a', 'json'), s.load('f/a', 'font'), s.load('ui/a', 'sprite'), s.load('png/a', 'sprite'),
                s.load('png/b', 'sprite', { preferTexture: true }), s.loadDir('dir', 'audio')];
            for (let i = 0; i < 6; i++) await engine.frame();
            const leases = await Promise.all(all);
            assert.equals('d/a', (leases[0]!.asset as { path: string }).path);
            assert.isTrue(engine.live.size > 0);
            s.dispose();
            await engine.frame();
            assert.equals('', Array.from(engine.live.keys()).join());
            assert.isTrue(engine.wrapped.every((f) => !f.isValid));
            assert.equals('', engine.errors.join());
        }, NO_IDLE);
    });

    suite.test('引擎合圖後歸還：只放原 frame 與原貼圖，不碰大圖', async () => {
        await withEngine(async (engine, hub) => {
            const s = hub.scope('A');
            const all = [s.load<any>('ui/a', 'sprite'), s.load<any>('png/a', 'sprite', { preferTexture: true })];
            for (let i = 0; i < 4; i++) await engine.frame();
            for (const lease of await Promise.all(all)) lease!.asset.texture = engine.atlas;
            s.dispose();
            hub.trimIdle();
            await engine.frame();
            assert.equals(0, engine.live.size);
            assert.equals('', engine.errors.join());
        }, ROOMY);
    });

    suite.test('舊程式還持有同一份時，這邊歸零不會放掉它', async () => {
        await withEngine(async (engine, hub) => {
            const s = hub.scope('A');
            const p = s.load('d/a', 'json');
            await engine.frame();
            await p;
            const shared = engine.live.get('d/a')!.addRef();
            s.dispose();
            await engine.frame();
            assert.isTrue(shared.isValid);
            assert.equals(1, shared.ref);
        }, NO_IDLE);
    });

    suite.test('自包的 frame 還有別人接管時，先不銷毀也不還貼圖；對方放手後收掉', async () => {
        await withEngine(async (engine, hub) => {
            const a = hub.scope('A');
            const b = hub.scope('B');
            const p = a.load<any>('png/a', 'sprite', { preferTexture: true });
            await engine.frame();
            const frame = (await p)!.asset;
            assert.isTrue(frame.packable === false);
            assert.equals(256, frame.rect.width);
            b.hold(frame);
            a.dispose();
            await engine.frame();
            assert.isTrue(frame.isValid && engine.live.get('png/a/texture')!.isValid);
            b.dispose();
            void hub.scope('C').load('d/a', 'json');   // 下一次載入時順便收
            for (let i = 0; i < 2; i++) await engine.frame();
            assert.isFalse(frame.isValid);
            assert.equals('d/a', Array.from(engine.live.keys()).join());
            assert.equals('', engine.errors.join());
        }, NO_IDLE);
    });

    suite.test('包 frame 失敗：貼圖還回去', async () => {
        await withEngine(async (engine, hub) => {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            require('cc').SpriteFrame = class { constructor() { throw new Error('boom'); } };
            const p = hub.scope('A').load('png/a', 'sprite', { preferTexture: true }).then(() => 'ok', () => 'fail');
            for (let i = 0; i < 2; i++) await engine.frame();
            assert.equals('fail', await p);
            assert.equals(0, engine.live.size);
        }, NO_IDLE);
    });

    suite.test('has 與 load 一致；有 spriteFrame 卻載入出錯時不退成整張貼圖', async () => {
        await withEngine(async (engine, hub) => {
            const s = hub.scope('A');
            assert.isTrue(s.has('png/a', 'sprite') && s.has('ui/a', 'sprite'));
            assert.isFalse(s.has('bad/a', 'sprite'));
            engine.brokenFrames = true;
            const p = s.load('ui/a', 'sprite').then(() => 'ok', (e) => String(e));
            for (let i = 0; i < 4; i++) await engine.frame();
            assert.notEquals('ok', await p);
            assert.equals(0, engine.wrapped.length);
        }, NO_IDLE);
    });

    suite.test('單一 prefab 走常駐、不佔閒置區；大小含相依貼圖', async () => {
        await withEngine(async (engine) => {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const cc = require('cc');
            const texture = Object.assign(new cc.Texture2D(), { width: 100, height: 100 });
            cc.assetManager.dependUtil = { getDepsRecursively: () => ['t', 'other'] };
            cc.assetManager.assets = new Map<string, unknown>([['t', texture], ['other', {}]]);
            const calls: string[] = [];
            installFinalResourceHub('desktop');
            try {
                const hub = createResourceHub({
                    ...simpleBackend().backend,
                    load: async (r) => { calls.push(`${r.bundle}:${r.path}`); return { asset: { _uuid: 'p' }, dispose: () => undefined }; },
                }) as FinalResourceHub;
                const s = hub.scope('A');
                await s.load('p/a', 'prefab');
                assert.equals('undefined:p/a', calls.join());
                assert.equals(40_000 + 64 * 1024, hub.cacheStats().usedBytes);
                s.dispose();
                assert.equals(0, hub.cacheStats().idleEntries);
            } finally {
                useResourceHub('transitional');
                delete cc.assetManager.dependUtil;
                delete cc.assetManager.assets;
            }
            assert.equals('', engine.errors.join());
        }, NO_IDLE);
    });

    suite.test('啟用入口：切到正式版，手機用手機預算', () => {
        assert.isTrue(installFinalResourceHub('mobile'));
        try {
            const hub = createResourceHub(simpleBackend().backend);
            assert.isTrue(hub === finalResourceHub());
            assert.equals(MEMORY_BUDGETS.mobile.totalBytes, finalResourceHub()!.budget().totalBytes);
        } finally {
            useResourceHub('transitional');
        }
    });

    return suite;
}

export function createResourceStressSuite(): TestSuite {
    const suite = new TestSuite('資源正式版：壓力測試（假引擎）');
    const PAGES = 50;
    const ROUNDS = 1000;

    const stress = (label: string, budget: MemoryBudget) => suite.test(`${PAGES} 個頁面開關 ${ROUNDS} 次，全部歸零（${label}）`, async () => {
        await withEngine(async (engine, hub) => {
            const rnd = seeded(20261226);
            const open: Array<ResourceScope | null> = Array.from({ length: PAGES }, () => null);
            const showing = new Map<ResourceScope, any[]>();
            const track = (s: ResourceScope, p: Promise<any>): void => {
                p.then((lease) => {
                    if (!lease) return;
                    const got: any[] = Array.isArray(lease.asset) ? lease.asset.map((x: any) => x.asset) : [lease.asset];
                    // 一半的圖上畫面後被引擎合進大圖
                    if (rnd(2) === 0) got.forEach((a) => { if ('texture' in a) a.texture = engine.atlas; });
                    showing.get(s)?.push(...got);
                }, () => undefined);
            };
            const kinds: ResKind[] = ['json', 'texture', 'audio', 'spine'];
            let opened = 0;
            let peak = 0;
            let checked = 0;
            let nullOrFail = 0;
            while (opened < ROUNDS) {
                // 每幀動 1～8 個頁面：開著的關掉，關著的打開；載入跨好幾幀，常常載到一半就關
                for (let k = rnd(8) + 1; k > 0 && opened < ROUNDS; k--) {
                    const i = rnd(PAGES);
                    const old = open[i];
                    if (old) { old.dispose(); if (rnd(4) === 0) old.dispose(); open[i] = null; continue; }
                    opened++;
                    const s = hub.scope(`Page${i}`);
                    open[i] = s;
                    showing.set(s, []);
                    track(s, s.load('ui/shared', 'sprite'));
                    track(s, s.load(`ui/p${i}`, 'sprite'));
                    track(s, s.load(`png/${i % 7}`, 'sprite', { preferTexture: true }));
                    track(s, s.load(`res/${kinds[i % 4]}/${i % 11}`, kinds[i % 4]));
                    track(s, s.loadDir(`dir${i % 3}`, 'audio'));
                    s.load('bad/x', 'texture').then((l) => { if (!l) nullOrFail++; }, () => { nullOrFail++; });
                    const popup = s.child('popup');
                    showing.set(popup, []);
                    track(popup, popup.load(`ui/p${rnd(PAGES)}`, 'sprite'));
                    if (rnd(2) === 0) popup.dispose();
                    const node = s.spawn({} as any, { key: 'fx', max: 2 })!;
                    s.spawn({} as any, { key: 'fx' });
                    if (rnd(2) === 0) s.recycle(node);
                }
                await engine.frame();
                showing.forEach((assets, s) => {
                    if (s.disposed) { showing.delete(s); return; }
                    checked += assets.length;
                    if (assets.some((a) => a.isValid === false)) engine.errors.push(`畫面上的資產被放掉 ${s.id}`);
                });
                peak = Math.max(peak, hub.stats().borrows);
            }
            open.forEach((s) => s?.dispose());
            for (let i = 0; i < 6; i++) await engine.frame();
            const st = hub.stats();
            assert.equals(0, st.borrows);
            assert.equals(0, st.scopes + st.assets + st.loading + st.liveNodes + st.idleNodes);
            assert.equals(0, hub.borrows().length);
            assert.equals(0, hub.leakReport({ oldMs: 0, stuckMs: 0, sameScope: 1 }).suspects.length);
            const c = hub.cacheStats();
            assert.equals(0, c.usedEntries + c.usedBytes);
            assert.isTrue(c.idleBytes <= budget.idleBytes && c.idleEntries <= budget.idleEntries);
            hub.trimIdle();
            for (let i = 0; i < 3; i++) await engine.frame();
            assert.equals('', Array.from(engine.live.keys()).join());
            assert.isTrue(engine.wrapped.every((f) => !f.isValid));
            assert.equals('', engine.errors.slice(0, 5).join('；'));
            assert.isTrue(peak > 50 && checked > ROUNDS && nullOrFail === ROUNDS);
        }, budget);
    });

    stress('不留閒置', NO_IDLE);
    stress('小閒置區、一直淘汰', { totalBytes: 4e6, idleBytes: 1e6, idleEntries: 6, idleMs: 1e9 });
    stress('手機預算', MEMORY_BUDGETS.mobile);

    return suite;
}
