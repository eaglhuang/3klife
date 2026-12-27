import { TestSuite, assert } from './TestRunner';
import { buildYearReport, buildYearReportRows, yearHighlights } from '../assets/scripts/core/systems/YearReport';

export function createYearReportHighlightsSuite(): TestSuite {
    const suite = new TestSuite('YearReportHighlights');
    const win = (seq: number, year: string) => ({ entryId: `BATTLE_WIN-${seq}`, timestamp: `${year}-02-01T00:00:00` });
    const journal = [win(1, '0001'), win(2, '0002'), win(3, '0002'), { entryId: 'BATTLE_LOSE-4', timestamp: '0002-03-01T00:00:00' }];
    const people = [
        { id: 'a', graduationRating: 'A', graduatedSeason: 4 },
        { id: 'b', graduationRating: 'B', graduatedSeason: 3 },
        { id: 'c', graduationRating: 'S', graduatedSeason: 8 },
        { id: 'd' },
        { id: 'e', graduationRating: 'B', graduatedSeason: 5, hiddenFlags: ['needs-academy'] },
    ];

    suite.test('第一年不加行', () => {
        assert.equals(Object.keys(yearHighlights(1, 3, journal, people)).length, 0);
    });
    suite.test('第二年只算當年勝仗與當年結業', () => {
        const got = yearHighlights(2, 7, journal, people);
        assert.equals(got.battlesWon, 2);
        assert.equals(got.graduates!.map((g) => g.generalId).join(), 'a');
    });
    suite.test('有資料才出列', () => {
        const base = buildYearReport(2, []);
        assert.equals(buildYearReportRows({ ...base, battlesWon: 0, graduates: [] }, (id) => id).length, 0);
        const rows = buildYearReportRows({ ...base, ...yearHighlights(2, 7, journal, people) }, (id) => `名${id}`);
        assert.equals(rows.map((r) => r.key).join(), 'ui.year_report.row_wins,ui.year_report.row_graduate');
        assert.equals(rows[1].args.join(), '名a,A');
    });
    return suite;
}
