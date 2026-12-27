// 日報：真的畫出來才標已讀；超過 3 則可翻頁，沒翻到的留著
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { DailyReportController } from '../assets/scripts/ui/core/DailyReportController';
import { dailyScreen } from '../assets/scripts/ui/coreux/DailyDispatchLayout';
import { dailyView } from '../assets/scripts/ui/coreux/DailyDispatchModel';
import { DailyDispatchPage } from '../assets/scripts/ui/coreux/DailyDispatchPage';
import { dailyDispatchText } from '../assets/scripts/ui/coreux/DailyDispatchText';
import { dailyDispatchHostOf, type LobbyCoreUxContext } from '../assets/scripts/ui/scenes/lobby/LobbyCoreUxModel';
import { LobbyCoreUxWire } from '../assets/scripts/ui/scenes/lobby/LobbyCoreUxWire';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';
import { buildDailyDigestNote } from '../assets/scripts/core/systems/SeasonDigest';

const t = dailyDispatchText();
const DATE = new Date('2026-10-27T08:00:00+08:00');

function setup(count: number) {
    const session = new GameSession(1);
    const raw = session as unknown as { _dailyNews: unknown; _morningReport: unknown; save: () => Promise<void> };
    raw._dailyNews = {
        lastGeneratedDay: '2026-10-27', lastLoginMs: 0,
        news: Array.from({ length: count }, (_, i) => ({ type: 'WORLD', character: '張飛', emotion: '開心', action: `第${i}件事，趁著天色還沒亮就把整座營寨的糧車仔仔細細盤點了兩遍`, result: '回來還幫忙修好了兩面被雨淋壞的破鼓和旗', read: false })),
    };
    raw._morningReport = { journalMark: 0, items: Array.from({ length: 3 }, (_, i) => ({ entryId: `e${i}`, summary: '甘寧帶著人把城北的水渠從頭到尾巡過一遍才回營' })), read: false };
    let saves = 0;
    raw.save = async () => { saves += 1; };
    const capture = () => DailyReportController.capture(session.dailyNews, session.morningReport, DATE);
    const report = capture();
    const ctx = { node: { children: [] }, session: () => session, report: () => report, claimRevenge: () => undefined, grantGold: () => undefined, toast: () => undefined, bringToFront: () => undefined } as unknown as LobbyCoreUxContext;
    const unread = () => session.dailyNews.news.flatMap((n, i) => (n.read ? [] : [i])).join();
    return { session, ctx, report, capture, unread, saves: () => saves };
}

