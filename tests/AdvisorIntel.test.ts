/**
 * 軍師每季回報情報：抓俘虜關閉時的來源；開著時不給（不會兩邊都拿）。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { advisorIntelOf } from '../assets/scripts/core/systems/AdvisorIntel';
import { buildSeasonReportSections, emptySeasonActivity, sectionText } from '../assets/scripts/core/systems/SeasonReportSections';
import { captureClosed, parseCaptureRules } from '../assets/scripts/core/systems/EncounterCaptive';
import data from '../assets/resources/data/advisor-intel.json';

export function createAdvisorIntelSuite(): TestSuite {
    const suite = new TestSuite('AdvisorIntel (軍師回報情報)');

    suite.test('取名冊最高智力乘係數、無人為 0', () => {
        assert.equals(16, advisorIntelOf([50, 80, 61], data.ratio));
        assert.equals(20, advisorIntelOf([100], data.ratio));
        assert.equals(0, advisorIntelOf([], data.ratio));
    });

    suite.test('季報多一行；0 時沒有', () => {
        const base = { activity: emptySeasonActivity(), population: { before: 1, after: 1 }, morale: { before: 1, after: 1 } };
        assert.isTrue(sectionText(buildSeasonReportSections({ ...base, advisorIntel: 16 }), 'actions').includes('軍師回報：情報 +16'));
        assert.equals('', sectionText(buildSeasonReportSections({ ...base, advisorIntel: 0 }), 'actions'));
    });

    suite.test('任一現有戰鬥開回抓俘虜就停給', () => {
        assert.isTrue(captureClosed(parseCaptureRules(null)));
        for (const kind of ['field', 'siege', 'defense', 'extreme']) {
            assert.isFalse(captureClosed(parseCaptureRules({ enemyGeneralCapture: { [kind]: true } })));
        }
    });

    suite.test('接線：只在開關關閉時給', () => {
        const session = fs.readFileSync('assets/scripts/core/managers/GameSession.ts', 'utf8');
        assert.isTrue(session.includes('const advisorIntel = !captureClosed(parseCaptureRules(captureRulesData)) ? 0 : advisorIntelOf('));
    });

    return suite;
}
