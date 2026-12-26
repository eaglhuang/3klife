// @spec-source → 事件彈窗統一佇列（feat/event-modal-1224）
/**
 * EventModalQueue.test.ts — 全域事件彈窗佇列與文字縮字。
 *
 * 驗證：一次一則、優先序、同季成果合併、不跨季合併、顯示中不被改寫、縮字下限 16 css px。
 * Unity 對照：EditMode Test，只驗純邏輯。
 */
import { assert, TestSuite } from './TestRunner';
import {
    EVENT_MODAL_MIN_FONT_PX,
    EventModalQueue,
    fitTextToBox,
    type EventModalKind,
} from '../assets/scripts/core/systems/EventModalQueue';

export function createEventModalQueueSuite(): TestSuite {
    const suite = new TestSuite('EventModalQueue（全域事件彈窗佇列）');

    suite.test('一次只顯示一則：顯示中 next() 回傳 null，done() 後才出下一則', () => {
        const queue = new EventModalQueue<string>();
        queue.enqueue('reward', null, 'a');
        queue.enqueue('reward', null, 'b');
        assert.equals('a', queue.next()?.payloads[0] ?? '');
        assert.isTrue(queue.next() === null, '顯示中不應再出一則');
        queue.done();
        assert.equals('b', queue.next()?.payloads[0] ?? '');
    });

    suite.test('優先序：季報 → 成果 → 領獎 → 季事件，不論加入先後', () => {
        const queue = new EventModalQueue<string>();
        const order: EventModalKind[] = ['season-event', 'reward', 'domestic-outcome', 'season-popup'];
        for (const kind of order) queue.enqueue(kind, 3, kind);
        const shown: string[] = [];
        for (let entry = queue.next(); entry; entry = queue.next()) {
            shown.push(entry.kind);
            queue.done();
        }
        assert.equals(JSON.stringify(['season-popup', 'domestic-outcome', 'reward', 'season-event']), JSON.stringify(shown));
    });

    suite.test('同一季的成果類合併成一張（排隊中）', () => {
        const queue = new EventModalQueue<string>();
        assert.equals('queued', queue.enqueue('domestic-outcome', 5, 'farm-1'));
        assert.equals('merged', queue.enqueue('domestic-outcome', 5, 'farm-2'));
        assert.equals('merged', queue.enqueue('domestic-outcome', 5, 'farm-3'));
        assert.equals(1, queue.pendingCount());
        const entry = queue.next();
        assert.equals(3, entry?.payloads.length ?? 0);
        assert.equals('farm-2', entry?.payloads[1] ?? '');
    });

    suite.test('不同季的成果不合併', () => {
        const queue = new EventModalQueue<string>();
        queue.enqueue('domestic-outcome', 5, 'x');
        assert.equals('queued', queue.enqueue('domestic-outcome', 6, 'y'));
        assert.equals(2, queue.pendingCount());
    });

    suite.test('顯示中的成果不被後到的內容改寫（改成排新一則）', () => {
        const queue = new EventModalQueue<string>();
        queue.enqueue('domestic-outcome', 5, 'first');
        queue.next();
        assert.equals('queued', queue.enqueue('domestic-outcome', 5, 'late'));
        assert.equals(1, queue.current?.payloads.length ?? 0);
        queue.done();
        assert.equals('late', queue.next()?.payloads[0] ?? '');
    });

    suite.test('領獎與季事件不合併（FIFO，逐則顯示）', () => {
        const queue = new EventModalQueue<string>();
        assert.equals('queued', queue.enqueue('reward', 5, 'r1'));
        assert.equals('queued', queue.enqueue('reward', 5, 'r2'));
        assert.equals('queued', queue.enqueue('season-event', 5, 'e1'));
        assert.equals(3, queue.pendingCount());
    });

    suite.test('isIdle：空佇列且無顯示中才算閒置；done() 後不殘留', () => {
        const queue = new EventModalQueue<string>();
        assert.isTrue(queue.isIdle());
        queue.enqueue('reward', null, 'r');
        assert.isFalse(queue.isIdle());
        queue.next();
        assert.isFalse(queue.isIdle());
        queue.done();
        assert.isTrue(queue.isIdle());
    });

    suite.test('fitTextToBox：夠寬保留原字級，不縮', () => {
        const fit = fitTextToBox('跳過', 400, 24);
        assert.equals(24, fit.fontPx);
        assert.isFalse(fit.wrap);
    });

    suite.test('fitTextToBox：預留 1.5 倍字寬，超出就縮小', () => {
        // 10 個全形字 @24px 寬 240px，x1.5 = 360px；框寬 200 → 需縮
        const text = '一二三四五六七八九十';
        const fit = fitTextToBox(text, 200, 24);
        assert.isTrue(fit.fontPx < 24, '應縮字');
        assert.isTrue(fit.fontPx >= EVENT_MODAL_MIN_FONT_PX || fit.wrap, '不低於 16 或改換行');
    });

    suite.test('fitTextToBox：縮到 16 仍放不下就換行，字級不低於 16', () => {
        const fit = fitTextToBox('一二三四五六七八九十一二三四五六七八九十', 100, 24);
        assert.equals(EVENT_MODAL_MIN_FONT_PX, fit.fontPx);
        assert.isTrue(fit.wrap);
    });

    return suite;
}
