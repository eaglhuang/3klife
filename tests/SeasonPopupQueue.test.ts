// @spec-source → 新手缺口報告 2026-12-07 第 (1) 點第 2 項（換季彈窗疊在出征子選單上）
/**
 * SeasonPopupQueue.test.ts — 換季彈窗佇列：一次一則、固定順序、同種不重複、略過全部只清純資訊類。
 *
 * Unity 對照：EditMode Test，只驗純邏輯，不開 Scene。
 */
import { assert, TestSuite } from './TestRunner';
import {
    SEASON_POPUP_ORDER, SEASON_POPUP_SKIPPABLE, SeasonPopupQueue, type SeasonPopupKind,
} from '../assets/scripts/core/systems/SeasonPopupQueue';

export function createSeasonPopupQueueSuite(): TestSuite {
    const suite = new TestSuite('SeasonPopupQueue（換季彈窗統一佇列）');

    suite.test('固定順序：不論加入先後，依 季報→小報→事件→典禮 等順序出場', () => {
        const queue = new SeasonPopupQueue();
        for (const kind of ['ceremony', 'season-news', 'season-report', 'decision-event'] as SeasonPopupKind[]) queue.enqueue(kind);
        const shown: string[] = [];
        for (let entry = queue.next(); entry; entry = queue.next()) {
            shown.push(entry.kind);
            queue.done();
        }
        assert.equals(JSON.stringify(['season-report', 'season-news', 'decision-event', 'ceremony']), JSON.stringify(shown));
    });

    suite.test('一次只顯示一個：顯示中 next() 回傳 null，done() 後才出下一則', () => {
        const queue = new SeasonPopupQueue();
        queue.enqueue('season-report');
        queue.enqueue('season-news');
        const first = queue.next();
        assert.equals('season-report', first?.kind ?? '');
        assert.equals(null as unknown as string, queue.next() as unknown as string);
        assert.equals('season-report', queue.current?.kind ?? '');
        queue.done();
        assert.equals('season-news', queue.next()?.kind ?? '');
    });

    suite.test('同一種彈窗在排隊或顯示中不重複加入', () => {
        const queue = new SeasonPopupQueue();
        assert.isTrue(queue.enqueue('season-news'));
        assert.isFalse(queue.enqueue('season-news'), '排隊中重複');
        queue.next();
        assert.isFalse(queue.enqueue('season-news'), '顯示中重複');
        queue.done();
        assert.isTrue(queue.enqueue('season-news'), '收起後可再加入');
    });

    suite.test('略過全部只清純資訊類；決策事件、血統、吃醋、孩子成長保留', () => {
        const queue = new SeasonPopupQueue();
        for (const kind of SEASON_POPUP_ORDER) queue.enqueue(kind);
        queue.next(); // mission-stack 顯示中
        const result = queue.skipAll();
        assert.isTrue(result.closeCurrent, '顯示中的 mission-stack 是純資訊，應收起');
        assert.equals(JSON.stringify(['season-report', 'season-news', 'ceremony']), JSON.stringify(result.dropped));
        assert.equals(JSON.stringify(['decision-event', 'lineage', 'jealousy', 'child-growth']), JSON.stringify(queue.pendingKinds()));
    });

    suite.test('略過全部時顯示中的是需要選擇的彈窗：不收起，照常排完', () => {
        const queue = new SeasonPopupQueue();
        queue.enqueue('decision-event');
        assert.equals('decision-event', queue.next()?.kind ?? '');
        queue.enqueue('season-news');
        const result = queue.skipAll();
        assert.isFalse(result.closeCurrent);
        assert.equals(JSON.stringify(['season-news']), JSON.stringify(result.dropped));
        queue.done();
        assert.isTrue(queue.isIdle());
    });

    suite.test('可略過旗標表與規格一致：典禮與三類純資訊可略過，選擇類不可', () => {
        assert.isTrue(SEASON_POPUP_SKIPPABLE['mission-stack']);
        assert.isTrue(SEASON_POPUP_SKIPPABLE['season-report']);
        assert.isTrue(SEASON_POPUP_SKIPPABLE['season-news']);
        assert.isTrue(SEASON_POPUP_SKIPPABLE.ceremony);
        assert.isFalse(SEASON_POPUP_SKIPPABLE['decision-event']);
        assert.isFalse(SEASON_POPUP_SKIPPABLE.lineage);
        assert.isFalse(SEASON_POPUP_SKIPPABLE.jealousy);
        assert.isFalse(SEASON_POPUP_SKIPPABLE['child-growth']);
    });

    suite.test('空佇列：next() 回傳 null、isIdle 為真、skipAll 不出錯', () => {
        const queue = new SeasonPopupQueue();
        assert.isTrue(queue.isIdle());
        assert.equals(null as unknown as string, queue.next() as unknown as string);
        const result = queue.skipAll();
        assert.equals(0, result.dropped.length);
        assert.isFalse(result.closeCurrent);
    });

    return suite;
}
