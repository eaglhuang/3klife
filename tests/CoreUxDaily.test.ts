import { assert, TestSuite } from './TestRunner';
import { DISPATCH_JOB_CATALOG } from '../assets/scripts/core/systems/DispatchCatalog';
import type { DispatchState } from '../assets/scripts/core/systems/DispatchJobs';
import { dispatchRewardAmount } from '../assets/scripts/core/systems/DispatchJobs';
import { dispatchQualityOf } from '../assets/scripts/core/systems/DispatchQuality';
import { dailyReading } from '../assets/scripts/ui/coreux/DailyReading';
import { dispatchScreen } from '../assets/scripts/ui/coreux/DailyDispatchLayout';
import { dailyView, dispatchGeneralFrom, dispatchGoLabel, dispatchJobViews, dispatchPersonViews, rankDispatchCandidates, type DailyReportSource, type DispatchCandidate } from '../assets/scripts/ui/coreux/DailyDispatchModel';
import { DAILY_DISPATCH_TEXT, dailyDispatchText } from '../assets/scripts/ui/coreux/DailyDispatchText';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = dailyDispatchText();
const HOUR = 3600000;
const NONE = { active: [], settled: [] } as unknown as DispatchState;
const nameOf = (id: string): string => ({ a: '甘寧', b: '諸葛亮' }[id] ?? '夏侯惇');
const running = (...ids: string[]): DispatchState => ({ active: ids.map((jobId, i) => ({ jobId, generalId: i ? 'b' : 'a', startAtMs: 0, dueAtMs: 2.5 * HOUR })), settled: [] } as unknown as DispatchState);
const people = (n: number): DispatchCandidate[] => Array.from({ length: n }, (_, i) => ({ id: `g${i}`, name: i % 2 ? '諸葛亮' : '司馬懿', score: 120 - i }));

function report(news: string[], morning: string[], revenge = false): DailyReportSource {
    return {
        newsRows: news.map((text, i) => ({ speaker: i ? { kind: 'townsfolk' } : { kind: 'general', id: 'guan-yu' }, text })),
        getFlowView: () => ({
            texts: Object.fromEntries(morning.map((m, i) => [`morningLine${i}`, m])),
            actives: { btnRevenge: revenge, ...Object.fromEntries([0, 1, 2].map((i) => [`morningLine${i}`, i < morning.length])) },
        }),
    } as unknown as DailyReportSource;
}

