/**
 * PerfHud 預設開關測試（r55）：正式版預設關，網址 ?perf=1 仍可開，?perf=0 維持關；開發版維持原預設（開）。
 *
 * 判斷式走 PerfHudFormat 的純函式（不 import cc），由 ServiceLoader.initialize 首次初始化時呼叫。
 */
import { assert, TestSuite } from './TestRunner';
import { perfHudEnabledForBuild } from '../assets/scripts/core/dev/PerfHudFormat';

export function createPerfHudDefaultOffSuite(): TestSuite {
    const suite = new TestSuite('PerfHud 預設關（正式版）');

    suite.test('(a) 正式版無參數 → 關', () => {
        assert.isFalse(perfHudEnabledForBuild('', true));
        assert.isFalse(perfHudEnabledForBuild(null, true));
    });

    suite.test('(b) 正式版 ?perf=1 → 開', () => {
        assert.isTrue(perfHudEnabledForBuild('?perf=1', true));
        assert.isTrue(perfHudEnabledForBuild('?x=1&perf=1', true));
    });

    suite.test('(c) 正式版 ?perf=0 → 關', () => {
        assert.isFalse(perfHudEnabledForBuild('?perf=0', true));
    });

    suite.test('(d) 開發版無參數 → 維持原預設（開，PERF_HUD_DEFAULT_ON = true）', () => {
        assert.isTrue(perfHudEnabledForBuild('', false));
        // null = 非網頁環境，既有規則一律關（見 PerfHudFormat.perfHudEnabled）
        assert.isFalse(perfHudEnabledForBuild(null, false));
        assert.isFalse(perfHudEnabledForBuild('?perf=0', false));
    });

    return suite;
}
