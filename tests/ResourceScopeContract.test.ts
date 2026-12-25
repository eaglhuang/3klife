/**
 * ResourceScopeContract.test.ts — 資源接口（ResourceScope）的契約測試。
 * 過渡版與正式版跑同一套：正式版完成後在檔尾多匯出一個 create…Suite，把自己的 factory 傳給 buildResourceHubContract。
 */
import { resources } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { createResourceHub, createTransitionalHub, registerResourceHub, useResourceHub } from '../assets/scripts/core/systems/ResourceHubCore';
import { createLegacyBackend, LegacyResourceApi } from '../assets/scripts/core/systems/ResourceLegacyBackend';
import type { AssetRequest, LoadedAsset, ResourceBackend, ResourceHubFactory } from '../assets/scripts/core/systems/ResourceScope';
import { ResourceManager } from '../assets/scripts/core/systems/ResourceManager';

interface Pending { req: AssetRequest; ok(): void; fail(): void }

class FakeNode {
    isValid = true;
    active = false;
    parent: unknown = null;
    name = 'fake';
    destroy(): void { this.isValid = false; this.parent = null; }
    removeFromParent(): void { this.parent = null; }
}

function fakeBackend() {
    const pending: Pending[] = [];
    const loads: string[] = [];
    const disposed: string[] = [];
    let made = 0;
    const backend: ResourceBackend = {
        load(req) {
            loads.push(req.path);
            return new Promise<LoadedAsset>((resolve, reject) => pending.push({
                req,
                ok: () => resolve({ asset: { path: req.path }, dispose: () => { disposed.push(req.path); } }),
                fail: () => reject(new Error(`fail ${req.path}`)),
            }));
        },
        has: (req) => req.path !== 'missing',
        instantiate: () => { made++; return new FakeNode() as any; },
    };
    /** 把目前排隊的載入全部完成（或失敗），並讓 then 鏈跑完 */
    const flush = async (ok = true): Promise<void> => {
        pending.splice(0).forEach((p) => (ok ? p.ok() : p.fail()));
        for (let i = 0; i < 5; i++) await Promise.resolve();
    };
    return { backend, pending, loads, disposed, flush, made: () => made };
}

const prefab = {} as any;

/** 任何 decRef／destroy 都記下來 */
function spyAsset(name: string, log: string[]) {
    return {
        addRef: () => undefined,
        decRef: () => { log.push(`${name}:decRef`); },
        destroy: () => { log.push(`${name}:destroy`); },
    };
}

