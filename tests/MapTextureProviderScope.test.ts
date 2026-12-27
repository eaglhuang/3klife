/**
 * MapTextureProviderScope.test.ts — 大地圖取圖改走資源範圍後，借還仍成對。
 */
import { resources } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { ResourceManager } from '../assets/scripts/core/systems/ResourceManager';
import { ResourcesMapTextureProvider } from '../assets/scripts/ui/world/MapTextureProvider';

export function createMapTextureProviderScopeSuite(): TestSuite {
    const suite = new TestSuite('大地圖取圖走資源範圍');

    const withImage = async (run: (p: ResourcesMapTextureProvider, rm: ResourceManager, log: string[]) => Promise<void>) => {
        const log: string[] = [];
        const image = { addRef: () => { log.push('addRef'); }, decRef: () => { log.push('decRef'); } };
        const stub = resources as unknown as { load: unknown };
        const real = stub.load;
        stub.load = (_p: string, _t: unknown, cb: (e: null, a: unknown) => void) => cb(null, image);
        try {
            const rm = new ResourceManager();
            await run(new ResourcesMapTextureProvider(() => rm.scope('MapTextureProvider')), rm, log);
        } finally {
            stub.load = real;
        }
    };

    suite.test('兩次取用只載一次，全部歸還才放', async () => withImage(async (p, rm, log) => {
        const [a, b] = await Promise.all([p.acquire('data/hall-map/han13-terrain'), p.acquire('data/hall-map/han13-terrain')]);
        assert.isTrue(!!a && a === b);
        assert.equals(1, rm.borrows().length);
        p.release('data/hall-map/han13-terrain');
        assert.equals('addRef', log.join());
        p.release('data/hall-map/han13-terrain');
        assert.equals('addRef,decRef', log.join());
        assert.equals(0, rm.scopeStats().borrows);
    }));

    suite.test('載到一半就歸還：回 null、不留借用', async () => withImage(async (p, rm, log) => {
        const pending = p.acquire('data/hall-map/han13-terrain');
        p.release('data/hall-map/han13-terrain');
        assert.isTrue((await pending) === null);
        assert.equals('addRef,decRef', log.join());
        assert.equals(0, rm.scopeStats().borrows);
    }));

    return suite;
}
