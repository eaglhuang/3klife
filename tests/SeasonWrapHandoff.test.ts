/**
 * SeasonWrapHandoff.test.ts — 換季合一頁第二段：各系統交件、頁面列、大廳排隊與收下
 */
import { seasonWrapOf, seasonWrapEntries, type SeasonWrapSettle } from '../assets/scripts/core/systems/SeasonWrapFill';
import { buildSeasonWrapSheet, seasonWrapBoxes } from '../assets/scripts/core/systems/SeasonWrapPageModel';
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
        file: () => undefined,
        mount: (next) => { view = next; log.push('mount'); return { destroy: () => log.push('destroy') }; },
    }, enabled);
    return {
        wrap, session, log,
        press: () => view!.onAccept(),
        state: () => view!.state,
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
        assert.equals('income,salary,chronicle,yearReport,yearReport,yearReport', sources);
    });

    suite.test('頁面：數字牌、亮點、年度 ± 列、欠薪預設展開且排最前', () => {
        const items = seasonWrapEntries(settle(1, {
            headlines: ['大事'], arrears: ['欠薪甲', '欠薪乙'], sheet: ['民心'],
            highlights: [{ kind: 'recruit', generalId: 'g1', name: '甲' }],
            hall: { succeeded: 1, settled: 1, cards: [{ missionId: 'm', generalId: 'g1', generalName: '甲', title: '巡邏', gains: { gold: 3, grain: 0, silver: 0 } }] },
            annual: { deaths: 1, retirementCandidates: 0, defense: { outcome: 'victory', moraleDelta: 5, populationLost: 2 } },
        })).map((e) => ({ ...e, id: `1:${e.source}:${e.key}` }));
        const sheet = buildSeasonWrapSheet(items, new Set());
        assert.equals('gold,silver,grain,troops', sheet.tiles.map((t) => t.name).join());
        assert.equals(103, sheet.tiles[0].value);
        assert.equals('g1', sheet.highlights[0].generalId ?? '');
        assert.equals(',+5,-2,-1', sheet.annual.map((r) => r.value).join());
        assert.equals('people,battle,world', sheet.groups.map((g) => g.id).join());
        assert.equals('true,false,false', sheet.groups.map((g) => g.expanded).join());
        assert.equals('3', sheet.groups[0].title.args[0]);
        const toggled = buildSeasonWrapSheet(items, new Set(['people', 'world']));
        assert.equals('false,false,true', toggled.groups.map((g) => g.expanded).join());
    });

    suite.test('直版按鈕滿寬在底；橫版兩欄、按鈕右下；都在內容區內', () => {
        for (const [w, h] of [[720, 1300], [1400, 560]]) {
            const b = seasonWrapBoxes(w, h, 2);
            for (const box of [b.left, b.right, b.button]) {
                if (!box) continue;
                assert.isTrue(Math.abs(box.x) + box.w / 2 <= w / 2 + 0.01 && Math.abs(box.y) + box.h / 2 <= h / 2 + 0.01);
            }
            assert.equals(112, b.button.h);
            if (h > w) assert.isTrue(b.right === null && b.button.w === w);
            else assert.isTrue(b.right !== null && b.button.x > 0 && b.button.y < 0);
        }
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

    suite.test('場景離開只收畫面，清單與展開狀態留著，下次補開；收下後清掉', () => {
        const h = harness(true);
        h.wrap.collect(settle(1));
        h.wrap.show();
        h.state().toggled.add('world');
        h.wrap.dispose();
        assert.isTrue(seasonWrapOf(h.session).canOpen);
        assert.isTrue(h.wrap.show());
        assert.isTrue(h.state().toggled.has('world'));
        h.press();
        assert.isTrue(!seasonWrapOf(h.session).canOpen);
    });

    return suite;
}
