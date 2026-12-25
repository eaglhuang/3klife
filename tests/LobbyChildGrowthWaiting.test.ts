/** 信箱「孩子成長」紀要：事情辦完就不可再有「去看看」 */
import { assert, TestSuite } from './TestRunner';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';

export function createLobbyChildGrowthWaitingSuite(): TestSuite {
    const suite = new TestSuite('LobbyChildGrowthWaiting（成長紀要只在有待辦時亮）');
    suite.test('沒有待辦不亮、有待辦才亮、面板沒掛好不亮', () => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const pending: unknown[] = [];
        const original = ServiceLoader.getInstance;
        ServiceLoader.getInstance = (() => ({ session: { childGrowthHost: { growthEvents: () => ({ pending }) } } })) as never;
        try {
            const open = (popup: unknown): boolean => LobbyScene.prototype._waitingOpen.call({ _childGrowthPopup: popup }, 'waiting-childGrowth-4');
            assert.isFalse(open({}), '辦完了不該再亮');
            pending.push({});
            assert.isTrue(open({}));
            assert.isFalse(open(null));
        } finally {
            ServiceLoader.getInstance = original;
        }
    });
    return suite;
}
