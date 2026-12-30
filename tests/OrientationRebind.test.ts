/**
 * OrientationRebind.test.ts — 方向切換後畫面重建判斷與事件重綁（純邏輯，不依賴 cc）
 *
 * UIScreenPreviewHost 的 _watchOrientation 依賴 cc 與 OrientationManager，無法直接單測；
 * 這裡以假的方向管理器與假 host 模擬同一套訂閱流程，判斷本身呼叫 OrientationRegions 的純函式。
 */
import { assert, TestSuite } from './TestRunner';
import { needsOrientationRebuild, type Orientation } from '../assets/scripts/ui/core/OrientationRegions';

type ChangedInfo = { orientation: Orientation };
type Listener = (info: ChangedInfo) => void;

/** 假的方向管理器：on 回傳取消訂閱函式，emit 模擬方向改變 */
function makeFakeManager() {
    const listeners = new Set<Listener>();
    return {
        on(_event: 'changed', cb: Listener): () => void {
            listeners.add(cb);
            return () => { listeners.delete(cb); };
        },
        emit(orientation: Orientation): void {
            for (const cb of [...listeners]) cb({ orientation });
        },
        count(): number { return listeners.size; },
    };
}

/**
 * 假的 host：照 UIScreenPreviewHost 的順序運作——
 * 訂閱時若需要重建才處理；重建後設定 mounted 方向並觸發 onOrientationRebuilt。
 */
function makeFakeHost(hasPortraitVariant: boolean, initial: Orientation, manager: ReturnType<typeof makeFakeManager>) {
    const host = {
        mounted: initial as Orientation,
        hasPortraitVariant,
        rebuildCount: 0,
        rebuiltCallbackCount: 0,
        unsub: null as (() => void) | null,
        onOrientationRebuilt: null as ((orientation: Orientation) => void) | null,
        watch(): void {
            this.unsub?.();
            this.unsub = null;
            if (!this.hasPortraitVariant) return;
            this.unsub = manager.on('changed', (info) => {
                if (!needsOrientationRebuild(this.mounted, info.orientation, this.hasPortraitVariant)) return;
                this.rebuildCount++;
                this.mounted = info.orientation;
                this.rebuiltCallbackCount++;
                this.onOrientationRebuilt?.(info.orientation);
            });
        },
        destroy(): void {
            this.unsub?.();
            this.unsub = null;
        },
    };
    host.watch();
    return host;
}

export function createOrientationRebindSuite(): TestSuite {
    const suite = new TestSuite('OrientationRebind (方向切換重建判斷與事件重綁)');

    suite.test('無直屏變體：任何方向都不需要重建', () => {
        assert.isFalse(needsOrientationRebuild('landscape', 'portrait', false));
        assert.isFalse(needsOrientationRebuild('portrait', 'landscape', false));
        assert.isFalse(needsOrientationRebuild('landscape', 'landscape', false));
    });

    suite.test('方向相同：有變體也不重建', () => {
        assert.isFalse(needsOrientationRebuild('landscape', 'landscape', true));
        assert.isFalse(needsOrientationRebuild('portrait', 'portrait', true));
    });

    suite.test('方向改變且有直屏變體：才需要重建（兩個方向都算）', () => {
        assert.isTrue(needsOrientationRebuild('landscape', 'portrait', true));
        assert.isTrue(needsOrientationRebuild('portrait', 'landscape', true));
    });

    suite.test('無變體的畫面不訂閱方向事件；有變體才訂閱', () => {
        const noVariantMgr = makeFakeManager();
        makeFakeHost(false, 'landscape', noVariantMgr);
        assert.equals(0, noVariantMgr.count());

        const withVariantMgr = makeFakeManager();
        makeFakeHost(true, 'landscape', withVariantMgr);
        assert.equals(1, withVariantMgr.count());
    });

    suite.test('有變體：方向改變一次觸發一次重建與 onOrientationRebuilt；同方向廣播不重建', () => {
        const mgr = makeFakeManager();
        const host = makeFakeHost(true, 'landscape', mgr);
        const calls: Orientation[] = [];
        host.onOrientationRebuilt = (o) => calls.push(o);

        mgr.emit('landscape');
        assert.equals(0, host.rebuildCount);
        assert.equals(0, calls.length);

        mgr.emit('portrait');
        assert.equals(1, host.rebuildCount);
        assert.equals(1, calls.length);
        assert.equals('portrait', calls[0]);
        assert.equals('portrait', host.mounted);

        mgr.emit('portrait');
        assert.equals(1, host.rebuildCount);
        assert.equals(1, calls.length);

        mgr.emit('landscape');
        assert.equals(2, host.rebuildCount);
        assert.equals(2, calls.length);
        assert.equals('landscape', calls[1]);
    });

    suite.test('重綁：重新 watch 不會留下重複訂閱（同一事件只觸發一次）', () => {
        const mgr = makeFakeManager();
        const host = makeFakeHost(true, 'landscape', mgr);
        host.watch();
        host.watch();
        assert.equals(1, mgr.count());
        mgr.emit('portrait');
        assert.equals(1, host.rebuildCount);
    });

    suite.test('取消訂閱後不再觸發重建或回呼', () => {
        const mgr = makeFakeManager();
        const host = makeFakeHost(true, 'landscape', mgr);
        let calls = 0;
        host.onOrientationRebuilt = () => { calls++; };
        mgr.emit('portrait');
        assert.equals(1, calls);

        host.destroy();
        assert.equals(0, mgr.count());
        mgr.emit('landscape');
        mgr.emit('portrait');
        assert.equals(1, host.rebuildCount);
        assert.equals(1, calls);
    });

    return suite;
}
