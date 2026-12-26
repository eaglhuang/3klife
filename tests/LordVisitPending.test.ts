/**
 * 諸侯來訪 pending 純邏輯（PROG-2-11877，review17 高 1、2、中 4）：
 * 被擋立刻 resolve、重入共用同一個 Promise、逾時 resolve、首年只存不顯示、宿主重建不丟。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { LordVisitPending, LORD_VISIT_WAIT_TIMEOUT_SECONDS } from '../assets/scripts/ui/core/LordVisitPending';
import { dropChosenLordEvent, dropSupersededLordReports, lordVisitStoreOf, toPendingLordReport } from '../assets/scripts/ui/core/LordVisitStore';
import type { WorldStageEvent } from '../assets/scripts/core/systems/WorldStageTypes';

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

    suite.test('新手首年：收到的報告留著、不顯示；第 2 年起才顯示', async () => {
        const h = make();
        h.state.firstYear = true;
        h.pending.push('a');
        assert.equals(1, h.pending.count);
        assert.isFalse(h.pending.hasPending());
        assert.isTrue(await resolvedSoon(h.pending.showPending()));
        assert.equals(0, h.presented.length);
        h.state.firstYear = false;
        assert.isTrue(h.pending.hasPending());
        h.pending.showPending();
        assert.equals('a', h.presented[0].join());
    });

    suite.test('存量沒有上限：六份都在、順序不變', () => {
        const h = make();
        for (let i = 0; i < 6; i++) h.pending.push(`r${i}`);
        assert.equals(6, h.pending.count);
        h.pending.showPending();
        assert.equals('r0,r1,r2,r3,r4,r5', h.presented[0].join());
    });

    suite.test('宿主重建：沒選完的再交一次，已選的不重播；不同局分開', () => {
        const event = (id: string, involvesPlayer = true) => ({ id, involvesPlayer }) as unknown as WorldStageEvent;
        const report = toPendingLordReport({ season: 3, events: [event('e1'), event('x', false), event('e2')] })!;
        assert.equals('e1,e2', report.events.map((e) => e.id).join());
        assert.isTrue(toPendingLordReport({ season: 3, events: [event('x', false)] }) === null);
        const store = lordVisitStoreOf('clan-a');
        const host = () => new LordVisitPending({ store: () => lordVisitStoreOf('clan-a'), isFirstYear: () => false, isBlocked: () => false, canPresent: () => true, present: () => 2, schedule: () => () => undefined });
        const first = host();
        first.push(report);
        first.showPending();
        assert.isFalse(first.hasPending());
        dropChosenLordEvent(store, 'e1');
        const rebuilt = host();
        assert.isTrue(rebuilt.hasPending());
        assert.equals('e2', store[0].events.map((e) => e.id).join());
        assert.equals(0, lordVisitStoreOf('clan-b').length);
        dropChosenLordEvent(store, 'e2');
        assert.equals(0, store.length);
        assert.isFalse(host().hasPending());
    });

    suite.test('退回舊進度重推：同季與之後的舊待抉擇作廢，之前的留著', () => {
        const at = (season: number) => ({ season, events: [] as WorldStageEvent[] });
        const store = [at(2), at(3), at(4)];
        dropSupersededLordReports(store, 3);
        assert.equals('2', store.map((r) => r.season).join());
    });

    suite.test('接線：大廳給模組層暫存，宿主收季報存進去、選完刪掉', () => {
        const read = (file: string) => fs.readFileSync(path.join(__dirname, '../assets/scripts/ui', file), 'utf8');
        assert.isTrue(read('scenes/LobbyScene.ts').includes('pendingStore: () => lordVisitStoreOf(services().session.clanUuid)'));
        const host = read('components/LordInteractionHost.ts');
        assert.isTrue(host.includes('dropChosenLordEvent(store(), eventId)'));
        assert.isTrue(host.includes('binding.pendingStore ??'));
    });

    return suite;
}
