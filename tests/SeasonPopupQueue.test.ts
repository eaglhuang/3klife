// @spec-source → 新手缺口報告 2026-12-07 第 (1) 點第 2 項（換季彈窗疊在出征子選單上）
/**
 * SeasonPopupQueue.test.ts — 換季彈窗佇列：一次一則、固定順序、同種不重複、略過全部只清純資訊類。
 *
 * Unity 對照：EditMode Test，只驗純邏輯，不開 Scene。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    SEASON_POPUP_ORDER, SEASON_POPUP_SKIPPABLE, SeasonPopupQueue, canOfferSkipAll, planSeasonFrontPopups, skipButtonNeedsRaise, type SeasonPopupKind,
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

    suite.test('略過全部只清純資訊類；諸侯來訪、決策事件、血統、吃醋、孩子成長保留', () => {
        const queue = new SeasonPopupQueue();
        for (const kind of SEASON_POPUP_ORDER) queue.enqueue(kind);
        queue.next(); // mission-stack 顯示中
        const result = queue.skipAll();
        assert.isTrue(result.closeCurrent, '顯示中的 mission-stack 是純資訊，應收起');
        assert.equals(JSON.stringify(['season-report', 'season-news', 'ceremony']), JSON.stringify(result.dropped));
        assert.equals(JSON.stringify(['lord-visit', 'decision-event', 'lineage', 'jealousy', 'child-growth']), JSON.stringify(queue.pendingKinds()));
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

    suite.test('接線決策：有任務回報疊就排 疊→季報→小報，沒有就只排季報→小報', () => {
        assert.equals(JSON.stringify(['mission-stack', 'season-report', 'season-news']), JSON.stringify(planSeasonFrontPopups({ showMissionStack: true })));
        assert.equals(JSON.stringify(['season-report', 'season-news']), JSON.stringify(planSeasonFrontPopups({ showMissionStack: false })));
    });

    suite.test('前段排好的佇列出場順序仍是 疊→季報→小報，且一次只一則', () => {
        const queue = new SeasonPopupQueue();
        for (const kind of planSeasonFrontPopups({ showMissionStack: true })) queue.enqueue(kind);
        const shown: string[] = [];
        for (let entry = queue.next(); entry; entry = queue.next()) {
            assert.equals(null as unknown as string, queue.next() as unknown as string);
            shown.push(entry.kind);
            queue.done();
        }
        assert.equals(JSON.stringify(['mission-stack', 'season-report', 'season-news']), JSON.stringify(shown));
    });

    suite.test('略過全部鈕：佇列（含顯示中）純資訊彈窗 2 則以上才露出，只剩一則或只有選擇類都不露出', () => {
        const queue = new SeasonPopupQueue();
        assert.isFalse(canOfferSkipAll(queue));
        queue.enqueue('season-report');
        assert.isFalse(canOfferSkipAll(queue));
        queue.enqueue('season-news');
        assert.isTrue(canOfferSkipAll(queue));
        queue.next();
        assert.equals(2, queue.skippableCount());
        assert.isTrue(canOfferSkipAll(queue));

        const choiceOnly = new SeasonPopupQueue();
        choiceOnly.enqueue('decision-event');
        choiceOnly.enqueue('lineage');
        assert.equals(0, choiceOnly.skippableCount());
        assert.isFalse(canOfferSkipAll(choiceOnly));
    });

    suite.test('略過全部：排隊中的純資訊清掉、選擇類保留；顯示中可略過時要求收起', () => {
        const queue = new SeasonPopupQueue();
        queue.enqueue('season-report');
        queue.enqueue('season-news');
        queue.enqueue('decision-event');
        const current = queue.next();
        assert.equals('season-report', current!.kind);
        const result = queue.skipAll();
        assert.equals(JSON.stringify(['season-news']), JSON.stringify(result.dropped));
        assert.isTrue(result.closeCurrent);
        queue.done();
        assert.equals(JSON.stringify(['decision-event']), JSON.stringify(queue.pendingKinds()));
        assert.isFalse(canOfferSkipAll(queue));
    });

    suite.test('略過全部鈕要在宿主最上層：後面還有彈窗節點就要拉回（實跑 C5 被季報遮罩蓋住）', () => {
        assert.isTrue(skipButtonNeedsRaise(50, 54), '按鈕後面接著 backdrop、季報、今日三事、提示：要拉');
        assert.isTrue(skipButtonNeedsRaise(0, 2));
        assert.isFalse(skipButtonNeedsRaise(53, 54), '已在最後一個：不再動，避免每次新增子節點都重排');
        assert.isFalse(skipButtonNeedsRaise(0, 0), '宿主沒有子節點：不動');
    });

    suite.test('略過全部鈕接線：彈窗開啟後與新增子節點時都會拉回最上層', () => {
        const root = path.resolve(__dirname, '..');
        const button = fs.readFileSync(path.join(root, 'assets/scripts/ui/components/SeasonPopupSkipButton.ts'), 'utf8');
        const lobby = fs.readFileSync(path.join(root, 'assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.isTrue(/host\.on\(Node\.EventType\.CHILD_ADDED, this\.raise, this\)/.test(button), '按鈕要監聽宿主新增子節點');
        assert.isTrue(/host\.off\(Node\.EventType\.CHILD_ADDED|_host\.off\(Node\.EventType\.CHILD_ADDED/.test(button), '銷毀時要解除監聽');
        assert.isTrue(/const stepDone = runStep\(entry\.kind\);[\s\S]{0,200}this\._seasonSkipButton\.raise\(\);/.test(lobby), '佇列每則彈窗開啟後要再拉回按鈕');
        assert.isTrue(/else this\._seasonSkipButton\.raise\(\)/.test(lobby), '季報 UIManager.open 完成後要再拉回按鈕');
    });

    suite.test('諸侯來訪排在小報之後、決策事件之前，且不可略過（PROG-2-11845）', () => {
        const queue = new SeasonPopupQueue();
        for (const kind of ['decision-event', 'lord-visit', 'season-news', 'season-report'] as SeasonPopupKind[]) queue.enqueue(kind);
        const shown: string[] = [];
        for (let e = queue.next(); e; e = queue.next()) { shown.push(e.kind); queue.done(); }
        assert.equals(JSON.stringify(['season-report', 'season-news', 'lord-visit', 'decision-event']), JSON.stringify(shown));
        const q2 = new SeasonPopupQueue();
        q2.enqueue('lord-visit');
        q2.enqueue('season-news');
        assert.equals(0, q2.skipAll().dropped.indexOf('lord-visit') + 1, '略過全部不清掉諸侯來訪');
    });

    suite.test('planSeasonFrontPopups：有待處理的諸侯來訪才排 lord-visit，排在最後', () => {
        assert.equals(JSON.stringify(['season-report', 'season-news']), JSON.stringify(planSeasonFrontPopups({ showMissionStack: false })));
        assert.equals(JSON.stringify(['mission-stack', 'season-report', 'season-news', 'lord-visit']), JSON.stringify(planSeasonFrontPopups({ showMissionStack: true, showLordVisit: true })));
    });

    suite.test('LobbyScene 接線：輪到 lord-visit 呼叫宿主 showPending，並用 hasPending 決定要不要排', () => {
        const lobby = fs.readFileSync(path.join(path.resolve(__dirname, '..'), 'assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.isTrue(/kind === 'lord-visit'[\s\S]{0,200}showPending\(\)/.test(lobby));
        assert.isTrue(/showLordVisit: this\._lordInteractionHost\?\.hasPending\(\) === true/.test(lobby));
    });

    return suite;
}
