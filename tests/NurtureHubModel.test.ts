/**
 * NurtureHubModel.test.ts — 培育院據點頁的資料層：段落順序、鎖定、紅點、缺資料不顯示（PROG-2-12785）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildNurtureHubView, countPendingFate, nurtureHubActionOf, nurtureHubNews, type NurtureHubInput,
} from '../assets/scripts/ui/core/NurtureHubModel';

const input = (extra: Partial<NurtureHubInput> = {}): NurtureHubInput => ({
    unveilCount: 0, academyTurn: null, shrineReady: false, lockTitle: () => '', ...extra,
});

export function createNurtureHubModelSuite(): TestSuite {
    const suite = new TestSuite('NurtureHubModel (培育院據點頁)');

    suite.test('段落順序固定；敬請期待按了沒有功能', () => {
        const view = buildNurtureHubView(input(), 60);
        assert.equals('nurture,academy,shrine,relationGraph,supportCard,coming', view.sections.map((s) => s.id).join());
        assert.equals('nurture', nurtureHubActionOf('nurture'));
        assert.equals(null, nurtureHubActionOf('coming'));
        assert.isTrue(view.sections[5].entrances[0].inert === true);
        assert.equals(60, view.bottomBar);
    });

    suite.test('缺資料不顯示狀態與紅點', () => {
        const view = buildNurtureHubView(input(), 0);
        for (const section of view.sections.slice(0, 5)) {
            assert.isTrue(!section.entrances[0].status && !section.entrances[0].badge && !section.gate, section.id);
        }
        assert.equals(null, nurtureHubNews(view, 0));
    });

    suite.test('有資料時給狀態、紅點與本季週次格', () => {
        const view = buildNurtureHubView(input({ unveilCount: 2, academyTurn: 6, shrineReady: true }), 0);
        const [lottery, academy, shrine] = view.sections.map((s) => s.entrances[0]);
        assert.equals('{"kind":"count","value":2}', JSON.stringify(lottery.badge));
        assert.equals('{"now":2,"total":4}', JSON.stringify(academy.pips));
        assert.equals('dot', shrine.badge?.kind);
        const news = nurtureHubNews(view, 0);
        assert.equals('shrine', news?.target);
        assert.equals(1, news?.titles.length);
        assert.equals(null, nurtureHubNews(view, 2), '已經滑到就不再提示');
    });

    suite.test('官職不夠的段畫鎖、寫開放條件、不掛紅點', () => {
        const view = buildNurtureHubView(input({ shrineReady: true, lockTitle: (action) => (action === 'shrine' || action === 'supportCard' ? '縣府佐官' : '') }), 0);
        const shrine = view.sections[2];
        assert.equals('locked', shrine.gate?.kind);
        assert.isTrue(!shrine.entrances[0].badge);
        assert.isTrue(JSON.stringify(view.sections[4].gate).indexOf('縣府佐官') >= 0);
    });

    suite.test('待選宿命人數：已選、沒命格、已故都不算', () => {
        assert.equals(1, countPendingFate([{ fate: {} }, { fate: { choice: 'accept' } }, {}, { fate: {}, status: 'Dead' }]));
    });

    return suite;
}
