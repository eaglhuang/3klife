// @spec-source → 兵種圖鑑：離開後歸還貼圖
import { assert, TestSuite } from './TestRunner';

export function createCodexArtReleaseSuite(): TestSuite {
    const suite = new TestSuite('圖鑑卡圖歸還');

    const withResource = async (resource: unknown, run: () => Promise<void> | void) => {
        const svc = require('../assets/scripts/core/managers/ServiceLoader').services();
        const keep = Object.getOwnPropertyDescriptor(svc, 'resource');
        Object.defineProperty(svc, 'resource', { configurable: true, value: resource });
        try { await run(); } finally { if (keep) Object.defineProperty(svc, 'resource', keep); else delete (svc as any).resource; }
    };

    suite.test('圖鑑關掉：自建卡圖銷毀、畫面清掉、借用歸還', async () => {
        const { EliteTroopCodexComposite } = require('../assets/scripts/ui/components/EliteTroopCodexComposite');
        const tags: string[] = [];
        await withResource({ releaseByTag: (t: string) => tags.push(t) }, () => {
            let destroyed = 0;
            const own = { texture: { destroy: () => { destroyed++; } }, destroy: () => { destroyed++; } };
            const sprite = { spriteFrame: own as unknown };
            const panel = Object.create(EliteTroopCodexComposite.prototype) as any;
            Object.defineProperty(panel, 'node', { value: { isValid: true, getComponentsInChildren: () => [sprite] } });
            Object.assign(panel, { _ownArt: new Set([own]), _spriteFrameCache: new Map([['a', own]]), _codexArtFrames: new Map(), _artRound: 0 });
            panel._releaseArt();
            panel._releaseArt();
            assert.equals(2, destroyed);
            assert.equals(null, sprite.spriteFrame);
            assert.equals(1, tags.length);
            assert.equals(0, panel._spriteFrameCache.size);
        });
    });

    return suite;
}
