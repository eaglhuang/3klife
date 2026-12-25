/**
 * GachaSpendConfirmGate.test.ts — 付費抽卡「再按一次確定」防穿過
 *
 * 鎖住：提示出現後 0.8 秒內的點擊不扣款；滿 0.8 秒後第二下扣一次；時鐘可注入。
 */
import { assert, TestSuite } from './TestRunner';
import {
    GachaSpendConfirmGate, GACHA_CONFIRM_IGNORE_MS, GACHA_CONFIRM_WINDOW_MS,
} from '../assets/scripts/core/gacha/GachaSpendConfirmGate';

function setup() {
    const clock = { ms: 10_000 };
    const gate = new GachaSpendConfirmGate(() => clock.ms);
    let charged = 0;
    const tap = (key = '0:10'): string => {
        const result = gate.tap(key);
        if (result === 'confirm') charged++;
        return result;
    };
    return { clock, tap, charged: () => charged };
}

export function createGachaSpendConfirmGateSuite(): TestSuite {
    const suite = new TestSuite('GachaSpendConfirmGate (扣款確認防穿過)');

    suite.test('確認出現後立即第二下：不扣款', () => {
        const s = setup();
        assert.equals('prompt', s.tap());
        assert.equals('ignore', s.tap());
        s.clock.ms += GACHA_CONFIRM_IGNORE_MS - 1;
        assert.equals('ignore', s.tap());
        assert.equals(0, s.charged());
    });

    suite.test('0.8 秒後第二下：扣一次；第三下回到提示', () => {
        const s = setup();
        s.tap();
        s.clock.ms += 800;
        assert.equals('confirm', s.tap());
        assert.equals('prompt', s.tap());
        assert.equals(1, s.charged());
    });

    suite.test('忽略的點擊不延後解鎖時間', () => {
        const s = setup();
        s.tap();
        s.clock.ms += 500;
        s.tap();
        s.clock.ms += 300;
        assert.equals('confirm', s.tap());
    });

    suite.test('逾時或換池／換次數：重新提示，一樣要等 0.8 秒', () => {
        const s = setup();
        s.tap();
        s.clock.ms += GACHA_CONFIRM_WINDOW_MS;
        assert.equals('prompt', s.tap());
        s.clock.ms += 1000;
        assert.equals('prompt', s.tap('1:10'));
        assert.equals('ignore', s.tap('1:10'));
        assert.equals(0, s.charged());
    });

    return suite;
}