export function buildResourceHubContract(label: string, factory: ResourceHubFactory): TestSuite {
    const suite = new TestSuite(`資源接口契約（${label}）`);
    const setup = () => {
        const f = fakeBackend();
        return { ...f, hub: factory(f.backend) };
    };

    suite.test('同路徑併發只載一次，跨範圍共用，最後一個歸還才放', async () => {
        const { hub, loads, disposed, flush } = setup();
        const a = hub.scope('A');
        const b = hub.scope('B');
        const pa = a.load('ui/x', 'sprite');
        const pb = b.load('ui/x/spriteFrame', 'sprite');
        await flush();
        const [la, lb] = await Promise.all([pa, pb]);
        assert.equals(1, loads.length);
        assert.isTrue(la!.asset === lb!.asset);
        a.dispose();
        assert.equals(0, disposed.length);
        b.dispose();
        assert.equals(1, disposed.length);
    });

    suite.test('重複歸還不多扣', async () => {
        const { hub, disposed, flush } = setup();
        const s = hub.scope('A');
        const p1 = s.load('x', 'audio');
        const p2 = s.load('x', 'audio');
        await flush();
        const [l1, l2] = await Promise.all([p1, p2]);
        l1!.release();
        l1!.release();
        assert.equals(0, disposed.length);
        l2!.release();
        assert.equals(1, disposed.length);
        s.dispose();
        s.dispose();
        assert.equals(1, disposed.length);
    });

    suite.test('不同種類、分包各自記帳', async () => {
        const { hub, loads, flush } = setup();
        const s = hub.scope('A');
        const all = [s.load('x', 'sprite'), s.load('x', 'texture'), s.load('x', 'audio'), s.load('x', 'audio', { bundle: 'audio' }), s.loadDir('x', 'audio')];
        await flush();
        await Promise.all(all);
        assert.equals(5, loads.length);
        assert.equals(5, hub.stats().assets);
        s.dispose();
        assert.equals(0, hub.stats().assets);
    });

    suite.test('載入失敗：reject、不記帳，下次可重試', async () => {
        const { hub, loads, disposed, flush } = setup();
        const s = hub.scope('A');
        const bad = s.load('x', 'sprite').then(() => 'ok', () => 'fail');
        await flush(false);
        assert.equals('fail', await bad);
        assert.equals(0, hub.stats().borrows);
        assert.equals(0, hub.stats().assets);
        const again = s.load('x', 'sprite');
        await flush();
        assert.isTrue(!!(await again));
        assert.equals(2, loads.length);
        assert.equals(0, disposed.length);
    });

    suite.test('載到一半 dispose：回 null、載完立刻歸還', async () => {
        const { hub, disposed, flush } = setup();
        const s = hub.scope('A');
        const p = s.load('x', 'sprite');
        s.dispose();
        assert.equals(0, hub.borrows().length);
        await flush();
        assert.isTrue((await p) === null);
        assert.equals(1, disposed.length);
        assert.equals(0, hub.stats().assets);
    });

    suite.test('載到一半 dispose 後載入失敗：回 null 不丟錯', async () => {
        const { hub, flush } = setup();
        const s = hub.scope('A');
        const p = s.load('x', 'sprite');
        s.dispose();
        await flush(false);
        assert.isTrue((await p) === null);
    });

    suite.test('一方載到一半關閉，另一方照常拿到且不提早放', async () => {
        const { hub, disposed, flush } = setup();
        const a = hub.scope('A');
        const b = hub.scope('B');
        const pa = a.load('x', 'sprite');
        const pb = b.load('x', 'sprite');
        a.dispose();
        await flush();
        assert.isTrue((await pa) === null);
        assert.isTrue(!!(await pb));
        assert.equals(0, disposed.length);
        b.dispose();
        assert.equals(1, disposed.length);
    });

    suite.test('關閉後全歸零再重借：載到一半仍共用同一次載入', async () => {
        const { hub, loads, disposed, flush } = setup();
        const a = hub.scope('A');
        void a.load('x', 'sprite');
        a.dispose();
        const b = hub.scope('B');
        const p = b.load('x', 'sprite');
        await flush();
        assert.isTrue(!!(await p));
        assert.equals(1, loads.length);
        assert.equals(0, disposed.length);
    });

    suite.test('dispose 後不能再借', async () => {
        const { hub, loads } = setup();
        const s = hub.scope('A');
        s.dispose();
        assert.isTrue((await s.load('x', 'sprite')) === null);
        assert.isTrue(s.spawn(prefab) === null);
        assert.equals(0, loads.length);
    });

    suite.test('spawn／recycle 重用節點，重複 recycle 無效', () => {
        const { hub, made } = setup();
        const s = hub.scope('A');
        const n = s.spawn(prefab)!;
        s.recycle(n);
        s.recycle(n);
        assert.equals(1, hub.stats().idleNodes);
        assert.isTrue(n.isValid);
        assert.isTrue(s.spawn(prefab) === n);
        assert.isTrue(n.active);
        assert.equals(1, made());
        assert.isTrue(s.spawn(prefab) !== n);
        assert.equals(2, made());
    });

    suite.test('超過池上限就銷毀', () => {
        const { hub } = setup();
        const s = hub.scope('A');
        const a = s.spawn(prefab, { max: 1 })!;
        const b = s.spawn(prefab)!;
        s.recycle(a);
        s.recycle(b);
        assert.isTrue(a.isValid);
        assert.isFalse(b.isValid);
        assert.equals(1, hub.stats().idleNodes);
    });

    suite.test('recycle 外來節點：銷毀', () => {
        const { hub } = setup();
        const s = hub.scope('A');
        const stray = new FakeNode();
        const warn = console.warn;
        console.warn = () => undefined;
        try { s.recycle(stray as any); } finally { console.warn = warn; }
        assert.isFalse(stray.isValid);
    });

    suite.test('dispose 銷毀使用中與閒置節點，全部歸零', async () => {
        const { hub, flush } = setup();
        const s = hub.scope('A');
        const busy = s.spawn(prefab)!;
        const idle = s.spawn(prefab)!;
        s.recycle(idle);
        const c = s.child('popup');
        const inChild = c.spawn(prefab)!;
        const all = [s.load('x', 'sprite'), c.load('y', 'json')];
        await flush();
        await Promise.all(all);
        s.dispose();
        assert.isTrue(c.disposed);
        assert.isFalse(busy.isValid || idle.isValid || inChild.isValid);
        const st = hub.stats();
        assert.equals(0, st.scopes + st.assets + st.borrows + st.loading + st.liveNodes + st.idleNodes);
        assert.equals(0, hub.borrows({ scope: 'A' }).length);
    });

    suite.test('defer 只執行一次；關閉後登記立刻執行', () => {
        const { hub } = setup();
        const s = hub.scope('A');
        let early = 0;
        let late = 0;
        let after = 0;
        const run = s.defer(() => { early++; });
        s.defer(() => { late++; });
        run();
        run();
        s.dispose();
        s.defer(() => { after++; });
        assert.equals(1, early);
        assert.equals(1, late);
        assert.equals(1, after);
    });

    suite.test('defer 丟錯不影響其他清理', async () => {
        const { hub, disposed, flush } = setup();
        const s = hub.scope('A');
        const p = s.load('x', 'sprite');
        await flush();
        await p;
        s.defer(() => { throw new Error('boom'); });
        const warn = console.warn;
        console.warn = () => undefined;
        try { s.dispose(); } finally { console.warn = warn; }
        assert.equals(1, disposed.length);
    });

    suite.test('hold 接管別處的資產', () => {
        const { hub } = setup();
        let refs = 0;
        const asset = { addRef: () => { refs++; }, decRef: () => { refs--; } };
        const s = hub.scope('A');
        const lease = s.hold(asset, 'map-bg')!;
        s.hold(asset);
        assert.equals(2, refs);
        lease.release();
        lease.release();
        assert.equals(1, refs);
        s.dispose();
        assert.equals(0, refs);
        assert.isTrue(s.hold(asset) === null);
        assert.equals(0, refs);
    });

    suite.test('只放當初載入的資源：事後換掉的 texture 不可動', async () => {
        const f = fakeBackend();
        const touched: string[] = [];
        const released: unknown[] = [];
        const original = { texture: spyAsset('old', touched) };
        const hub = factory({
            ...f.backend,
            load: async () => ({ asset: original, dispose: () => { released.push(original); } }),
        });
        const s = hub.scope('A');
        const lease = await s.load<typeof original>('x', 'sprite');
        lease!.asset.texture = spyAsset('new', touched);
        s.dispose();
        assert.equals(1, released.length);
        assert.equals('', touched.join('|'));
    });

    suite.test('借用清單：依範圍與子範圍查，含載入中筆數', async () => {
        const { hub, flush } = setup();
        const a = hub.scope('A');
        const b = hub.scope('B');
        const c = a.child('popup');
        const all = [a.load('x', 'sprite'), a.load('x', 'sprite'), c.load('y', 'json'), b.load('z', 'audio')];
        const loading = hub.borrows({ scope: 'A' });
        assert.equals(2, loading.length);
        assert.equals(2, loading.find((r) => r.path === 'x')!.loading);
        await flush();
        await Promise.all(all);
        assert.equals(2, hub.borrows({ scope: 'A' }).find((r) => r.path === 'x')!.count);
        assert.equals(1, hub.borrows({ scope: c.id }).length);
        assert.equals(1, hub.borrows({ path: 'z' }).length);
        assert.equals(3, hub.borrows().length);
    });

    suite.test('pin 只借一次、不隨範圍釋放；unpin 才放', async () => {
        const { hub, loads, disposed, flush } = setup();
        const p1 = hub.pin('font', 'font');
        const p2 = hub.pin('font', 'font');
        await flush();
        assert.isTrue(await p1);
        assert.isTrue(await p2);
        const s = hub.scope('A');
        await s.load('font', 'font');
        s.dispose();
        assert.equals(1, loads.length);
        assert.equals(0, disposed.length);
        assert.equals('pinned', hub.borrows()[0].scope);
        hub.unpin('font', 'font');
        hub.unpin('font', 'font');
        assert.equals(1, disposed.length);
    });

    suite.test('pin 失敗回 false 可重試；載入中 unpin 不留借用', async () => {
        const { hub, disposed, flush } = setup();
        const bad = hub.pin('x', 'sprite');
        await flush(false);
        assert.isFalse(await bad);
        const p = hub.pin('x', 'sprite');
        hub.unpin('x', 'sprite');
        await flush();
        assert.isFalse(await p);
        assert.equals(1, disposed.length);
        assert.equals(0, hub.stats().borrows);
    });

    return suite;
}

