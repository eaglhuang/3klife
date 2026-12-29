/**
 * CharacterDs3LukHidden.test.ts — 深褐頁（DS3 能力槽）運氣列：LUK 未設為可見時不露數值（LUK-08）
 *
 * 判定與藍底頁同一個 isLukVisible；隱藏時列文字為「未知」、條長歸零。
 */
import { TestSuite, assert } from './TestRunner';
import { buildDs3LukView } from '../assets/scripts/ui/components/character-ds3/CharacterDs3StatsChild';

const UNKNOWN = '未知';
const LUK_VALUE = 80;

export function createCharacterDs3LukHiddenSuite(): TestSuite {
    const suite = new TestSuite('CharacterDs3LukHidden (深褐頁運氣列隱藏 LUK-08)');

    suite.test('lukVisible 缺值時列文字為「未知」、條長為 0、不含數值', () => {
        const view = buildDs3LukView(undefined, undefined, LUK_VALUE, UNKNOWN);
        assert.equals(UNKNOWN, view.talent);
        assert.equals(UNKNOWN, view.prowess);
        assert.equals(0, view.barRatio);
        assert.equals(false, view.talent.includes('80'));
        assert.equals(false, view.prowess.includes('80'));
    });

    suite.test('lukVisible 為 false 時列文字為「未知」、條長為 0', () => {
        const view = buildDs3LukView(false, undefined, LUK_VALUE, UNKNOWN);
        assert.equals(UNKNOWN, view.talent);
        assert.equals(UNKNOWN, view.prowess);
        assert.equals(0, view.barRatio);
    });

    suite.test('lukVisible 為 true 時顯示數值與條長', () => {
        const view = buildDs3LukView(true, undefined, LUK_VALUE, UNKNOWN);
        assert.equals('80', view.talent);
        assert.equals('80', view.prowess);
        assert.equals(true, view.barRatio > 0);
    });

    return suite;
}
