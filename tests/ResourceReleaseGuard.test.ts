/**
 * ResourceReleaseGuard.test.ts — 借還 texture 不放掉別人先載的貼圖；開關打太晚要印警告（假引擎，不等於真 Cocos）
 */
import { assert, TestSuite } from './TestRunner';
import { createLegacyBackend, type LegacyResourceApi } from '../assets/scripts/core/systems/ResourceLegacyBackend';
import { createResourceHub, registerResourceHub, createTransitionalHub, useResourceHub } from '../assets/scripts/core/systems/ResourceHubCore';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

/** 引用歸零且 decRef() 沒帶 false 就移出快取 */
async function withBundle(run: (cache: Map<string, any>) => Promise<void>): Promise<void> {
    const cc = require('cc');
    const real = cc.resources;
    const cache = new Map<string, any>();
    const make = (path: string): any => {
        const asset = {
            refCount: 0,
            addRef: () => { asset.refCount++; },
            decRef: (autoRelease = true) => { asset.refCount--; if (autoRelease && asset.refCount <= 0) cache.delete(path); },
        };
        cache.set(path, asset);
        return asset;
    };
    cc.resources = {
        get: (path: string) => cache.get(path) ?? null,
        load: (path: string, _type: unknown, cb: (e: unknown, a: unknown) => void) => cb(null, cache.get(path) ?? make(path)),
    };
    try {
        await run(cache);
    } finally {
        cc.resources = real;
    }
}

const borrow = async (): Promise<() => void> => {
    const loaded = await createLegacyBackend({} as LegacyResourceApi).load({ path: 'tex/t', kind: 'texture', dir: false });
    return loaded.dispose;
};

export function createResourceReleaseGuardSuite(): TestSuite {
    const suite = new TestSuite('資源釋放：不放掉別人的貼圖、開關打太晚要警告');

    suite.test('別人先直接載（沒 addRef）的貼圖，借完歸還仍在', async () => {
        await withBundle(async (cache) => {
            cache.set('tex/t/texture', { refCount: 0, addRef() { this.refCount++; }, decRef(auto = true) { this.refCount--; if (auto && this.refCount <= 0) cache.delete('tex/t/texture'); } });
            (await borrow())();
            assert.isTrue(cache.has('tex/t/texture'));
        });
    });

    suite.test('借的時候才載進來的貼圖，歸還照樣釋放', async () => {
        await withBundle(async (cache) => {
            (await borrow())();
            assert.equals(0, cache.size);
        });
    });

    suite.test('自己借過兩次（先後不拘）不算別人的：全部歸還後照樣釋放', async () => {
        for (const order of [[0, 1], [1, 0]]) {
            await withBundle(async (cache) => {
                const leases = [await borrow(), await borrow()];
                for (const i of order) leases[i]();
                assert.equals(0, cache.size);
            });
        }
    });

    suite.test('別人先直接載，我方借兩次：兩個都還了仍在', async () => {
        await withBundle(async (cache) => {
            cache.set('tex/t/texture', { refCount: 0, addRef() { this.refCount++; }, decRef(auto = true) { this.refCount--; if (auto && this.refCount <= 0) cache.delete('tex/t/texture'); } });
            const leases = [await borrow(), await borrow()];
            leases.forEach((dispose) => dispose());
            assert.isTrue(cache.has('tex/t/texture'));
        });
    });

    suite.test('已經有人用過 scope 才打開別的實作：印警告', () => {
        const warn = console.warn;
        const lines: string[] = [];
        console.warn = (...args: unknown[]) => { lines.push(args.join(' ')); };
        try {
            registerResourceHub('late-test', createTransitionalHub);
            useResourceHub('transitional');
            createResourceHub({ load: async () => ({ asset: null, dispose: () => undefined }), has: () => true, instantiate: () => null as never });
            useResourceHub('late-test');
        } finally {
            useResourceHub('transitional');
            console.warn = warn;
        }
        assert.equals(1, lines.filter((l) => l.includes('late-test') && l.includes('不會生效')).length);
    });

    return suite;
}
