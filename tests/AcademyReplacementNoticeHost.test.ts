/**
 * AcademyReplacementNoticeHost.test.ts — 學府先生告示宿主：開→關→佇列歸還、建立失敗不佔名額、收起時宿主關掉。
 *
 * 用真的 EventModalCoordinator（大廳彈窗佇列，純邏輯）與注入的替身宿主（不碰 cc 節點）。
 * T-A 開→關→佇列為空；T-B 建立失敗或畫面例外→佇列為空；T-C 收起時宿主 hide 被呼叫且不再顯示；
 * T-D 排隊中被收起、或被別的窗擋住時，收起後不會再冒出來。
 */
import { assert, TestSuite } from './TestRunner';
import { EventModalCoordinator } from '../assets/scripts/core/systems/EventModalCoordinator';
import {
    AcademyReplacementNoticeHost,
    type AcademyNoticeQueueJob,
    type AcademyNoticeSurface,
} from '../assets/scripts/ui/core/AcademyReplacementNoticeHost';
import type { AcademyReplacementNoticeView, NoticeButton } from '../assets/scripts/ui/core/AcademyReplacementNoticeModel';

class FakeSurface implements AcademyNoticeSurface {
    active = false;
    renders = 0;
    hides = 0;
    throwOnRender = false;
    render(_view: AcademyReplacementNoticeView, _press: (button: NoticeButton) => void): void {
        if (this.throwOnRender) throw new Error('畫面例外');
        this.renders++;
        this.active = true;
    }
    hide(): void {
        this.hides++;
        this.active = false;
    }
    isActive(): boolean {
        return this.active;
    }
}

/** 真的大廳彈窗佇列；blocked 模擬別的窗開著（佇列不往下走） */
function lobbyQueue(): { queue: EventModalCoordinator<AcademyNoticeQueueJob>; blocked: { on: boolean } } {
    const blocked = { on: false };
    const queue = new EventModalCoordinator<AcademyNoticeQueueJob>({
        jobFor: (_kind, payloads) => payloads[0],
        isBlocked: () => blocked.on,
    });
    return { queue, blocked };
}

async function flush(): Promise<void> {
    for (let i = 0; i < 6; i++) await Promise.resolve();
}

function viewOf(): AcademyReplacementNoticeView {
    return { departedTeacherId: 'G1', title: { key: 'k', fallback: '先生空位', params: {} }, cards: [], hint: null, bottomButtons: [] };
}

function hostWith(surface: AcademyNoticeSurface | (() => AcademyNoticeSurface), queue: EventModalCoordinator<AcademyNoticeQueueJob>, errors: unknown[] = []): AcademyReplacementNoticeHost {
    return new AcademyReplacementNoticeHost({
        mount: () => (typeof surface === 'function' ? surface() : surface),
        enqueue: (job) => queue.enqueue('story-card', null, job),
        onError: (error) => { errors.push(error); },
    });
}

export function createAcademyReplacementNoticeHostSuite(): TestSuite {
    const suite = new TestSuite('AcademyReplacementNoticeHost');

    suite.test('T-A 開→關→佇列為空（名額歸還，長度回到開啟前）', async () => {
        const { queue } = lobbyQueue();
        const surface = new FakeSurface();
        const host = hostWith(surface, queue);
        assert.isTrue(queue.isIdle(), '開啟前佇列應為空');
        host.show(viewOf(), () => undefined);
        await flush();
        assert.isFalse(queue.isIdle(), '開啟後佔一個名額');
        assert.equals(1, surface.renders);
        assert.isTrue(host.holding);
        host.hide();
        await flush();
        assert.isTrue(queue.isIdle(), '關閉後名額歸還');
        assert.isFalse(host.holding);
    });

    suite.test('T-B 建立宿主失敗→不跳、佇列為空、不佔名額', async () => {
        const { queue } = lobbyQueue();
        const errors: unknown[] = [];
        const host = hostWith(() => { throw new Error('建立失敗'); }, queue, errors);
        host.show(viewOf(), () => undefined);
        await flush();
        assert.isTrue(queue.isIdle(), '建立失敗不排隊');
        assert.isFalse(host.holding);
        assert.equals(1, errors.length);
    });

    suite.test('T-B2 畫面例外→名額歸還、宿主收起', async () => {
        const { queue } = lobbyQueue();
        const surface = new FakeSurface();
        surface.throwOnRender = true;
        const errors: unknown[] = [];
        const host = hostWith(surface, queue, errors);
        host.show(viewOf(), () => undefined);
        await flush();
        assert.isTrue(queue.isIdle(), '例外後佇列不被卡住');
        assert.isFalse(host.holding);
        assert.isTrue(surface.hides >= 1, '例外時宿主要收起');
        assert.isTrue(errors.length >= 1);
        // 之後還能正常再跳一次
        surface.throwOnRender = false;
        host.show(viewOf(), () => undefined);
        await flush();
        assert.equals(1, surface.renders);
        host.hide();
        await flush();
        assert.isTrue(queue.isIdle());
    });

    suite.test('T-C 收起時宿主 hide 被呼叫、不再顯示', async () => {
        const { queue } = lobbyQueue();
        const surface = new FakeSurface();
        const host = hostWith(surface, queue);
        host.show(viewOf(), () => undefined);
        await flush();
        assert.isTrue(surface.isActive());
        const before = surface.hides;
        host.hide();
        await flush();
        assert.isTrue(surface.hides > before, 'hide 必須被呼叫');
        assert.isFalse(surface.isActive(), '收起後宿主不可仍顯示');
    });

    suite.test('T-D 排隊中（被別的窗擋住）就收起：之後不會冒出來，名額也歸還', async () => {
        const { queue, blocked } = lobbyQueue();
        blocked.on = true;
        const surface = new FakeSurface();
        const host = hostWith(surface, queue);
        host.show(viewOf(), () => undefined);
        await flush();
        assert.equals(0, surface.renders, '被擋住時不上畫面');
        host.hide();
        blocked.on = false;
        queue.tick(0);
        await flush();
        assert.equals(0, surface.renders, '收起後輪到時不再上畫面');
        assert.isTrue(queue.isIdle(), '名額歸還');
    });

    suite.test('T-E 顯示中重複跳只更新內容、不重複排隊', async () => {
        const { queue } = lobbyQueue();
        const surface = new FakeSurface();
        const host = hostWith(surface, queue);
        host.show(viewOf(), () => undefined);
        await flush();
        host.show(viewOf(), () => undefined);
        await flush();
        assert.equals(2, surface.renders, '顯示中重畫一次');
        host.hide();
        await flush();
        assert.isTrue(queue.isIdle(), '只佔一個名額，收起即空');
    });

    return suite;
}
