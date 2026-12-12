/**
 * GeneralHpFlash.test.ts — 主將 HP 受傷閃紅的判斷（主戰場UI規格補充_v2 §顯示規則，0.3s）
 *
 * 1. 掉血才閃；治療、不變、首次出現（沒有上一筆）都不閃。
 * 2. 閃紅秒數固定 0.3。
 *
 * Unity 對照：EditMode 測試 HP 下降時的數字強調判斷。
 */
import { GENERAL_HP_FLASH_SEC, generalHpDropped } from '../assets/scripts/battle/shared/GeneralHpFlash';
import { TestSuite, assert } from './TestRunner';

export function createGeneralHpFlashSuite(): TestSuite {
    const suite = new TestSuite('GeneralHpFlash');

    suite.test('HP 下降才算受傷，包含歸零', () => {
        assert.equals(true, generalHpDropped(100, 80));
        assert.equals(true, generalHpDropped(100, 1));
        assert.equals(true, generalHpDropped(100, 0));
    });

    suite.test('治療、不變、首次出現都不閃', () => {
        assert.equals(false, generalHpDropped(80, 100));
        assert.equals(false, generalHpDropped(80, 80));
        assert.equals(false, generalHpDropped(undefined, 80));
    });

    suite.test('閃紅持續 0.3 秒', () => {
        assert.equals(0.3, GENERAL_HP_FLASH_SEC);
    });

    return suite;
}
