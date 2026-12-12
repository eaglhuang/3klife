/**
 * 諸侯來訪 pending 純邏輯（PROG-2-11877，review17 高 1、2、中 4）：
 * 被擋立刻 resolve、重入共用同一個 Promise、逾時 resolve、首年丟棄、存量上限。
 */
import { assert, TestSuite } from './TestRunner';
import { LordVisitPending, LORD_VISIT_MAX_PENDING, LORD_VISIT_WAIT_TIMEOUT_SECONDS } from '../assets/scripts/ui/core/LordVisitPending';

interface Harness {
    pending: LordVisitPending<string>;
    state: { firstYear: boolean; blocked: boolean; canPresent: boolean; added: number };
    presented: string[][];
    timers: { fn: () => void; seconds: number; cancelled: boolean }[];
}

function make(): Harness {
    const state = { firstYear: false, blocked: false, canPresent: true, added: 1 };
    const presented: string[][] = [];
    const timers: Harness['timers'] = [];
    const pending = new LordVisitPending<string>({
        isFirstYear: () => state.firstYear,
        isBlocked: () => state.blocked,
        canPresent: () => state.canPresent,
        present: (reports) => { presented.push([...reports]); return state.added; },
        schedule: (fn, seconds) => {
            const t = { fn, seconds, cancelled: false };
            timers.push(t);
            return () => { t.cancelled = true; };
        },
    });
    return { pending, state, presented, timers };
}

async function resolvedSoon(p: Promise<void>): Promise<boolean> {
    let done = false;
    void p.then(() => { done = true; });
    await new Promise((r) => setTimeout(r, 0));
    return done;
}

export function createLordVisitPendingSuite(): TestSuite {
    const suite = new TestSuite('LordVisitPending (諸侯來訪 pending PROG-2-11877)');

    suite.test('沒有報告：立刻 resolve，不顯示', async () => {
        const h = make();
        assert.isTrue(await resolvedSoon(h.pending.showPending()));
        assert.equals(0, h.presented.length);
    });

    suite.test('有報告：交給流程顯示，等 settle 才 resolve，並排好安全逾時', async () => {
        const h = make();
        h.pending.push('a');
        const p = h.pending.showPending();
        assert.equals(1, h.presented.length);
        assert.equals(LORD_VISIT_WAIT_TIMEOUT_SECONDS, h.timers[0].seconds);
        assert.isFalse(await resolvedSoon(p), '玩家還沒處理，不能 resolve');
        h.pending.settle();
        assert.isTrue(await resolvedSoon(p));
        assert.isTrue(h.timers[0].cancelled, 'settle 取消逾時');
    });

    suite.test('被其他彈窗擋住：立刻 resolve，報告留到下一輪', async () => {
        const h = make();
        h.pending.push('a');
        h.state.blocked = true;
        assert.isTrue(await resolvedSoon(h.pending.showPending()));
        assert.equals(0, h.presented.length);
        assert.equals(1, h.pending.count);
        h.state.blocked = false;
        const p = h.pending.showPending();
        assert.equals(1, h.presented.length);
        h.pending.settle();
        assert.isTrue(await resolvedSoon(p));
    });

    suite.test('沒有面板可顯示：立刻 resolve，報告保留', async () => {
        const h = make();
        h.pending.push('a');
        h.state.canPresent = false;
        assert.isTrue(await resolvedSoon(h.pending.showPending()));
        assert.equals(1, h.pending.count);
    });

    suite.test('沒有事件牽涉玩家（present 回 0）：立刻 resolve', async () => {
        const h = make();
        h.pending.push('a');
        h.state.added = 0;
        assert.isTrue(await resolvedSoon(h.pending.showPending()));
        assert.isFalse(h.pending.waiting);
        assert.equals(0, h.pending.count);
    });

    suite.test('重入共用同一個 Promise，不會覆蓋前一個等待者；一次 settle 兩邊都結束', async () => {
        const h = make();
        h.pending.push('a');
        const p1 = h.pending.showPending();
        h.pending.push('b');
        const p2 = h.pending.showPending();
        assert.isTrue(p1 === p2, '同一個 Promise');
        assert.equals(1, h.presented.length, '不重複顯示');
        h.pending.settle();
        assert.isTrue(await resolvedSoon(p1));
        assert.isTrue(await resolvedSoon(p2));
    });

    suite.test('逾時：玩家一直沒處理，安全逾時到就 resolve，換季佇列不卡死', async () => {
        const h = make();
        h.pending.push('a');
        const p = h.pending.showPending();
        assert.isFalse(await resolvedSoon(p));
        h.timers[0].fn();
        assert.isTrue(await resolvedSoon(p));
        assert.isFalse(h.pending.waiting);
    });

    suite.test('新手首年：收到的報告丟棄，hasPending 為 false；第 2 年起正常存', async () => {
        const h = make();
        h.state.firstYear = true;
        h.pending.push('a');
        assert.equals(0, h.pending.count);
        assert.isFalse(h.pending.hasPending());
        h.state.firstYear = false;
        h.pending.push('b');
        assert.isTrue(h.pending.hasPending());
    });

    suite.test('存量有上限：超過丟最舊的', () => {
        const h = make();
        for (let i = 0; i < LORD_VISIT_MAX_PENDING + 3; i++) h.pending.push(`r${i}`);
        assert.equals(LORD_VISIT_MAX_PENDING, h.pending.count);
        h.pending.showPending();
        assert.equals(`r3`, h.presented[0][0]);
    });

    return suite;
}
