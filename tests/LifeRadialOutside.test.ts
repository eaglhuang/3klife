/**
 * LifeRadialOutside — 互動選單底板：呼叫端處理掉點擊就不關選單
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { LifeRadialMenuHost } from '../assets/scripts/ui/life/cocos/LifeRadialMenuHost';

export function createLifeRadialOutsideSuite(): TestSuite {
    const suite = new TestSuite('LifeRadialOutside (選單外點擊)');

    suite.test('onOutside 回 true 不關、回 false 或沒給就關；送禮窗開著一律照舊關', () => {
        const tapped: string[] = [];
        const run = (handled: boolean | null, gift: boolean): boolean => {
            let closed = false;
            const self = { gift: gift ? {} : null, o: handled === null ? {} : { onOutside: () => { tapped.push('o'); return handled; } }, close: () => { closed = true; } };
            const fn = (LifeRadialMenuHost.prototype as unknown as Record<string, (...a: unknown[]) => void>).onScrimEnd;
            fn.call(self, {});
            return closed;
        };
        assert.isFalse(run(true, false));
        assert.isTrue(run(false, false));
        assert.isTrue(run(null, false));
        tapped.length = 0;
        assert.isTrue(run(true, true));
        assert.equals(0, tapped.length);
    });

    return suite;
}
