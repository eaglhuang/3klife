/**
 * DeferredMaterialRelease.test.ts — 棋盤材質延後一幀釋放（PROG-2-11311）
 */
import { TestSuite, assert } from './TestRunner';
import { scheduleDeferredMaterialRelease, type FrameEventSource } from '../assets/scripts/battle/shared/DeferredMaterialRelease';

const EVT = 'after-draw';

/** 可手動觸發的幀事件來源，模擬 director 的 EVENT_AFTER_DRAW。 */
function createFakeFrames(): FrameEventSource & { emitFrame(): void; listenerCount(): number } {
    const listeners: Array<() => void> = [];
    return {
        on(_type: string, cb: () => void) { listeners.push(cb); return undefined; },
        off(_type: string, cb: () => void) {
            const i = listeners.indexOf(cb);
            if (i >= 0) listeners.splice(i, 1);
            return undefined;
        },
        emitFrame() { listeners.slice().forEach((cb) => cb()); },
        listenerCount() { return listeners.length; },
    };
}

function createFakeMaterial() {
    return {
        destroyed: 0,
        isValid: true,
        destroy() { this.destroyed += 1; return true; },
    };
}

export function createDeferredMaterialReleaseSuite(): TestSuite {
    const suite = new TestSuite('DeferredMaterialRelease (棋盤材質延後一幀釋放)');

    suite.test('同幀不釋放：排程當幀與下一幀前材質仍未 destroy', () => {
        const frames = createFakeFrames();
        const m = createFakeMaterial();
        scheduleDeferredMaterialRelease([m], frames, EVT);
        assert.isTrue(m.destroyed === 0, '排程當幀不應立即釋放');
        frames.emitFrame();
        assert.isTrue(m.destroyed === 0, '本幀結束仍不應釋放（至少延後一幀）');
    });

    suite.test('延後一幀：下一個幀事件才 destroy，且只執行一次並移除監聽', () => {
        const frames = createFakeFrames();
        const a = createFakeMaterial();
        const b = createFakeMaterial();
        scheduleDeferredMaterialRelease([a, b], frames, EVT);
        frames.emitFrame();
        frames.emitFrame();
        assert.isTrue(a.destroyed === 1 && b.destroyed === 1, '下一幀應釋放全部材質');
        frames.emitFrame();
        assert.isTrue(a.destroyed === 1 && b.destroyed === 1, '釋放後不應重複 destroy');
        assert.isTrue(frames.listenerCount() === 0, '釋放後應移除幀監聽');
    });

    suite.test('空清單不註冊任何監聽', () => {
        const frames = createFakeFrames();
        scheduleDeferredMaterialRelease([], frames, EVT);
        assert.isTrue(frames.listenerCount() === 0);
    });

    suite.test('已失效材質不再 destroy；排程後的陣列變動不影響待釋放清單', () => {
        const frames = createFakeFrames();
        const dead = createFakeMaterial();
        dead.isValid = false;
        const live = createFakeMaterial();
        const list = [dead, live];
        scheduleDeferredMaterialRelease(list, frames, EVT);
        list.length = 0;
        frames.emitFrame();
        frames.emitFrame();
        assert.isTrue(dead.destroyed === 0, '已失效材質不應再 destroy');
        assert.isTrue(live.destroyed === 1, '排程後清空原陣列不應影響釋放');
    });

    return suite;
}
