/**
 * LifeSeasonWorkReport — 季報「武將們這季的工作」：人數、總額、可重現挑 3 位、在外不算
 */
import { assert, TestSuite } from './TestRunner';
import { JOB_ZH, seasonWorkReportLines } from '../assets/scripts/core/life/work/SeasonWorkReport';
import { parseWorkEvents, pickWorkEvent, WORK_EVENTS_RAW } from '../assets/scripts/core/life/work/WorkEvents';
import translations from '../i18n-requests/life-work-events-1225.translations.json';
import { GENERAL_WORK, type SeasonWorkLine } from '../assets/scripts/core/life/work/GeneralShift';
import requests from '../i18n-requests/life-work-events-1225.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';

const MAIN: Record<string, object> = { en, ja, 'zh-CN': zhCN };

const tr = (_key: string, zh: string, ...args: string[]): string => zh.replace(/\{(\d+)\}/g, (_m, i) => args[Number(i)] ?? '');
const line = (generalId: string, gold = 16, note: SeasonWorkLine['note'] = 'full'): SeasonWorkLine =>
    ({ generalId, jobId: 'guard', gold, exp: {}, note });
const lines = [line('a'), line('b'), line('c'), line('d'), line('e', 12, 'quarrel'), line('f', 0, 'away')];
const run = (season: number, input = lines): string[] => seasonWorkReportLines(input, season, (id) => `名${id}`, tr);

export function createLifeSeasonWorkReportSuite(): TestSuite {
    const suite = new TestSuite('LifeSeasonWorkReport (季報打工段)');

    suite.test('標題、上班人數與總額；在外不算；挑 3 位寫工作與小事', () => {
        const out = run(3);
        assert.equals('【武將們這季的工作】', out[0]);
        assert.equals('5 人上班，一共賺了 76 金（工錢歸本人）', out[1]);
        assert.equals(5, out.length);
        for (const text of out.slice(2)) {
            assert.isTrue(/^名[a-e]（守城中）：.+/.test(text), text);
        }
    });

    suite.test('同一季同名單結果相同（與順序無關），沒人上班不出段落', () => {
        assert.equals(run(3).join('|'), run(3, [...lines].reverse()).join('|'));
        assert.equals(0, run(3, [line('f', 0, 'away')]).length);
        assert.equals(0, seasonWorkReportLines(undefined, 3, (id) => id, tr).length);
    });

    suite.test('產品工作名表認得資料檔每個工作名，沒有小事被跳過', () => {
        const real = parseWorkEvents(WORK_EVENTS_RAW, new Set(Object.values(JOB_ZH)));
        assert.equals(0, real.errors.length, real.errors.join());
        assert.equals(81, real.events.length);
    });

    suite.test('打工小事件：資料全過驗證、壞資料跳過、缺檔回空、固定抽、四語鍵齊全', () => {
        const names = new Set(Object.values(GENERAL_WORK.jobNames));
        const real = parseWorkEvents(WORK_EVENTS_RAW, names);
        assert.equals(0, real.errors.length, real.errors.join());
        const good = { id: 'x', job: '打鐵', grade: 'fail', title: '題', summary: '文' };
        const out = parseWorkEvents({ items: [good, good, null, { ...good, id: 'y', job: '沒這行' }, { ...good, id: 'z', grade: '?' }] }, names);
        assert.equals(1, out.events.length);
        assert.equals('flop', out.events[0].grade);
        assert.equals(4, out.errors.length);
        assert.equals(0, parseWorkEvents(undefined, names).events.length);
        const grades = new Set<string>();
        for (let s = 0; s < 100; s++) grades.add(pickWorkEvent(real.events, '打鐵', 'a', s)!.grade);
        assert.equals(3, grades.size);
        assert.equals(pickWorkEvent(real.events, '打鐵', 'a', 7)!.id, pickWorkEvent(real.events, '打鐵', 'a', 7)!.id);
        assert.equals(null, pickWorkEvent(real.events, '沒這行', 'a', 7));
        for (const job of Array.from(names)) assert.isTrue(!!pickWorkEvent(real.events, job, 'a', 7), job);
        const text = seasonWorkReportLines([{ ...line('a'), jobId: 'smith' }], 7, (id) => id, tr)[2];
        assert.isTrue(text.includes(pickWorkEvent(real.events, '打鐵', 'a', 7)!.title), text);
        const tl = translations.translations as unknown as Record<string, Record<string, string>>;
        const pending = new Set(requests.requests.map((i) => i.key));
        for (const e of real.events) {
            for (const f of ['title', 'summary']) for (const lang of ['zh-CN', 'en', 'ja']) {
                const key = `life.workevent.${e.id}.${f}`;
                // 已翻的在主翻譯檔或翻譯檔，未翻的要在申請檔裡
                assert.isTrue(!!tl[lang][key] || pending.has(key) || key in MAIN[lang], `${lang} ${e.id}.${f}`);
            }
        }
    });

    return suite;
}
