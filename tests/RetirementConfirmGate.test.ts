/**
 * RetirementConfirmGate.test.ts — 武將退役的二次確認：停手滿 800ms 才算
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { RetirementFlowController } from '../assets/scripts/ui/core/RetirementFlowController';

function rig() {
    const clock = { now: 1000 };
    const retired: string[] = [];
    const roster = [{ id: 'a', name: '甲', age: 70 }, { id: 'b', name: '乙', age: 70 }] as unknown as GeneralConfig[];
    const flow = new RetirementFlowController({
        now: () => clock.now,
        roster: () => roster,
        retireGeneral: async (id) => { retired.push(id); },
    });
    const press = (afterMs: number) => { clock.now += afterMs; return flow.retire(); };
    return { flow, press, retired };
}

export function createRetirementConfirmGateSuite(): TestSuite {
    const suite = new TestSuite('退役確認防穿過');

    suite.test('連點 10 下（每 150ms）不退役；停手 900ms 再按才 1 次', async () => {
        const r = rig();
        for (let i = 0; i < 10; i++) assert.equals('confirmation-required', await r.press(150));
        assert.equals(0, r.retired.length);
        assert.equals('retired', await r.press(900));
        assert.equals('a', r.retired.join());
    });

    suite.test('換武將要重新確認', async () => {
        const r = rig();
        await r.press(0);
        r.flow.selectNext();
        assert.equals(false, r.flow.confirming);
        assert.equals('confirmation-required', await r.press(900));
        assert.equals(0, r.retired.length);
    });

    suite.test('取消或關窗後清掉待確認', async () => {
        const r = rig();
        await r.press(0);
        r.flow.cancel();
        assert.equals(false, r.flow.confirming);
        assert.equals('', r.flow.notice);
        assert.equals('confirmation-required', await r.press(900));
        assert.equals(0, r.retired.length);
    });

    return suite;
}
