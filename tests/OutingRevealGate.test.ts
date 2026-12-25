/**
 * OutingRevealGate.test.ts — 出巡盲盒開獎後的點穿時間閘
 *
 * 鎖住：未武裝放行；開獎後 600ms 內的點擊忽略；滿 600ms 後放行；disarm 後放行。
 */
import { assert, TestSuite } from './TestRunner';
import { OUTING_REVEAL_IGNORE_MS, OutingRevealGate } from '../assets/scripts/core/outing/OutingRevealGate';

export function createOutingRevealGateSuite(): TestSuite {
    const suite = new TestSuite('OutingRevealGate (開獎點穿時間閘)');

    suite.test('預設忽略時間為 600ms', () => {
        assert.isTrue(OUTING_REVEAL_IGNORE_MS === 600, '應為 600ms');
    });

    suite.test('沒武裝：點擊放行', () => {
        const gate = new OutingRevealGate();
        assert.isTrue(gate.allow(0), '未武裝應放行');
    });

    suite.test('開獎瞬間的連點（600ms 內）被忽略', () => {
        const gate = new OutingRevealGate();
        gate.arm(1000);
        assert.isTrue(!gate.allow(1000), '同一刻應忽略');
        assert.isTrue(!gate.allow(1300), '300ms 應忽略');
        assert.isTrue(!gate.allow(1599), '599ms 應忽略');
    });

    suite.test('滿 600ms 後，玩家再點一次才放行', () => {
        const gate = new OutingRevealGate();
        gate.arm(1000);
        assert.isTrue(gate.allow(1600), '剛好 600ms 應放行');
        assert.isTrue(gate.allow(5000), '之後應放行');
    });

    suite.test('disarm 後恢復放行', () => {
        const gate = new OutingRevealGate();
        gate.arm(1000);
        gate.disarm();
        assert.isTrue(gate.allow(1001), 'disarm 後應放行');
    });

    suite.test('重新 arm 會重新計時', () => {
        const gate = new OutingRevealGate();
        gate.arm(1000);
        gate.arm(2000);
        assert.isTrue(!gate.allow(2300), '重新武裝後 300ms 應忽略');
        assert.isTrue(gate.allow(2600), '重新武裝後滿 600ms 應放行');
    });

    return suite;
}
