/**
 * BattleRetreatConfirmGate.test.ts — 戰鬥撤退的二次確認：停手滿 800ms 才算
 */
import { assert, TestSuite } from './TestRunner';
import { retreatClick } from '../assets/scripts/core/systems/BattleSettingsView';

/** 照 BattleSettingsComposite 的用法：只保存 armedAt；開窗與關窗都設回 null */
function rig() {
    const state = { now: 1000, armedAt: null as number | null, retreats: 0 };
    const press = (afterMs: number) => {
        state.now += afterMs;
        const next = retreatClick(state.armedAt, state.now);
        state.armedAt = next.armedAt;
        if (next.confirmed) state.retreats += 1;
    };
    return { state, press, close: () => { state.armedAt = null; } };
}

export function createBattleRetreatConfirmGateSuite(): TestSuite {
    const suite = new TestSuite('撤退確認防穿過');

    suite.test('連點 10 下（每 150ms）不撤退；停手 900ms 再按才 1 次', () => {
        const r = rig();
        for (let i = 0; i < 10; i++) r.press(150);
        assert.equals(0, r.state.retreats);
        r.press(900);
        assert.equals(1, r.state.retreats);
    });

    suite.test('關窗後清掉待確認', () => {
        const r = rig();
        r.press(0);
        r.close();
        r.press(900);
        assert.equals(0, r.state.retreats);
    });

    suite.test('時鐘倒退不算確認', () => {
        const r = rig();
        r.press(0);
        r.press(-500);
        assert.equals(0, r.state.retreats);
    });

    return suite;
}
