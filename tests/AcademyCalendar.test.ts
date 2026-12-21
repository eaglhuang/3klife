/**
 * AcademyCalendar.test.ts — 學府季／週單一換算（36 回合＝9 季×4 週）。
 */
import { TestSuite, assert } from './TestRunner';
import { ACADEMY_SEASONS_TOTAL, ACADEMY_WEEKS_PER_SEASON, academyCalendarOf } from '../assets/scripts/core/systems/nurture/AcademyCalendar';
import { ACADEMY_TOTAL_TURNS } from '../assets/scripts/core/systems/nurture/AcademyTypes';

export function createAcademyCalendarSuite(): TestSuite {
    const suite = new TestSuite('AcademyCalendar (學府季週單一換算)');

    suite.test('常數：36 回合 = 9 季 × 4 週', () => {
        assert.equals(36, ACADEMY_TOTAL_TURNS);
        assert.equals(4, ACADEMY_WEEKS_PER_SEASON);
        assert.equals(9, ACADEMY_SEASONS_TOTAL);
    });

    suite.test('第 1 回合＝第 1 季第 1 週', () => {
        const p = academyCalendarOf(1);
        assert.equals(1, p.seasonNo);
        assert.equals(1, p.currentWeek);
    });

    suite.test('第 4 回合＝第 1 季第 4 週（季內最後一週，不夾到 4 以外）', () => {
        const p = academyCalendarOf(4);
        assert.equals(1, p.seasonNo);
        assert.equals(4, p.currentWeek);
    });

    suite.test('第 5 回合＝第 2 季第 1 週（換季邊界）', () => {
        const p = academyCalendarOf(5);
        assert.equals(2, p.seasonNo);
        assert.equals(1, p.currentWeek);
    });

    suite.test('第 8、9 回合＝第 2 季第 4 週、第 3 季第 1 週（不再把第 5 週以後夾成第 4 週）', () => {
        assert.equals(4, academyCalendarOf(8).currentWeek);
        assert.equals(2, academyCalendarOf(8).seasonNo);
        assert.equals(3, academyCalendarOf(9).seasonNo);
        assert.equals(1, academyCalendarOf(9).currentWeek);
    });

    suite.test('第 36 回合＝第 9 季第 4 週（末回合）', () => {
        const p = academyCalendarOf(36);
        assert.equals(9, p.seasonNo);
        assert.equals(4, p.currentWeek);
    });

    suite.test('全部 36 回合：季序 1..9 連續、週次 1..4 循環，且季週與回合一一對應', () => {
        for (let t = 1; t <= ACADEMY_TOTAL_TURNS; t++) {
            const p = academyCalendarOf(t);
            assert.equals(Math.floor((t - 1) / 4) + 1, p.seasonNo);
            assert.equals(((t - 1) % 4) + 1, p.currentWeek);
        }
    });

    suite.test('超界與非法輸入：0、負數夾到第 1 回合；超過 36 夾到第 36 回合；NaN 視為第 1 回合', () => {
        assert.equals(JSON.stringify(academyCalendarOf(1)), JSON.stringify(academyCalendarOf(0)));
        assert.equals(JSON.stringify(academyCalendarOf(1)), JSON.stringify(academyCalendarOf(-3)));
        assert.equals(JSON.stringify(academyCalendarOf(36)), JSON.stringify(academyCalendarOf(99)));
        assert.equals(JSON.stringify(academyCalendarOf(1)), JSON.stringify(academyCalendarOf(Number.NaN)));
    });

    return suite;
}