export function createDailyReportReadSuite(): TestSuite {
    const suite = new TestSuite('DailyReportRead（日報看到才算已讀）');

    suite.test('擷取不算看過：沒打開就重載，內容還在', () => {
        const { capture, unread, session } = setup(5);
        assert.equals('0,1,2,3,4', unread());
        assert.equals(5, capture()!.newsRows.length);
        assert.isFalse(session.morningReport.read);
        const src = readLobbySceneSources();
        const body = src.slice(src.indexOf('private _showDailyNews()'), src.indexOf('private _showDailyNews()') + 900);
        assert.isFalse(body.includes('markDailyNewsRead'));
        assert.isFalse(body.includes('markMorningReportRead'));
        assert.isTrue(body.includes('session.save()'));
    });

    suite.test('只標這一頁；翻頁再標；剩下的下次還擷取得到', () => {
        const { ctx, report, capture, unread, session, saves } = setup(7);
        const host = dailyDispatchHostOf(() => ctx.session(), ctx);
        const see = (page: number): void => { const v = dailyView(report, page); host.seen(v.shown, v.night.length > 0); };
        see(0);
        assert.equals('3,4,5,6', unread());
        assert.isTrue(session.morningReport.read);
        assert.equals(1, saves());
        assert.equals('3,4,5,6', capture()!.newsRows.map((r) => r.index).join());
        see(0);
        assert.equals(1, saves());
        see(1);
        assert.equals('6', unread());
        see(2);
        assert.equals('', unread());
        assert.isTrue(capture() === null);
    });

    suite.test('分頁：每頁 3 則、頁碼夾在範圍內、晨報每頁都在', () => {
        const { report } = setup(7);
        assert.equals('0|3|0,1,2', `${dailyView(report).page}|${dailyView(report).pages}|${dailyView(report).shown.join()}`);
        assert.equals('3,4,5', dailyView(report, 1).shown.join());
        assert.equals('2|6', `${dailyView(report, 9).page}|${dailyView(report, 9).shown.join()}`);
        assert.equals(3, dailyView(report, 2).night.length);
        assert.equals(0, dailyView(report, -1).page);
    });

    suite.test('翻頁鈕只在超過 3 則時出現；各種尺寸不出界、不重疊', () => {
        const names = (items: ReadonlyArray<{ k: string; name?: string }>) => items.filter((d) => d.k === 'button').map((d) => d.name);
        for (const size of UX_TEST_SIZES) {
            for (const [count, page] of [[3, 0], [4, 0], [7, 1], [7, 2]]) {
                const view = dailyView(setup(count).report, page);
                for (const revenge of [false, true]) {
                    const s = dailyScreen(size.w, size.h, { ...view, revenge }, t, size.insets);
                    assert.equals('', checkUxScreen(size, s.frame, s.items).join('\n'), `${size.w}x${size.h} ${count}/${page}`);
                    assert.equals(String(count > 3), String(names(s.items).includes('BtnDailyNext')));
                }
            }
        }
    });

    suite.test('被決定型彈窗擋住時不開、不標已讀', () => {
        const { ctx, unread } = setup(5);
        const blocked = { ...ctx, node: { children: [{ name: 'PrisonerPopupHost', active: true }] } } as unknown as LobbyCoreUxContext;
        assert.isFalse(new LobbyCoreUxWire(blocked).openDaily());
        assert.equals('0,1,2,3,4', unread());
    });

    suite.test('日報頁：打開標第一頁，按下一頁才標第二頁', () => {
        const { ctx, unread, session } = setup(7);
        const host = dailyDispatchHostOf(() => ctx.session(), ctx);
        // 引擎替身沒有完整節點樹，只換掉畫面層，開頁與翻頁走真的程式
        const page = Object.assign(Object.create(DailyDispatchPage.prototype), { _host: host, _page: { show: () => undefined, render: () => undefined }, _newsPage: 0 }) as unknown as { openDaily(): void; _act(action: string): void };
        page.openDaily();
        assert.equals('3,4,5,6', unread());
        assert.isTrue(session.morningReport.read);
        page._act('news:1');
        assert.equals('6', unread());
        page._act('news:-1');
        assert.equals('6', unread());
    });

    suite.test('上一份晨報沒看（3 則未讀）不擋離線互動', () => {
        const { session } = setup(0);
        const raw = session as unknown as { offlineInteractionDue: (n: number, c?: { unreadMorningReport?: number }) => boolean };
        const seen: (number | undefined)[] = [];
        raw.offlineInteractionDue = (_n, c) => { seen.push(c?.unreadMorningReport); return false; };
        assert.equals(3, session.morningReport.items.length);
        session.runOfflineInteraction(Date.now());
        assert.equals('0', seen.join());
    });

    suite.test('日報紀要按知道了：今天的記成看過、下次不再收；舊日期的紀要不影響', () => {
        const d = new Date();
        const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const { session, capture, unread } = setup(2);
        session.fileSeasonDigest([buildDailyDigestNote(1, '2000-01-01'), buildDailyDigestNote(1, today)]);
        session.dismissSeasonDigest('daily-2000-01-01');
        assert.equals('0,1', unread());
        session.dismissSeasonDigest(`daily-${today}`);
        assert.equals('', unread());
        assert.isTrue(capture() === null);
    });

    return suite;
}
