/**
 * AcademyStageHostWarmSounds.test.ts
 *
 * 學府舞台音效預載：同一批 clip 在載入途中重複 render 不應重複請求 audio bundle（PROG-2 效能稽核 M2）
 */
import { assetManager, Node } from 'cc';
import { TestSuite, assert } from './TestRunner';

export function createAcademyStageHostWarmSoundsSuite(): TestSuite {
    const suite = new TestSuite('AcademyStageHost warmSounds');

    suite.test('bundle 載入尚未回來時重複 render 只請求一次', () => {
        const am = assetManager as unknown as { loadBundle?: (n: string, cb: (e: unknown, b: unknown) => void) => void };
        const original = am.loadBundle;
        const callbacks: Array<(e: unknown, b: unknown) => void> = [];
        am.loadBundle = (_n, cb) => { callbacks.push(cb); };
        try {
            // 用 require 避免 tsc 測試專案連帶型別檢查 Stage 面板（cc mock 型別不全）
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const { createAcademyStagePort } = require('../assets/scripts/ui/core/AcademyStageHost');
            const port = createAcademyStagePort({
                lookup: () => ((k: string) => k),
                loadSpriteFrame: async () => null,
                child: () => undefined,
                audio: { hasClip: () => false, registerClip() {}, playSfx() {} },
            } as never);
            const host = { node: new Node('h'), binder: { getNode: () => null } };
            const input = { snapshot: { childId: 'c1' }, cards: [], selected: null, mode: 'idle' } as never;
            for (let i = 0; i < 3; i++) {
                try { port.render(host as never, input); } catch { /* 舞台模型欄位不全時忽略，重點是 warmSounds 先跑 */ }
            }
            assert.equals(1, callbacks.length, '載入途中重複 render 只應請求一次 bundle');
            callbacks[0](new Error('fail'), null);
            try { port.render(host as never, input); } catch { /* 同上 */ }
            assert.equals(2, callbacks.length, '失敗回來後允許再試一次');
        } finally {
            am.loadBundle = original;
        }
    });

    return suite;
}
