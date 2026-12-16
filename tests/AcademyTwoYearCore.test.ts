/**
 * AcademyTwoYearCore.test.ts — 學府兩學年制核心常數（12/10 使用者裁定：兩學年共 36 回合，每年 18 回合）。
 * 期中全程一次放第 18 回合、弱冠第 27 回合、女神祈禱第 18／36 回合；結算學年只認 1～2。
 */
import { TestSuite, assert } from './TestRunner';
import {
    ACADEMY_COMING_OF_AGE_TURN,
    ACADEMY_MIDTERM_TURN,
    ACADEMY_TOTAL_TURNS,
    ACADEMY_YEARS,
    ACADEMY_YEAR_TURNS,
    academyYearOf,
    isAcademyYearEnd,
    scheduledInterruptAt,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { ACADEMY_GUIDE_LAST_TURN } from '../assets/scripts/core/systems/nurture/AcademyGuideSteps';

export function createAcademyTwoYearCoreSuite(): TestSuite {
    const suite = new TestSuite('AcademyTwoYearCore (兩學年制核心常數)');

    suite.test('單一來源：兩學年、每年 18 回合、共 36 回合', () => {
        assert.equals(2, ACADEMY_YEARS);
        assert.equals(18, ACADEMY_YEAR_TURNS);
        assert.equals(36, ACADEMY_TOTAL_TURNS);
        assert.equals(ACADEMY_TOTAL_TURNS, ACADEMY_YEARS * ACADEMY_YEAR_TURNS);
        assert.equals(ACADEMY_TOTAL_TURNS, ACADEMY_GUIDE_LAST_TURN);
    });

    suite.test('學年換算與學年末：舊存檔 currentTurn 不變，學年由回合換算', () => {
        assert.equals(1, academyYearOf(1));
        assert.equals(1, academyYearOf(18));
        assert.equals(2, academyYearOf(19));
        assert.equals(2, academyYearOf(36));
        assert.equals(1, academyYearOf(0));
        assert.equals(true, isAcademyYearEnd(18));
        assert.equals(true, isAcademyYearEnd(36));
        assert.equals(false, isAcademyYearEnd(12));
        assert.equals(false, isAcademyYearEnd(24));
        assert.equals(false, isAcademyYearEnd(0));
    });

    suite.test('里程碑：期中第 18、弱冠第 27，JSON 與常數一致，打斷點只在這兩回合', () => {
        assert.equals(18, ACADEMY_MIDTERM_TURN);
        assert.equals(27, ACADEMY_COMING_OF_AGE_TURN);
        assert.equals(ACADEMY_MIDTERM_TURN, ACADEMY_GROWTH_RULES.midtermGoal.turn);
        assert.equals(ACADEMY_COMING_OF_AGE_TURN, ACADEMY_GROWTH_RULES.midtermGoal.comingOfAgeTurn);
        assert.equals('MIDTERM', scheduledInterruptAt(18));
        assert.equals('COMING_OF_AGE', scheduledInterruptAt(27));
        for (const turn of [12, 24]) assert.equals(null, scheduledInterruptAt(turn));
    });

    return suite;
}
