/**
 * BattleLogComposite.onDestroy — 面板節點已銷毀時不可再呼叫 getComponent（編輯器戰鬥結尾崩潰）
 */
import { assert, TestSuite } from './TestRunner';

type DestroyHost = {
    _logPanelNode: unknown;
    _isMounted: boolean;
    unmount(): void;
    onDestroy(): void;
};

export function createBattleLogCompositeDestroySuite(): TestSuite {
    const suite = new TestSuite('BattleLogCompositeDestroy（銷毀防護）');

    suite.test('面板節點已銷毀（isValid=false）：onDestroy 不呼叫 getComponent 且不崩潰', () => {
        // require 而非 import：與 AcademyTrainFxLayer 測試相同，避免把 UI 元件拉進測試用 tsc
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { BattleLogComposite } = require('../assets/scripts/ui/components/BattleLogComposite') as { BattleLogComposite: new () => unknown };
        const host = Object.create(BattleLogComposite.prototype) as DestroyHost;
        let getComponentCalls = 0;
        const deadPanel = {
            isValid: false,
            getComponent(): never {
                getComponentCalls++;
                throw new TypeError("Cannot read properties of null (reading 'length')");
            },
        };
        let unmounted = 0;
        host._logPanelNode = deadPanel;
        host._isMounted = true;
        host.unmount = (): void => { unmounted++; };

        let threw: unknown = null;
        try { host.onDestroy(); } catch (e) { threw = e; }

        assert.isTrue(threw === null, `onDestroy 不應丟出例外：${String(threw)}`);
        assert.equals(0, getComponentCalls, '已銷毀節點不應再呼叫 getComponent');
        assert.equals(1, unmounted, '仍應執行 unmount 收尾');
        assert.equals(false, host._isMounted, 'onDestroy 後 _isMounted 應為 false');
    });

    suite.test('面板節點仍有效：onDestroy 照常查詢元件後收尾', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { BattleLogComposite } = require('../assets/scripts/ui/components/BattleLogComposite') as { BattleLogComposite: new () => unknown };
        const host = Object.create(BattleLogComposite.prototype) as DestroyHost;
        let getComponentCalls = 0;
        const livePanel = {
            isValid: true,
            getComponent(): null { getComponentCalls++; return null; },
        };
        host._logPanelNode = livePanel;
        host._isMounted = true;
        host.unmount = (): void => { /* 不關心 */ };

        host.onDestroy();

        assert.equals(1, getComponentCalls, '有效節點應查詢一次 UIOpacity');
        assert.equals(false, host._isMounted, 'onDestroy 後 _isMounted 應為 false');
    });

    return suite;
}
