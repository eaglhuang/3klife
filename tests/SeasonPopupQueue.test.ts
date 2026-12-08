import { TestSuite, assert } from './TestRunner';
import { SeasonPopupQueue, SeasonPopupItem, SEASON_POPUP_IDS } from '../assets/scripts/ui/core/SeasonPopupQueue';
import { SeasonEventPopupController } from '../assets/scripts/ui/core/SeasonEventPopupController';
import { SeasonChroniclePopupController } from '../assets/scripts/ui/core/SeasonChroniclePopupController';
import type { SeasonChronicleState } from '../assets/scripts/core/systems/SeasonChronicle';
import type { MentorHoldingsHostLike } from '../assets/scripts/ui/core/MentorHoldingsController';

/** 記錄開窗順序的假彈窗：open 時把 id 推進 log；回傳 result（預設 true） */
function fakeItem(log: string[], id: string, kind: 'read' | 'choice' = 'read', result = true): SeasonPopupItem {
    return { id, kind, open: () => { log.push(id); return result; } };
}

export function createSeasonPopupQueueSuite(): TestSuite {
    const suite = new TestSuite('SeasonPopupQueue');

    suite.test('依排入順序一次只開一張，前一張未收起不開下一張', () => {
        const q = new SeasonPopupQueue();
        const log: string[] = [];
        q.enqueue(fakeItem(log, 'report'));
        q.enqueue(fakeItem(log, 'news'));
        q.enqueue(fakeItem(log, 'chronicle', 'choice'));
        assert.equals('report', q.currentId());
        assert.equals(1, log.length);
        assert.equals(2, q.waitingIds().length);
    });

    suite.test('done 後才開下一張，直到佇列清空才閒置', () => {
        const q = new SeasonPopupQueue();
        const log: string[] = [];
        q.enqueue(fakeItem(log, 'report'));
        q.enqueue(fakeItem(log, 'news'));
        q.enqueue(fakeItem(log, 'event', 'choice'));
        assert.isTrue(q.done('report'));
        assert.equals('news', q.currentId());
        assert.isTrue(q.done('news'));
        assert.equals('event', q.currentId());
        assert.isTrue(q.done('event'));
        assert.isTrue(q.isIdle());
        assert.equals('report,news,event', log.join(','));
    });

    suite.test('open 回傳 false 的項目被略過，不卡住後面的彈窗', () => {
        const q = new SeasonPopupQueue();
        const log: string[] = [];
        q.enqueue(fakeItem(log, 'digest-only', 'read', false));
        q.enqueue(fakeItem(log, 'lineage', 'choice'));
        assert.equals('lineage', q.currentId());
        assert.equals('digest-only,lineage', log.join(','));
    });

    suite.test('同一 id 已在排隊或顯示中時忽略，不重複開', () => {
        const q = new SeasonPopupQueue();
        const log: string[] = [];
        assert.isTrue(q.enqueue(fakeItem(log, 'event', 'choice')));
        assert.isFalse(q.enqueue(fakeItem(log, 'event', 'choice')));
        q.enqueue(fakeItem(log, 'child'));
        assert.isFalse(q.enqueue(fakeItem(log, 'child')));
        assert.equals(1, q.waitingIds().length);
        q.done('event');
        q.done('child');
        assert.equals('event,child', log.join(','));
    });

    suite.test('顯示中再排入的項目等前一張收起才開，不遺失也不重疊', () => {
        const q = new SeasonPopupQueue();
        const log: string[] = [];
        q.enqueue(fakeItem(log, 'chronicle', 'choice'));
        q.enqueue(fakeItem(log, 'ceremony'));
        q.enqueue(fakeItem(log, 'jealousy', 'choice'));
        assert.equals('chronicle', q.currentId());
        q.done('chronicle');
        assert.equals('ceremony', q.currentId());
        q.done('ceremony');
        assert.equals('jealousy', q.currentId());
        assert.equals('chronicle,ceremony,jealousy', log.join(','));
    });

    suite.test('有選擇的彈窗不能被略過：done 對非顯示中的 id 無效', () => {
        const q = new SeasonPopupQueue();
        const log: string[] = [];
        q.enqueue(fakeItem(log, 'chronicle', 'choice'));
        q.enqueue(fakeItem(log, 'news'));
        assert.isFalse(q.done('news'));
        assert.isFalse(q.done('unknown'));
        assert.equals('chronicle', q.currentId());
        assert.equals<string | null>('choice', q.currentKind());
        assert.equals(1, log.length);
        assert.isTrue(q.done('chronicle'));
        assert.equals('news', q.currentId());
    });

    suite.test('open 內同步呼叫 done 不重入，後面的項目照常開', () => {
        const q = new SeasonPopupQueue();
        const log: string[] = [];
        q.enqueue({ id: 'instant', kind: 'read', open: () => { log.push('instant'); q.done('instant'); return true; } });
        q.enqueue(fakeItem(log, 'after'));
        q.enqueue(fakeItem(log, 'last'));
        assert.equals('after', q.currentId());
        assert.equals('instant,after', log.join(','));
        q.done('after');
        assert.equals('last', q.currentId());
        assert.equals('instant,after,last', log.join(','));
    });

    suite.test('開窗拋錯時放掉該張，後面的彈窗仍可排入並開啟', () => {
        const q = new SeasonPopupQueue();
        const log: string[] = [];
        assert.throws(() => q.enqueue({ id: 'broken', kind: 'read', open: () => { throw new Error('boom'); } }));
        assert.isTrue(q.isIdle());
        q.enqueue(fakeItem(log, 'next'));
        assert.equals('next', q.currentId());
    });

    suite.test('閒置時 currentKind 為 null，顯示中回傳該張的種類', () => {
        const q = new SeasonPopupQueue();
        const log: string[] = [];
        assert.equals<string | null>(null, q.currentKind());
        q.enqueue(fakeItem(log, 'event', 'choice'));
        assert.equals<string | null>('choice', q.currentKind());
        q.done('event');
        assert.equals<string | null>(null, q.currentKind());
    });

    suite.test('換季各層 id 互不相同，避免去重把兩張彈窗當成同一張', () => {
        const ids = Object.values(SEASON_POPUP_IDS);
        assert.equals(ids.length, new Set(ids).size);
    });

    suite.test('由忙轉閒時 onIdle 只觸發一次；尚未開過彈窗的空佇列不觸發', () => {
        let idle = 0;
        const q = new SeasonPopupQueue(() => { idle += 1; });
        assert.equals(0, idle);
        const log: string[] = [];
        q.enqueue(fakeItem(log, 'report'));
        q.enqueue(fakeItem(log, 'event', 'choice'));
        assert.equals(0, idle);
        q.done('report');
        q.done('event');
        assert.isTrue(q.isIdle());
        assert.equals(1, idle);
        // 之後沒有新彈窗，不再重複觸發
        q.done('event');
        assert.equals(1, idle);
    });

    suite.test('回歸：季報後事件與血統收尾，佇列閒置時沒有任何啟用中的遮擋節點', async () => {
        // 模擬 LobbyScene 的宿主：每張彈窗一個節點，收起時 controller 會把 active 設 false
        const hosts = { event: { node: { active: false } }, lineage: { node: { active: false } } };
        let idleCalls = 0;
        const activeBlockers = (): string[] => Object.entries(hosts).filter(([, h]) => h.node.active).map(([k]) => k);
        // 與 LobbyScene._settleSeasonPopupHosts 相同：閒置時收掉仍啟用的事件／血統宿主
        const q = new SeasonPopupQueue(() => {
            idleCalls += 1;
            for (const h of Object.values(hosts)) h.node.active = false;
        });
        let eventPending: { eventId: string; generalName: string } | null = { eventId: 'no-such-event', generalName: '甲' };
        let lineagePending = true;
        const eventCtrl = new SeasonEventPopupController<MentorHoldingsHostLike>({
            mountHost: async () => hosts.event as unknown as MentorHoldingsHostLike,
            apply: () => undefined,
            next: () => eventPending as never,
            resolve: async () => { eventPending = null; return { ok: true, line: '好' }; },
            toast: () => undefined,
            onClosed: () => { q.done('season-event'); },
        });
        await eventCtrl.mount();
        q.enqueue({ id: 'season-event', kind: 'choice', open: () => eventCtrl.tryOpen() });
        q.enqueue({ id: 'season-lineage', kind: 'choice', open: () => { hosts.lineage.node.active = lineagePending; return lineagePending; } });
        assert.equals('season-event', q.currentId());
        assert.isTrue(hosts.event.node.active);
        await eventCtrl.respond(0);
        assert.isFalse(hosts.event.node.active);
        assert.equals('season-lineage', q.currentId());
        lineagePending = false;
        q.done('season-lineage');
        assert.isTrue(q.isIdle());
        assert.equals(1, idleCalls);
        assert.equals('', activeBlockers().join(','));
    });

    suite.test('回歸：三國季報被遮擋收起時通知佇列放行，不會卡住後面的彈窗', async () => {
        const q = new SeasonPopupQueue();
        const log: string[] = [];
        const host = { node: { active: false } };
        let state = { season: 3, gossip: [], encounterId: null, encounterChoice: null } as unknown as SeasonChronicleState;
        let canOpen = true;
        const ctrl = new SeasonChroniclePopupController<MentorHoldingsHostLike>({
            mountHost: async () => host as unknown as MentorHoldingsHostLike,
            apply: () => undefined,
            state: () => state,
            archive: () => [],
            seasonLabel: () => '第 1 年春',
            markRead: () => undefined,
            resolve: async () => ({ ok: true } as never),
            toast: () => undefined,
            canOpen: () => canOpen,
            onClosed: () => { q.done('season-chronicle'); },
        } as never);
        await ctrl.mount();
        q.enqueue({ id: 'season-chronicle', kind: 'choice', open: () => ctrl.open() });
        q.enqueue(fakeItem(log, 'season-jealousy'));
        assert.equals('season-chronicle', q.currentId());
        // 開場遮擋出現：窗被收起，佇列必須放行下一張
        canOpen = false;
        ctrl.refreshAvailability();
        assert.isFalse(host.node.active);
        assert.equals('season-jealousy', q.currentId());
        assert.equals('season-jealousy', log.join(','));
    });

    return suite;
}