export function createResourceScopeContractSuite(): TestSuite {
    return buildResourceHubContract('過渡版', createTransitionalHub);
}

export function createResourceLegacyBackendSuite(): TestSuite {
    const suite = new TestSuite('資源過渡版底層（轉呼叫 ResourceManager）');
    const fakeRm = () => {
        const calls: string[] = [];
        const rm: LegacyResourceApi = {
            loadSpriteFrame: async (p, o) => { calls.push(`sprite:${p}:${!!o?.preferTextureFallback}`); return { p }; },
            releaseSpriteFrame: (p) => { calls.push(`release:${p}`); },
            loadJson: async (p) => { calls.push(`json:${p}`); return { p }; },
            loadPrefab: async (p) => { calls.push(`prefab:${p}`); return { p }; },
            loadBundlePrefab: async (b, p) => { calls.push(`bundlePrefab:${b}:${p}`); return { p }; },
            loadFont: async (p) => { calls.push(`font:${p}`); return { p }; },
        };
        return { calls, hub: createTransitionalHub(createLegacyBackend(rm)) };
    };

    suite.test('sprite 走 loadSpriteFrame，歸零只放一次', async () => {
        const { calls, hub } = fakeRm();
        const s = hub.scope('A');
        await Promise.all([s.load('ui/a.png', 'sprite', { preferTexture: true }), s.load('ui/a', 'sprite')]);
        s.dispose();
        assert.equals('sprite:ui/a:true|release:ui/a', calls.join('|'));
    });

    suite.test('json、prefab、font 走既有 load*，歸零不清共用快取', async () => {
        const { calls, hub } = fakeRm();
        const s = hub.scope('A');
        await s.load('d/a', 'json');
        await s.load('p/a', 'prefab');
        await s.load('f/a', 'font');
        await s.load('p/b', 'prefab', { bundle: 'vfx_core' });
        s.dispose();
        assert.equals('json:d/a|prefab:p/a|font:f/a|bundlePrefab:vfx_core:p/b', calls.join('|'));
    });

    suite.test('接上真的 ResourceManager：與舊呼叫端共用持有人計數', async () => {
        const rm = new ResourceManager();
        let decRefs = 0;
        const frame = { addRef: () => undefined, decRef: () => { decRefs++; } };
        const internal = rm as unknown as { singleSpriteFrameCache: Map<string, unknown>; retainSingleSpriteFrame(k: string): void };
        internal.singleSpriteFrameCache.set('ui/a/spriteFrame', frame);
        internal.retainSingleSpriteFrame('ui/a/spriteFrame');   // 舊呼叫端持有
        const s = rm.scope('A');
        const lease = await s.load('ui/a', 'sprite');
        assert.isTrue(lease!.asset === frame);
        assert.equals(1, rm.borrows({ scope: 'A' }).length);
        s.dispose();
        assert.equals(0, decRefs);
        assert.equals(0, rm.scopeStats().borrows);
        rm.releaseAsset('ui/a');
        assert.equals(1, decRefs);
    });

    suite.test('舊快取路徑：frame.texture 換掉後 dispose 只放原 frame', async () => {
        const rm = new ResourceManager();
        const touched: string[] = [];
        const frame = { ...spyAsset('frame', touched), texture: spyAsset('old', touched) };
        const internal = rm as unknown as { singleSpriteFrameCache: Map<string, unknown> };
        internal.singleSpriteFrameCache.set('ui/a/spriteFrame', frame);
        const s = rm.scope('A');
        const lease = await s.load<typeof frame>('ui/a', 'sprite');
        lease!.asset.texture = spyAsset('new', touched);
        s.dispose();
        assert.equals('frame:decRef', touched.join('|'));
    });

    suite.test('舊快取路徑：同路徑已換成別張 frame 時不動新的', async () => {
        const rm = new ResourceManager();
        const touched: string[] = [];
        const internal = rm as unknown as { singleSpriteFrameCache: Map<string, unknown> };
        internal.singleSpriteFrameCache.set('ui/a/spriteFrame', spyAsset('first', touched));
        const s = rm.scope('A');
        await s.load('ui/a', 'sprite');
        internal.singleSpriteFrameCache.set('ui/a/spriteFrame', spyAsset('second', touched));
        s.dispose();
        assert.equals('', touched.join('|'));
    });

    suite.test('自行載入的種類：欄位被換掉也只 decRef 原資產', async () => {
        const touched: string[] = [];
        const material = { ...spyAsset('material', touched), texture: spyAsset('old', touched) };
        const stub = resources as unknown as { load: unknown };
        const realLoad = stub.load;
        stub.load = (_p: string, _t: unknown, cb: (e: null, a: unknown) => void) => cb(null, material);
        try {
            const { hub } = fakeRm();
            const s = hub.scope('A');
            const lease = await s.load<typeof material>('m/a', 'material');
            lease!.asset.texture = spyAsset('new', touched);
            s.dispose();
        } finally {
            stub.load = realLoad;
        }
        assert.equals('material:decRef', touched.join('|'));
    });

    suite.test('整目錄每筆 { name, asset }，asset 型別同單檔；歸零每個檔 decRef 一次', async () => {
        const touched: string[] = [];
        const files = ['a', 'b'].map((name) => ({ ...spyAsset(name, touched), name, json: { id: name } }));
        const stub = resources as unknown as { loadDir: unknown; load: unknown };
        const real = { loadDir: stub.loadDir, load: stub.load };
        stub.loadDir = (_p: string, _t: unknown, cb: (e: null, a: unknown) => void) => cb(null, files);
        stub.load = (_p: string, _t: unknown, cb: (e: null, a: unknown) => void) => cb(null, files[0]);
        try {
            const { hub } = fakeRm();
            const s = hub.scope('A');
            const json = (await s.loadDir<{ id: string }>('i18n/parts', 'json'))!.asset;
            assert.equals('a:a,b:b', json.map((f) => `${f.name}:${f.asset.id}`).join(','));
            const mats = (await s.loadDir('m', 'material'))!.asset;
            const one = (await s.load('m/a', 'material'))!.asset;
            assert.isTrue(mats[0].asset === one && mats[0].name === 'a');
            s.dispose();
        } finally {
            stub.loadDir = real.loadDir;
            stub.load = real.load;
        }
        assert.equals(5, touched.length);
        assert.isTrue(touched.every((t) => t.endsWith(':decRef')));
    });

    suite.test('實作開關：沒登記的名字不生效，登記後可切換並切回', () => {
        const fake = fakeBackend().backend;
        assert.isFalse(useResourceHub('nope'));
        let built = 0;
        registerResourceHub('contract-test', (b) => { built++; return createTransitionalHub(b); });
        assert.isTrue(useResourceHub('contract-test'));
        createResourceHub(fake);
        assert.isTrue(useResourceHub('transitional'));
        createResourceHub(fake);
        assert.equals(1, built);
    });

    return suite;
}
