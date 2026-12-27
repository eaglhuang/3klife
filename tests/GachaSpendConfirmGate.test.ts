/**
 * GachaSpendConfirmGate.test.ts — 付費抽卡「再按一次確定」防穿過
 *
 * 鎖住：停手滿 0.8 秒的第二下才扣一次；0.8 秒內的點擊不扣款並重新計時；單抽同樣要停手；時鐘可注入。
 */
import { readFileSync } from 'fs';
import { assert, TestSuite } from './TestRunner';
import {
    GachaSpendConfirmGate, GACHA_CONFIRM_IGNORE_MS, GACHA_CONFIRM_WINDOW_MS,
} from '../assets/scripts/core/gacha/GachaSpendConfirmGate';

function setup() {
    const clock = { ms: 10_000 };
    const gate = new GachaSpendConfirmGate(() => clock.ms);
    let charged = 0;
    const tap = (key = '0:10', quietMs?: number): string => {
        const result = gate.tap(key, quietMs);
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

    suite.test('忽略的點擊重新計時：連點不會扣款，停手滿 0.8 秒才扣', () => {
        const s = setup();
        s.tap();
        for (let i = 0; i < 4; i++) {
            s.clock.ms += 500;
            assert.equals('ignore', s.tap());
        }
        s.clock.ms += GACHA_CONFIRM_IGNORE_MS - 1;
        assert.equals('ignore', s.tap());
        s.clock.ms += GACHA_CONFIRM_IGNORE_MS;
        assert.equals('confirm', s.tap());
        assert.equals(1, s.charged());
    });

    suite.test('每 150 毫秒連點 10 下：0 次成交；停手 0.9 秒再點：成交 1 次', () => {
        const s = setup();
        for (let i = 0; i < 10; i++) {
            s.tap();
            s.clock.ms += 150;
        }
        assert.equals(0, s.charged());
        s.clock.ms += 900 - 150;
        assert.equals('confirm', s.tap());
        assert.equals(1, s.charged());
    });

    suite.test('5 秒逾時從第一次提示起算，忽略的點擊不延長', () => {
        const s = setup();
        s.tap();
        for (let i = 0; i < 9; i++) {
            s.clock.ms += 500;
            s.tap();
        }
        s.clock.ms += 500;
        assert.equals('prompt', s.tap());
        assert.equals(0, s.charged());
    });

    suite.test('單抽不用等：quietMs 0 時第二下立刻確認', () => {
        const s = setup();
        assert.equals('prompt', s.tap('0:1', 0));
        assert.equals('confirm', s.tap('0:1', 0));
        assert.equals(1, s.charged());
    });

    suite.test('名將池／紅顏池單抽比照十連：雙擊 0 成交，停手 0.8 秒後成交 1 次', () => {
        const s = setup();
        assert.equals('prompt', s.tap('0:1'));
        s.clock.ms += 260;
        assert.equals('ignore', s.tap('0:1'));
        assert.equals(0, s.charged());
        s.clock.ms += GACHA_CONFIRM_IGNORE_MS;
        assert.equals('confirm', s.tap('0:1'));
        assert.equals(1, s.charged());
        const src = readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        assert.equals(true, src.includes('this._gachaConfirmGate.tap(`${poolIndex}:${plan.count}`);'));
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
