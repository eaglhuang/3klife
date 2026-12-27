/**
 * 年終年報資料與文字（TIME-07 / PROG-2-0810）
 *
 * 鎖住：第 4 季才觸發年報、事件計數（死亡與退役候選）、文字 fallback，
 * 以及 zh-TW 語系表與程式內預設一致。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import {
    YEAR_REPORT_TEXT_FALLBACK_ZH_TW,
    buildYearReport,
    buildYearReportTexts,
    buildUnwedLine,
    isYearEndSeason,
    withYearReportFallback,
} from '../assets/scripts/core/systems/YearReport';
import type { AgingEvent } from '../assets/scripts/core/systems/GeneralAging';

export function createYearReportSuite(): TestSuite {
    const suite = new TestSuite('YearReport (年終年報 TIME-07)');

    suite.test('年報只在第 4 季結束時觸發', () => {
        assert.isFalse(isYearEndSeason(1));
        assert.isFalse(isYearEndSeason(3));
        assert.isTrue(isYearEndSeason(4));
    });

    suite.test('事件計數：死亡與退役候選各自計數，其他事件不算', () => {
        const events: AgingEvent[] = [
            { type: 'died', generalId: 'a', age: 70 },
            { type: 'reached-retirement-age', generalId: 'b', age: 65 },
            { type: 'reached-retirement-age', generalId: 'c', age: 65 },
            { type: 'entered-growth-stage', generalId: 'd', age: 40, stage: 'prime' },
        ];
        const report = buildYearReport(3, events);
        assert.equals(3, report.year);
        assert.equals(4, report.seasons);
        assert.equals(1, report.deaths);
        assert.equals(2, report.retirementCandidates);
    });

    suite.test('文字：占位參數帶入數字，語系查詢缺 key 時退回預設', () => {
        const report = buildYearReport(2, [{ type: 'died', generalId: 'a', age: 70 }]);
        const texts = buildYearReportTexts(report, withYearReportFallback(key => key));
        assert.equals('本年歿：1 人', texts.yearReportDeaths);
        assert.equals('一年將盡，回首今年……', texts.yearReportIntro);
        assert.equals('', texts.yearReportYear);
    });

    suite.test('zh-TW 語系表與程式內預設一致（ui.year_report.*）', () => {
        const table = JSON.parse(fs.readFileSync('assets/resources/i18n/zh-TW.json', 'utf8')) as Record<string, string>;
        for (const key of Object.keys(YEAR_REPORT_TEXT_FALLBACK_ZH_TW)) {
            assert.equals(YEAR_REPORT_TEXT_FALLBACK_ZH_TW[key], table[key], key);
        }
    });

    suite.test('適婚未結緣：年報帶名單，人多時最多列 4 人並以「等」收尾，沒人時有輕鬆的空名單句', () => {
        const none = buildYearReport(1, []);
        assert.equals(0, (none.unwedNames ?? []).length);
        assert.isTrue(buildYearReportTexts(none).yearReportUnwed.includes('0 人'));

        const some = buildYearReport(1, [], ['甲', '乙']);
        const text = buildYearReportTexts(some).yearReportUnwed;
        assert.isTrue(text.includes('2 人') && text.includes('甲、乙'));

        const many = buildUnwedLine(['a', 'b', 'c', 'd', 'e', 'f'], (key, ...args) => `${key}|${args.join('|')}`);
        assert.equals('ui.year_report.unwed|6|a、b、c、d 等', many);
    });

    suite.test('適婚未結緣：zh-TW 語系表有 unwed 兩個 key，版面有 yearReportUnwed 標籤', () => {
        const zh = JSON.parse(fs.readFileSync('assets/resources/i18n/zh-TW.json', 'utf8')) as Record<string, string>;
        assert.equals(YEAR_REPORT_TEXT_FALLBACK_ZH_TW['ui.year_report.unwed'], zh['ui.year_report.unwed']);
        assert.equals(YEAR_REPORT_TEXT_FALLBACK_ZH_TW['ui.year_report.unwed_none'], zh['ui.year_report.unwed_none']);
        const layout = fs.readFileSync('assets/resources/ui-spec/layouts/year-report-main.json', 'utf8');
        assert.isTrue(layout.includes('"id": "yearReportUnwed"'));
    });

    suite.test('第二年起：明年滿 15 歲的孩子列一列，已結業、已歿、其他年齡不列', () => {
        const people = [{ id: 'kid', age: 14.75 }, { id: 'small', age: 13.75 }, { id: 'grown', age: 15 },
            { id: 'done', age: 14.25, graduationRating: 'A' }, { id: 'gone', age: 14.5, status: 'dead' }];
        assert.equals('kid', require('../assets/scripts/core/systems/YearReport').yearHighlights(2, 7, [], people).turningFifteen.join());
        assert.equals(undefined, require('../assets/scripts/core/systems/YearReport').yearHighlights(1, 3, [], people).turningFifteen);
    });

    suite.test('第二年起：今年添丁列一列，句子和語系檔一致', () => {
        const Y = require('../assets/scripts/core/systems/YearReport');
        const journal = [{ entryId: 'GENERAL_BORN-1', timestamp: '0002-02', relatedGeneralUids: ['a', 'b'] }, { entryId: 'GENERAL_BORN-2', timestamp: '0001-02', relatedGeneralUids: ['c'] }];
        const births = Y.yearHighlights(2, 7, journal, []).births;
        assert.equals(1, births.length);
        const row = Y.buildYearReportRows({ year: 2, seasons: 4, deaths: 0, retirementCandidates: 0, births }, (id: string) => id)[0];
        assert.equals('a、b', row.args[0]);
        const zh = JSON.parse(require('fs').readFileSync('assets/resources/i18n/zh-TW.json', 'utf8'));
        assert.equals(zh[row.key], row.zhTW);
    });

    return suite;
}
