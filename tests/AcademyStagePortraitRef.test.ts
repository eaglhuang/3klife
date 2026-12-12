/**
 * AcademyStagePortraitRef.test.ts
 *
 * 學府舞台頭像快取的引用計數：快取時 addRef，換圖或銷毀時 decRef（避免貼圖被釋放後變黑塊）
 */
import { TestSuite, assert } from './TestRunner';

class FakeFrame {
    public refs = 0;
    public addRef(): void { this.refs++; }
    public decRef(): void { this.refs--; }
}

export function createAcademyStagePortraitRefSuite(): TestSuite {
    const suite = new TestSuite('AcademyStage portrait refcount');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { swapHeldRef } = require('../assets/scripts/ui/core/AcademyStagePanel');

    suite.test('快取新圖時 addRef', () => {
        const a = new FakeFrame();
        const held = swapHeldRef(null, a);
        assert.equals(1, a.refs, '快取後引用 1');
        assert.equals(a, held, '回傳新持有者');
    });
    suite.test('換圖時新圖 +1、舊圖 -1', () => {
        const a = new FakeFrame();
        const b = new FakeFrame();
        let held = swapHeldRef(null, a);
        held = swapHeldRef(held, b);
        assert.equals(0, a.refs, '舊圖放掉');
        assert.equals(1, b.refs, '新圖持有');
    });
    suite.test('同一張重複換不會多算也不會誤放', () => {
        const a = new FakeFrame();
        let held = swapHeldRef(null, a);
        held = swapHeldRef(held, a);
        assert.equals(1, a.refs, '仍只持有一次');
    });
    suite.test('銷毀（換成 null）時 decRef 並清空', () => {
        const a = new FakeFrame();
        const held = swapHeldRef(swapHeldRef(null, a), null);
        assert.equals(0, a.refs, '銷毀後引用歸零');
        assert.equals(null, held, '快取清空');
    });
    return suite;
}
