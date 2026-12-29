/**
 * NurtureHubModel.test.ts — 培育院據點頁的資料層：段落順序、鎖定、紅點、缺資料不顯示（PROG-2-12785）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildNurtureHubView, countPendingFate, nurtureHubActionOf, nurtureHubNews, type NurtureHubInput,
} from '../assets/scripts/ui/core/NurtureHubModel';
import { watchHubReturn } from '../assets/scripts/ui/core/NurtureHubReturn';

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

    suite.test('橫拿腳位在底欄上緣之上（底欄 64 css）', () => {
        const view = buildNurtureHubView(input(), 64);
        const limit = (375 - 64 - 12) / 375 + 1e-9;
        for (const section of view.sections) {
            for (const person of section.people ?? []) assert.isTrue(person.at.landscape.y <= limit, `${section.id}:${person.id}`);
        }
    });

    suite.test('有待開獎、修業、祭祖時狀態與紅點都有', () => {
        const view = buildNurtureHubView(input({ unveilCount: 1, academyTurn: 2, shrineReady: true }), 0);
        assert.isTrue(!!view.sections[0].entrances[0].status && !!view.sections[0].entrances[0].badge, 'nurture');
        assert.isTrue(!!view.sections[1].entrances[0].pips, 'academy pips');
        assert.isTrue(!!view.sections[2].entrances[0].badge, 'shrine');
        assert.equals('dot', nurtureHubNews(view, 0) ? 'dot' : 'none', 'news');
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

    suite.test('每段都有人物與一句話；段高一律 312，頂尾留白走 edge', () => {
        const view = buildNurtureHubView(input(), 0);
        // 同一時間只一句：有狀態條或鎖定說明的段不帶氣泡，其餘段一定有一句話
        for (const s of view.sections) assert.isTrue((s.people ?? []).some((p) => !!p.bubble) || !!s.gate || s.entrances.some((e) => !!e.status), s.id);
        const height = (i: number): number => Math.round(375 / view.sections[i].art.portrait.aspect);
        assert.equals('312,312,312', [height(0), height(1), height(5)].join());
        assert.equals(96, view.edge?.lead);
        assert.equals(96, view.edge?.tail);
        assert.equals(80, Math.round((view.sections[0].entrances[0].sign?.portrait.y ?? 0) * 312));
    });

    suite.test('開獎段道具是籤筒，背景是 mkt_match', () => {
        const view = buildNurtureHubView(input(), 0);
        assert.equals('mkt_match', view.sections[0].art.portrait.id);
        assert.equals('life/hub-link/hub_prop_lottery', view.sections[0].props?.[0]?.path);
    });

    suite.test('功能頁關掉才回培育院；中間空一下不算；什麼都沒開就放棄', () => {
        const watch = watchHubReturn();
        assert.equals('wait,wait,wait,wait,reopen', [watch.step(true, 0.2), watch.step(false, 0.2), watch.step(true, 0.2), watch.step(false, 0.4), watch.step(false, 0.2)].join());
        const none = watchHubReturn();
        assert.equals('wait,drop', [none.step(false, 4), none.step(false, 4)].join());
    });

    return suite;
}
