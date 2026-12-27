/**
 * ResourceHubWiring.test.ts — 正式版的啟用開關（預設關）、清閒置時機、QA 輸出，走天下大地圖的取圖路徑。
 * 引擎是假的，不等於真 Cocos 的事件與釋放時序。
 */
import { assetManager } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { ResourceManager } from '../assets/scripts/core/systems/ResourceManager';
import { useResourceHub } from '../assets/scripts/core/systems/ResourceHubCore';
import {
    finalResourceHub, resetResourceHubWiringForTest, ResourceHubEnv, resourceSwitch, wantsFinalResourceHub, wireResourceHub,
} from '../assets/scripts/core/systems/ResourceFinalBackend';
import { ResourcesMapTextureProvider } from '../assets/scripts/ui/world/MapTextureProvider';

const KEY = 'data/hall-map/han13-terrain';

export function createResourceHubWiringSuite(): TestSuite {
    const suite = new TestSuite('資源正式版：啟用開關與清閒置接線');

    const withWiring = async (
        search: string,
        run: (ctx: { rm: ResourceManager; map: ResourcesMapTextureProvider; refs: string[]; scene(): void; lowMemory(): void; qa: ReturnType<typeof wireResourceHub>; ticks: Array<() => void> }) => Promise<void>,
    ) => {
        const refs: string[] = [];
        const image = { width: 10, height: 10, addRef: () => { refs.push('addRef'); }, decRef: () => { refs.push('decRef'); } };
        const am = assetManager as unknown as { getBundle?: unknown };
        const realGetBundle = am.getBundle;
        const load = (_p: string, _t: unknown, cb: (e: null, a: unknown) => void) => cb(null, image);
        am.getBundle = () => ({ load });
        const cc = require('cc');
        const { resources } = cc;
        const realLoad = resources.load;
        // CLI 的 cc 替身沒有 isValid（正式版靠它判斷閒置資產還能不能用）
        const realIsValid = cc.isValid;
        cc.isValid = (x: unknown) => x !== null && x !== undefined;
        resources.load = load;
        let scene: () => void = () => undefined;
        let lowMemory: () => void = () => undefined;
        const ticks: Array<() => void> = [];
        const env: ResourceHubEnv = {
            search,
            onSceneLaunch: (fn) => { scene = fn; },
            onLowMemory: (fn) => { lowMemory = fn; },
            every: (_ms, fn) => { ticks.push(fn); },
        };
        try {
            resetResourceHubWiringForTest();
            const rm = new ResourceManager();
            const qa = wireResourceHub(rm, env);
            const map = new ResourcesMapTextureProvider(() => rm.scope('MapTextureProvider'));
            await run({ rm, map, refs, scene: () => scene(), lowMemory: () => lowMemory(), qa, ticks });
        } finally {
            finalResourceHub()?.trimIdle();
            useResourceHub('transitional');
            resetResourceHubWiringForTest();
            delete (globalThis as any).__resourceQA;
            resources.load = realLoad;
            cc.isValid = realIsValid;
            am.getBundle = realGetBundle;
        }
    };

    suite.test('開關預設關；resourceLegacy 一律蓋過網址參數與設定旗標', () => {
        assert.isTrue(resourceSwitch.v2 === false);
        assert.isTrue(!wantsFinalResourceHub(''));
        assert.isTrue(!wantsFinalResourceHub('?resourceV2=0'));
        assert.isTrue(wantsFinalResourceHub('?resourceV2=1'));
        assert.isTrue(!wantsFinalResourceHub('?resourceV2=1&resourceLegacy=1'));
        resourceSwitch.v2 = true;
        try {
            assert.isTrue(wantsFinalResourceHub(''));
            assert.isTrue(!wantsFinalResourceHub('?resourceLegacy=1'));
        } finally {
            resourceSwitch.v2 = false;
        }
    });

    for (const search of ['', '?resourceV2=1&resourceLegacy=1']) {
        suite.test(`沒啟用（'${search}'）：大地圖歸還立刻放，不印 QA`, async () => withWiring(search, async ({ map, refs, qa, ticks }) => {
            const before = finalResourceHub();
            assert.isTrue(!!(await map.acquire(KEY)));
            map.release(KEY);
            assert.equals('addRef,decRef', refs.join());
            assert.isTrue(finalResourceHub() === before);
            assert.isTrue(qa === null);
            assert.equals(0, ticks.length);
        }));
    }

    suite.test('啟用：歸還後留著，切場景不放未到期的，記憶體警告才清', async () => withWiring('?resourceV2=1', async ({ map, refs, scene, lowMemory }) => {
        await map.acquire(KEY);
        map.release(KEY);
        assert.equals(1, finalResourceHub()!.cacheStats().idleEntries);
        finalResourceHub()!.setBudget({ idleMs: 1e9 });
        scene();
        assert.equals('addRef', refs.join());
        lowMemory();
        assert.equals('addRef,decRef', refs.join());
    }));

    suite.test('啟用：切場景 sweep 放掉到期的', async () => withWiring('?resourceV2=1', async ({ map, refs, scene }) => {
        // 快取在建立時記住 Date.now，所以要在第一次借圖之前換掉時鐘
        const realNow = Date.now;
        let clock = realNow();
        Date.now = () => clock;
        try {
            await map.acquire(KEY);
            map.release(KEY);
            scene();
            assert.equals('addRef', refs.join());
            clock += 24 * 3600_000;
            scene();
        } finally {
            Date.now = realNow;
        }
        assert.equals('addRef,decRef', refs.join());
    }));

    suite.test('resourceStats=1：印 cacheStats 與 leakReport，數字沒變不重印', async () => {
        const lines: string[] = [];
        const realLog = console.log;
        console.log = (line: string) => { lines.push(line); };
        try {
            await withWiring('?resourceV2=1&resourceStats=1', async ({ map, qa, ticks }) => {
                assert.isTrue((globalThis as any).__resourceQA === qa);
                await map.acquire(KEY);
                map.release(KEY);
                qa!.baseline();
                await map.acquire(KEY);
                map.release(KEY);
                lines.length = 0;
                ticks[0]();
                assert.isTrue(lines.some((l) => l.includes('cacheStats=')));
                assert.isTrue(lines.some((l) => l.includes('疑似外洩 0')));
                lines.length = 0;
                ticks[0]();
                assert.equals(0, lines.length);
            });
        } finally {
            console.log = realLog;
        }
    });

    return suite;
}
