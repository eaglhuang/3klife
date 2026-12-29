/**
 * LifeBubbleOneAtATime.test.ts — 街上大對白一區一次一個（純邏輯）
 * 鎖住：矩形重疊判定（邊碰邊不算重疊）、排隊取下一則時跳過仍與畫面上對白重疊的、取最先排的那則、
 * 沒有可出的就回 -1（不丟掉，留在佇列）。
 */
import { assert, TestSuite } from './TestRunner';
import { BubbleClearWaiters, bigBubbleBusy, bubbleRectHitsAny, dropQueuedBubbles, isLiveBubble, liveBusyRects, pickNextFreeBubble } from '../assets/scripts/ui/life/cocos/LifeHeadBubble';
import type { BubbleRect } from '../assets/scripts/ui/life/LifeBubblePlace';

export function createLifeBubbleOneAtATimeSuite(): TestSuite {
    const suite = new TestSuite('LifeBubbleOneAtATime (街上大對白一區一次一個)');

    suite.test('矩形判定：重疊為真；只是邊碰邊或分開為假；沒有框為假', () => {
        const a: BubbleRect = { x: 0, y: 0, w: 10, h: 10 };
        assert.isTrue(bubbleRectHitsAny(a, [{ x: 5, y: 5, w: 10, h: 10 }]));
        assert.isFalse(bubbleRectHitsAny(a, [{ x: 10, y: 0, w: 10, h: 10 }]));
        assert.isFalse(bubbleRectHitsAny(a, [{ x: 50, y: 50, w: 4, h: 4 }]));
        assert.isFalse(bubbleRectHitsAny(a, []));
    });

    suite.test('排隊：跳過仍與畫面上對白重疊的，取最先排的能出的那則', () => {
        const busy: BubbleRect[] = [{ x: 0, y: 0, w: 100, h: 40 }];
        const queue = [
            { rect: { x: 10, y: 10, w: 50, h: 20 }, alive: true },   // 與對白重疊，先跳過
            { rect: { x: 300, y: 0, w: 50, h: 20 }, alive: true },   // 不重疊，這則出
            { rect: { x: 400, y: 0, w: 50, h: 20 }, alive: true },
        ];
        assert.equals(1, pickNextFreeBubble(queue, busy));
    });

    suite.test('排隊：全部都還被擋住就回 -1（留在佇列，不丟）；已失效的不出', () => {
        const busy: BubbleRect[] = [{ x: 0, y: 0, w: 100, h: 40 }];
        assert.equals(-1, pickNextFreeBubble([{ rect: { x: 10, y: 10, w: 5, h: 5 }, alive: true }], busy));
        assert.equals(-1, pickNextFreeBubble([{ rect: { x: 300, y: 0, w: 5, h: 5 }, alive: false }], busy));
        assert.equals(-1, pickNextFreeBubble([], busy));
    });

    suite.test('失效的泡泡不算數：節點已銷毀或被關掉，就不擋住後面的浮字（不會永遠不出）', () => {
        assert.isFalse(isLiveBubble({ isValid: false, activeInHierarchy: true }));
        assert.isFalse(isLiveBubble({ isValid: true, activeInHierarchy: false }));
        assert.isTrue(isLiveBubble({ isValid: true, activeInHierarchy: true }));
        assert.isFalse(bigBubbleBusy([{ box: { isValid: false, activeInHierarchy: true } }], [{ anchor: { isValid: false } }]));
        assert.isTrue(bigBubbleBusy([{ box: { isValid: true, activeInHierarchy: true } }], []));
        assert.isTrue(bigBubbleBusy([], [{ anchor: { isValid: true } }]));
    });

    suite.test('排隊清除：同 key 或同 anchor 的排隊項都拿掉，其他留著', () => {
        const a = { id: 'A' };
        const b = { id: 'B' };
        const q = [
            { key: 'k1', anchor: a },
            { key: 'k2', anchor: a },
            { key: 'k3', anchor: b },
        ];
        assert.lengthEquals(2, dropQueuedBubbles(q, { key: 'k1' }));
        assert.lengthEquals(1, dropQueuedBubbles(q, { anchor: a }));
        assert.lengthEquals(3, dropQueuedBubbles(q, { key: 'none' }));
    });

    suite.test('同 key 重新顯示：自己的舊框不擋自己（忽略 exceptKey）', () => {
        const entries = [
            { key: 'a', box: { isValid: true, activeInHierarchy: true }, rect: { x: 0, y: 0, w: 10, h: 10 } },
            { key: 'b', box: { isValid: true, activeInHierarchy: true }, rect: { x: 50, y: 0, w: 10, h: 10 } },
            { key: 'c', box: { isValid: false, activeInHierarchy: true }, rect: { x: 90, y: 0, w: 10, h: 10 } },
        ];
        assert.lengthEquals(1, liveBusyRects(entries, 'a'));
        assert.lengthEquals(2, liveBusyRects(entries));
    });

    suite.test('等待中離開：timer 清掉、浮字不冒、不拋錯', () => {
        const timers: { fn: () => void; alive: boolean }[] = [];
        const w = new BubbleClearWaiters((fn) => timers.push({ fn, alive: true }) - 1, (t) => { timers[t as number].alive = false; });
        let shown = 0;
        w.add(() => { shown++; }, 4000);
        w.cancel();
        assert.isFalse(timers[0].alive);
        timers[0].fn();   // 就算 timer 仍被叫到也不能冒字
        w.flush();
        assert.equals(0, shown);
    });

    suite.test('等待：收完叫一次；之後 timer 到點不再叫第二次', () => {
        const timers: (() => void)[] = [];
        const w = new BubbleClearWaiters((fn) => timers.push(fn) - 1, () => undefined);
        let shown = 0;
        w.add(() => { shown++; }, 4000);
        w.flush();
        timers[0]();
        assert.equals(1, shown);
    });

    return suite;
}