export function createCoreUxDailySuite(): TestSuite {
    const suite = new TestSuite('CoreUxDaily（日報與派人出去新畫面 PROG-2-12399）');

    suite.test('日報：消息拆出名字與大頭，晨報只取有亮的行', () => {
        const v = dailyView(report(['關羽：在城樓上看了一夜兵書', '街上有人說了一句很長很長的話：糧價漲了'], ['甘寧巡查回來了'], true));
        assert.equals('guan-yu|關羽|在城樓上看了一夜兵書', `${v.news[0].generalId}|${v.news[0].name}|${v.news[0].text}`);
        assert.equals('', v.news[1].name);
        assert.equals('', v.news[1].generalId);
        assert.equals('甘寧巡查回來了', v.night.join());
        assert.isTrue(v.revenge);
        assert.equals(0, dailyView(null).news.length);
    });

    suite.test('派遣任務全部列出（含夜探敵營），在路上的排前面、不能再點', () => {
        const free = dispatchJobViews(NONE, nameOf, 0, t);
        assert.equals(DISPATCH_JOB_CATALOG.length, free.length);
        assert.equals(5, free.length);
        assert.isTrue(free.some((j) => j.name === '夜探敵營'));
        assert.equals('要親自派・看智力', free[4].side);
        const last = DISPATCH_JOB_CATALOG[4].jobId;
        const busy = dispatchJobViews(running(last), nameOf, 0, t);
        assert.equals(`${last}|甘寧在路上|還要 3 小時`, `${busy[0].id}|${busy[0].brief}|${busy[0].side}`);
        const { items } = dispatchScreen(390, 844, { back: '回日報', jobs: busy, jobId: '', people: [], personId: '', page: 0, go: null }, t);
        const actions = items.flatMap((d) => (d.k === 'button' ? [d.action] : []));
        assert.isFalse(actions.includes(`job:${last}`));
        assert.equals(8, actions.filter((a) => a.startsWith('job:')).length);
    });

    suite.test('人選依分數高到低，同分照名冊；確認鈕寫的是這個人實際帶回的數量', () => {
        const job = DISPATCH_JOB_CATALOG[0];
        const g = (lea: number) => dispatchGeneralFrom({ str: 50, int: 50, lea, pol: 50, cha: 50, role: 'Combat' }, ['BATTLE', 'BATTLE']);
        assert.equals('Combat|BATTLE|95', `${g(95).roleTags.join()}|${g(95).journalTags.join()}|${g(95).stats.lea}`);
        const ranked = rankDispatchCandidates(job, [{ id: 'x', name: '甲', general: g(40) }, { id: 'y', name: '乙', general: g(95) }, { id: 'z', name: '丙', general: g(40) }]);
        assert.equals('y,x,z', ranked.map((c) => c.id).join());
        for (const j of DISPATCH_JOB_CATALOG) {
            for (const score of [10, 70, 100, 160]) {
                const go = dispatchGoLabel(j.jobId, { id: 'a', name: '甘寧', score }, t);
                assert.equals('派甘寧去', go.label);
                if (j.reward) assert.isTrue(go.sub.endsWith(` ${dispatchRewardAmount(j.reward, dispatchQualityOf(score))}`), go.sub);
            }
        }
    });

    suite.test('各種手機與平板：不出界、不重疊、字至少 12px、按鈕至少 44px', () => {
        const long = '夏侯惇：趁夜摸進敵營，想把被搶的糧草討回來，取回了 100% 的糧草，還順手拍了拍對方的馬。';
        const reports = [null, report([long], []), report([], [long]), report([long, long, long], [long, long, long], true), report(['關羽：早'], ['甘寧回來了'])];
        const ids = DISPATCH_JOB_CATALOG.map((j) => j.jobId);
        for (const size of UX_TEST_SIZES) {
            for (const r of reports) {
                const data = dailyReading(dailyView(r), t);
                assert.equals('btnClose', data.back.node);
                assert.equals('btnOpenJournalHub', data.buttons[data.buttons.length - 1].node);
                assert.equals(String(dailyView(r).revenge), String(data.buttons.some((b) => b.node === 'btnRevenge')), '復仇取回有資格時一定要在');
            }
            for (const state of [NONE, running(ids[4]), running(ids[0], ids[3])]) {
                for (const jobId of ['', ids[1], ids[2]]) {
                    for (const n of [0, 1, 3, 40]) {
                        const list = people(n);
                        const s = dispatchScreen(size.w, size.h, {
                            back: '回日報', jobs: dispatchJobViews(state, nameOf, 0, t), jobId, people: dispatchPersonViews(list, t), personId: list[0]?.id ?? '', page: n > 9 ? 9 : 0,
                            go: list[0] ? dispatchGoLabel(jobId || ids[1], list[0], t) : null,
                        }, t, size.insets);
                        assert.equals('', checkUxScreen(size, s.frame, s.items).join('\n'));
                    }
                }
            }
        }
    });

    suite.test('翻譯申請檔與程式裡的中文同值，沿用的舊文字真的存在', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const asked = ['PROG-2-12399', 'PROG-2-12399-daily'].flatMap((f) => (require(`../i18n-requests/${f}.json`) as { requests: Array<{ key: string; zhTW: string }> }).requests);
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const zh = require('../assets/resources/i18n/zh-TW.json') as Record<string, string>;
        const known = new Map([...Object.entries(zh), ...asked.map((r): [string, string] => [r.key, r.zhTW])]);
        for (const [key, text] of Object.entries(DAILY_DISPATCH_TEXT)) assert.equals(text, known.get(key), key);
    });

    return suite;
}
