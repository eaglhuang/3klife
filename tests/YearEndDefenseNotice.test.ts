/**
 * YearEndDefenseNotice.test.ts — 年終守城預告觸發（第3季結束信、第4季大廳倒數條）
 */
import { assert, TestSuite } from './TestRunner';
import { shouldSendYearEndNoticeLetter, shouldShowYearEndNoticeBar } from '../assets/scripts/core/systems/YearEndDefenseNotice';

export function createYearEndDefenseNoticeSuite(): TestSuite {
    const suite = new TestSuite('YearEndDefenseNotice');

    suite.test('第 3 季結束（3→4）才送季報預告信，其他季不送', () => {
        assert.isTrue(shouldSendYearEndNoticeLetter(3, 4));
        assert.isFalse(shouldSendYearEndNoticeLetter(2, 3));
        assert.isFalse(shouldSendYearEndNoticeLetter(4, 1));
        assert.isFalse(shouldSendYearEndNoticeLetter(3, 3));
    });

    suite.test('第 4 季、今年還沒守過城時顯示倒數條', () => {
        assert.isTrue(shouldShowYearEndNoticeBar({ currentYear: 7, currentSeason: 4 }, 6));
    });

    suite.test('守過城後、非第 4 季、或沒到第 4 季，都不顯示倒數條', () => {
        assert.isFalse(shouldShowYearEndNoticeBar({ currentYear: 7, currentSeason: 4 }, 7));
        assert.isFalse(shouldShowYearEndNoticeBar({ currentYear: 7, currentSeason: 3 }, 6));
        assert.isFalse(shouldShowYearEndNoticeBar({ currentYear: 7, currentSeason: 1 }, 6));
    });

    return suite;
}
