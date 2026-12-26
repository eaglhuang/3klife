/**
 * SeasonWrapHandoff.test.ts — 換季合一頁第二段：各系統交件、頁面列、大廳排隊與收下
 */
import { seasonWrapOf, seasonWrapEntries, type SeasonWrapSettle } from '../assets/scripts/core/systems/SeasonWrapFill';
import { buildSeasonWrapRows } from '../assets/scripts/core/systems/SeasonWrapPageModel';
import { LobbySeasonWrap, seasonWrapSettleOf, type LobbySeasonWrapPorts } from '../assets/scripts/ui/scenes/lobby/LobbySeasonWrap';
import { TestSuite, assert } from './TestRunner';

const settle = (season: number, extra: Partial<SeasonWrapSettle> = {}): SeasonWrapSettle =>
    ({ season, year: 1, yearChanged: false, income: { gold: 100, grain: 50, troops: 0 }, ...extra });

function harness(enabled: boolean) {
    const session = {};
    const log: string[] = [];
    let view: Parameters<LobbySeasonWrapPorts['mount']>[0] | null = null;
    let busy = false;
    let retry: (() => void) | null = null;
    const wrap = new LobbySeasonWrap({
        session: () => session,
        hold: (open) => { if (busy) retry = open; return busy; },
        seasonLabel: () => '第1年春',
        mount: (next) => { view = next; log.push('mount'); return { destroy: () => log.push('destroy') }; },
        openDecision: (d) => log.push(`decision:${d}`),
    }, enabled);
    return {
        wrap, session, log,
        press: () => view!.onAccept(),
        decide: () => view!.onDecision('redFace'),
        setBusy: (on: boolean) => { busy = on; },
        flush: () => retry?.(),
    };
}

export function createSeasonWrapHandoffSuite(): TestSuite {
    const suite = new TestSuite('SeasonWrapHandoff (換季合一頁交件)');

    suite.test('缺的系統不交件，金額只列大於 0 的', () => {
        assert.equals(0, seasonWrapEntries({ season: 1, year: 1, yearChanged: false }).length);
        const [income] = seasonWrapEntries(settle(1));
        assert.equals('{"gold":100,"grain":50}', JSON.stringify(income.money));
    });

    suite.test('換季結果轉成交件資料：換年、糧草、季報、年度', () => {
        const got = seasonWrapSettleOf({
            advance: { previous: { currentYear: 1 }, current: { totalSeasonsElapsed: 4, currentYear: 2 } },
            seasonIncome: { gold: 5, food: 6, troops: 7 },
            quarterlyReports: [{}],
            yearReport: { deaths: 1, retirementCandidates: 2, unwedNames: ['甲'] },
        }, { arrears: ['欠薪 甲'] });
        assert.isTrue(got.yearChanged && got.chronicle === true && got.income?.grain === 6);
        const sources = seasonWrapEntries(got).map((e) => e.source).join();
        assert.equals('income,salary,chronicle,yearReport', sources);
    });

    suite.test('頁面列：合計在最上、區段照順序、展開才有細節', () => {
        const items = seasonWrapEntries(settle(1, { headlines: ['大事'], arrears: ['欠薪'] })).map((e) => ({ ...e, id: `1:${e.source}:${e.key}` }));
        const closed = buildSeasonWrapRows(items, new Set());
        assert.equals('黃金 +{0}', closed[0].text.zhTW);
        assert.equals('money,people,world', closed.map((r) => r.kind === 'header' ? r.section : '').filter(Boolean).join());
        const open = buildSeasonWrapRows(items, new Set(['1:news:news']));
        assert.equals(closed.length + 1, open.length);
    });

    suite.test('開關關著：不收件、不開頁、內政卡照舊', () => {
        const h = harness(false);
        assert.isTrue(!h.wrap.takeDomestic([{ label: '農', resourceLabel: '糧', amount: 1 }]));
        h.wrap.collect(settle(1));
        assert.isTrue(!h.wrap.show());
        assert.isTrue(seasonWrapOf(h.session).current === null && h.log.length === 0);
    });

    suite.test('收下後才接後面的窗，重載再呼叫不重開', () => {
        const h = harness(true);
        h.wrap.takeDomestic([{ label: '農', resourceLabel: '糧', amount: 1 }]);
        h.wrap.collect(settle(1));
        assert.isTrue(seasonWrapOf(h.session).current!.items.some((i) => i.source === 'domestic'));
        let after = 0;
        assert.isTrue(h.wrap.show(() => { after++; }));
        assert.isTrue(h.wrap.isOpen && after === 0);
        h.press();
        assert.equals(1, after);
        assert.isTrue(!h.wrap.showing && !h.wrap.show());
        assert.equals('mount,destroy', h.log.join());
    });

    suite.test('有別的窗時排隊，輪到才開；快轉兩季併成一頁', () => {
        const h = harness(true);
        h.wrap.collect(settle(1));
        h.wrap.collect(settle(2));
        assert.equals(2, seasonWrapOf(h.session).current!.items.length);
        h.setBusy(true);
        assert.isTrue(h.wrap.show() && h.wrap.showing && !h.wrap.isOpen);
        h.setBusy(false);
        h.flush();
        assert.isTrue(h.wrap.isOpen);
    });

    suite.test('場景離開只收畫面，清單留著，下次補開；待決列先收下再開原窗', () => {
        const h = harness(true);
        h.wrap.collect(settle(1, { redFacePending: true }));
        h.wrap.show();
        h.wrap.dispose();
        assert.isTrue(seasonWrapOf(h.session).canOpen);
        assert.isTrue(h.wrap.show());
        h.decide();
        assert.isTrue(!seasonWrapOf(h.session).canOpen);
        assert.equals('decision:redFace', h.log[h.log.length - 1]);
    });

    return suite;
}
