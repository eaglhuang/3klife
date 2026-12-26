/**
 * ConfirmGate.test.ts — 二次確認防穿過（尚未接進遊戲畫面）
 */
import { assert, TestSuite } from './TestRunner';
import { CONFIRM_MIN_GAP_MS, ConfirmGate, ConfirmGateOptions } from '../assets/scripts/core/systems/ConfirmGate';

function rig(options: ConfirmGateOptions = {}) {
    const clock = { now: 1000 };
    const gate = new ConfirmGate({ ...options, now: () => clock.now });
    const at = (ms: number, key = 'a') => { clock.now = ms; return gate.press(key); };
    return { gate, clock, at };
}

export function createConfirmGateSuite(): TestSuite {
    const suite = new TestSuite('ConfirmGate');

    suite.test('第一下只待確認；太快的第二下不算，並重新起算', () => {
        const { at } = rig();
        assert.equals('armed', at(1000));
        assert.equals('ignored', at(1350));
        assert.equals('ignored', at(1350 + CONFIRM_MIN_GAP_MS - 1));
        assert.equals('confirmed', at(1350 + CONFIRM_MIN_GAP_MS * 2 - 1));
    });

    suite.test('連點 10 下（每 150ms）0 次成交；停手 900ms 再按才 1 次', () => {
        const { at } = rig({ expireMs: 5000 });
        const results = Array.from({ length: 10 }, (_, i) => at(1000 + i * 150));
        assert.equals(0, results.filter((r) => r === 'confirmed').length);
        assert.equals('confirmed', at(1000 + 9 * 150 + 900));
    });

    suite.test('成交後清掉：下一下重新確認', () => {
        const { at } = rig();
        at(1000);
        assert.equals('confirmed', at(2000));
        assert.equals('armed', at(2001));
    });

    suite.test('換項目要重新確認（列表遞補）', () => {
        const { at } = rig();
        at(1000, 'listing-1');
        assert.equals('armed', at(3000, 'listing-2'));
        assert.equals('armed', at(6000, 'listing-1'));
    });

    suite.test('逾時、時鐘倒退、cancel 都回到待確認', () => {
        const expiring = rig({ expireMs: 5000 });
        expiring.at(1000);
        assert.equals('armed', expiring.at(6000));
        const back = rig();
        back.at(1000);
        assert.equals('armed', back.at(500));
        const cancelled = rig();
        cancelled.at(1000);
        cancelled.gate.cancel();
        assert.equals('armed', cancelled.at(3000));
    });

    suite.test('不設逾時：放很久再按仍成交', () => {
        const { at } = rig();
        at(1000);
        assert.equals('confirmed', at(600000));
    });

    suite.test('isArmed 只認目前待確認且未逾時的項目', () => {
        const { gate, clock, at } = rig({ expireMs: 5000 });
        assert.equals(false, gate.isArmed('a'));
        at(1000);
        assert.equals(true, gate.isArmed('a'));
        assert.equals(false, gate.isArmed('b'));
        clock.now = 6000;
        assert.equals(false, gate.isArmed('a'));
    });

    return suite;
}
