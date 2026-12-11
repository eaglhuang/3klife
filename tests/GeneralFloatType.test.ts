/**
 * GeneralFloatType.test.ts — 武將受傷飄字依傷害類型分流（PROG-2-11810）
 *
 * 武將路徑 playGeneralValueChange 與小兵路徑共用 unitValueFloatType。
 * 這裡守住武將實際會用到的呼叫組合（陣營、暴擊、重擊、燃燒、中毒），
 * 確保燃燒橘紅、中毒紫綠、重擊橘中大字不會被一般樣式吃掉。純邏輯，不依賴 cc 引擎。
 */
import { unitValueFloatType } from '../assets/scripts/battle/shared/DamageFloatType';
import { TestSuite, assert } from './TestRunner';

export function createGeneralFloatTypeSuite(): TestSuite {
    const suite = new TestSuite('GeneralFloatType (武將飄字分流 PROG-2-11810)');

    suite.test('武將一般受傷：我方、敵方各自用一般色', () => {
        assert.equals('dmg_player', unitValueFloatType('damage', true, false, false, undefined));
        assert.equals('dmg_enemy', unitValueFloatType('damage', false, false, false, undefined));
    });

    suite.test('武將燃燒：橘紅樣式，不論陣營、暴擊或重擊', () => {
        assert.equals('dmg_burn', unitValueFloatType('damage', true, false, false, 'burn'));
        assert.equals('dmg_burn', unitValueFloatType('damage', false, false, false, 'burn'));
        assert.equals('dmg_burn', unitValueFloatType('damage', false, true, true, 'burn'));
    });

    suite.test('武將中毒：紫綠樣式，與燃燒不同色', () => {
        assert.equals('dmg_dot_poison', unitValueFloatType('damage', true, false, false, 'poison'));
        assert.equals('dmg_dot_poison', unitValueFloatType('damage', false, true, true, 'poison'));
        assert.notEquals(unitValueFloatType('damage', true, false, false, 'burn'), unitValueFloatType('damage', true, false, false, 'poison'));
    });

    suite.test('武將重擊：橘中大字；暴擊仍優先', () => {
        assert.equals('dmg_heavy', unitValueFloatType('damage', true, false, true, undefined));
        assert.equals('dmg_heavy', unitValueFloatType('damage', false, false, true, undefined));
        assert.equals('dmg_crit', unitValueFloatType('damage', false, true, true, undefined));
    });

    suite.test('武將治療不受傷害類型影響', () => {
        assert.equals('heal', unitValueFloatType('heal', false, false, true, 'burn'));
    });

    return suite;
}
