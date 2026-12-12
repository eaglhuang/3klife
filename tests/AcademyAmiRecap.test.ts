/**
 * 阿米每 3 回合小結（PROG-2-11830）
 */
import { assert, TestSuite } from './TestRunner';
import { amiRecapOf } from '../assets/scripts/core/systems/nurture/AcademyAmiRecap';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';

const stats = { str: 10, lea: 30, int: 20, pol: 5, cha: 30 };

export function createAcademyAmiRecapSuite(): TestSuite {
    const suite = new TestSuite('AcademyAmiRecap (阿米小結 PROG-2-11830)');

    suite.test('每 3 回合說一次；非 3 的倍數不說', () => {
        assert.isTrue(amiRecapOf(3, stats) !== null);
        assert.isTrue(amiRecapOf(6, stats) !== null);
        assert.isTrue(amiRecapOf(1, stats) === null);
        assert.isTrue(amiRecapOf(4, stats) === null);
        assert.isTrue(amiRecapOf(0, stats) === null);
    });

    suite.test('內容：最高屬性（同分取前）與離期中回合數', () => {
        const r = amiRecapOf(3, stats)!;
        assert.equals('lea', r.topStat);
        assert.equals(ACADEMY_GROWTH_RULES.midtermGoal.turn - 3, r.turnsToMidterm);
    });

    suite.test('期中回合之後不再說', () => {
        const mid = ACADEMY_GROWTH_RULES.midtermGoal.turn;
        assert.isTrue(amiRecapOf(mid, stats) === null);
        assert.isTrue(amiRecapOf(mid + 3, stats) === null);
    });

    return suite;
}
