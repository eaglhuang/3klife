// 直拿按「先不打」後，離場中的舊 start() 不得繼續載入，也不得叫出「重試／重新整理」面板
import { TestSuite, assert } from './TestRunner';

/* eslint-disable @typescript-eslint/no-explicit-any */
export function createBattleLeaveBeforeStartSuite(): TestSuite {
    const suite = new TestSuite('戰場先不打');
    suite.test('按「先不打」後 start() 就停，不再往下載入', async () => {
        const { BattleScene } = require('../assets/scripts/battle/views/BattleScene');
        const sv = require('../assets/scripts/core/managers/ServiceLoader').services();
        const calls: string[] = [];
        const fakes: Record<string, unknown> = {
            initialize: () => undefined,
            i18n: { ensureLoaded: async () => undefined, t: (k: string) => k },
            scene: { switchScene: (name: string) => { calls.push(`switch:${name}`); } },
        };
        const saved = Object.keys(fakes).map((k) => [k, Object.getOwnPropertyDescriptor(sv, k)] as const);
        for (const k of Object.keys(fakes)) Object.defineProperty(sv, k, { get: () => fakes[k], configurable: true });
        const g = globalThis as { __coverDeadline?: unknown };
        const before = g.__coverDeadline;
        g.__coverDeadline = { arm() {}, done() {}, fail: () => calls.push('fail'), hold: () => calls.push('hold'), resume: () => calls.push('resume'), retry() {} };
        try {
            const gate = {
                blocking: true,
                dismissed: false,
                waitForLandscape: async (onBack: () => void) => { gate.dismissed = true; onBack(); },
                release() {},
            };
            const scene: any = Object.create(BattleScene.prototype);
            Object.assign(scene, {
                _rotateGate: gate, _startupGate: null, _startupOpacity: { opacity: 0 }, node: { isValid: true },
                gridDebugLabel: null, showGridDebug: false,
                _isBattleCaptureMode: () => false, _resolveBattleParams: () => ({ encounterId: 'x', entrySource: 'lobby' }), getCanvasNode: () => null,
                _exposeQaBattleReadout: () => { calls.push('loading'); throw new Error('不該載入'); },
            });
            // isValid 在引擎裡是元件自帶的唯讀屬性；離場還沒換場時仍是 true
            Object.defineProperty(scene, 'isValid', { value: true });
            await scene.start();
            assert.equals('hold,switch:LobbyScene,resume', calls.join(','));
            assert.equals(0, scene._startupOpacity.opacity, '戰場畫面不可露出來');
        } finally {
            for (const [k, d] of saved) { if (d) Object.defineProperty(sv, k, d); else delete sv[k]; }
            g.__coverDeadline = before;
        }
    });
    return suite;
}
