/** 只在點到時才建的大廳畫面；版面大圖延到畫面顯示才套。假引擎。 */
import { TestSuite, assert } from './TestRunner';
import { LobbyMountScheduler, normalizeLobbyMountConfig } from '../assets/scripts/ui/core/LobbyMountScheduler';
import { UIPreviewBuilder } from '../assets/scripts/ui/core/UIPreviewBuilder';

export function createLazyPageArt2Suite(): TestSuite {
    const suite = new TestSuite('點開才掛、顯示才套圖');
    const env = { now: () => 0, nextFrame: async () => {}, wait: async () => {}, lastFrameMs: () => 0, lastInputAt: () => -1e9 };

    suite.test('demandOnly：背景不建、不擋「全部建完」；點到才建、連點只建一次', async () => {
        let normal = 0, lazy = 0;
        const s = new LobbyMountScheduler([
            { id: 'a', run: async () => { normal++; } },
            { id: 'b', uiId: 'B', demandOnly: true, run: async () => { lazy++; } },
        ], normalizeLobbyMountConfig(null), env);
        await s.runAll();
        await s.whenSettled();
        assert.equals(`${normal},${lazy},${s.total},${s.completed}`, '1,0,1,1');
        assert.equals(s.idForUi('B'), 'b');
        await Promise.all([s.demand('b'), s.demand('b')]);
        assert.equals(lazy, 1);
        assert.isTrue(s.isMounted('b'));
    });

    suite.test('隱藏畫面的大圖先記下，顯示時套一次；節點沒了就不套', () => {
        const listeners = new Set<() => void>();
        const host: any = { activeInHierarchy: false, on: (_e: string, f: () => void) => listeners.add(f), off: (_e: string, f: () => void) => listeners.delete(f) };
        const builder = Object.create(UIPreviewBuilder.prototype) as any;
        builder._artHost = host;
        builder._deferredArt = [];
        builder._artShownListener = null;
        let applied = 0;
        assert.isTrue(builder._deferArtUntilShown({ isValid: true }, async () => { applied++; }));
        assert.isTrue(builder._deferArtUntilShown({ isValid: false }, async () => { applied++; }));
        assert.equals(listeners.size, 1);
        host.activeInHierarchy = true;
        for (const f of Array.from(listeners)) f();
        assert.equals(applied, 1);
        assert.equals(listeners.size, 0);
        assert.isFalse(builder._deferArtUntilShown({ isValid: true }, async () => {}), '看得到的畫面照常直接套');
    });

    return suite;
}
