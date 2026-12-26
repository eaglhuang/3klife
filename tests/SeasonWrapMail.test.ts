// 換季合一頁：本季摘要寄信箱、換語言重組
import { TestSuite, assert } from './TestRunner';
import { appendSeasonDigest, buildWrapDigestNote, normalizeSeasonDigest } from '../assets/scripts/core/systems/SeasonDigest';
import { fillSeasonWrap, seasonWrapOf, seasonWrapSummaryLines, type SeasonWrapSettle } from '../assets/scripts/core/systems/SeasonWrapFill';
import { buildSeasonWrapSheet } from '../assets/scripts/core/systems/SeasonWrapPageModel';
import { buildDigestRows } from '../assets/scripts/ui/components/mind/SeasonDigestView';

export function createSeasonWrapMailSuite(): TestSuite {
    const suite = new TestSuite('SeasonWrapMail');
    const settle: SeasonWrapSettle = {
        season: 5, year: 2, yearChanged: true,
        income: { gold: 120, grain: 30, troops: 0 }, headlines: ['小報標題'], sheet: ['民心 +1'],
        annual: { deaths: 1, retirementCandidates: 0 },
    };

    suite.test('摘要只放別處沒收的；同季只收一則；存檔讀得回', () => {
        const note = buildWrapDigestNote(5, '二年春', seasonWrapSummaryLines(settle));
        assert.isFalse(note.args[1].includes('小報') || note.args[1].includes('民心'));
        const list = appendSeasonDigest(appendSeasonDigest([], note), note);
        assert.equals(1, list.length);
        assert.equals(1, normalizeSeasonDigest(JSON.parse(JSON.stringify(list))).length);
    });

    suite.test('信箱顯示時才翻譯', () => {
        const note = buildWrapDigestNote(5, '二年春', seasonWrapSummaryLines(settle));
        const zh = buildDigestRows([note])[0].text;
        assert.contains(zh, '【本季摘要】二年春');
        assert.contains(zh, '黃金 +120');
        assert.contains(zh, '武將離世 -1');
        const en = buildDigestRows([note], (key, ...args) => (key === 'ui.season_wrap.res.gold' ? `Gold +${args[0]}` : key))[0].text;
        assert.contains(en, 'Gold +120');
        assert.equals('【本季摘要】x', buildDigestRows([{ ...note, args: ['x', '{壞掉'] }])[0].text);
    });

    suite.test('合一頁的整句每次畫都重組', () => {
        const session = {};
        let lang = '欠薪';
        fillSeasonWrap(seasonWrapOf(session), { season: 5, year: 2, yearChanged: false, arrears: [() => lang] });
        const read = (): string => buildSeasonWrapSheet(seasonWrapOf(session).current!.items, new Set()).groups[0].lines[1].text.args[0];
        assert.equals('欠薪', read());
        lang = 'Unpaid';
        assert.equals('Unpaid', read());
    });

    return suite;
}
