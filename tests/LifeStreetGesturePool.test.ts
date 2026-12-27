/** 大街頭上表情符號節點池：收掉還池重用；反覆 100 次節點數不增加；上限；還池時重設；讓出最早一個 */
import { TestSuite, assert } from './TestRunner';
import { LifeBubbleNodePool } from '../assets/scripts/ui/life/LifeBubbleNodePool';

interface FakeGesture { isValid: boolean; scale: number; opacity: number; painted: string; active: boolean; parent: string | null; resets: number }

function makePool(max: number) {
    const made: FakeGesture[] = [];
    const pool = new LifeBubbleNodePool<FakeGesture>(
        () => { const n: FakeGesture = { isValid: true, scale: 1, opacity: 255, painted: '', active: true, parent: null, resets: 0 }; made.push(n); return n; },
        max,
        (n) => { n.scale = 1; n.opacity = 255; n.painted = ''; n.active = false; n.parent = null; n.resets++; },
    );
    return { pool, made };
}

export function createLifeStreetGesturePoolSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetGesturePool（頭上表情符號還池重用）');

    suite.test('反覆 100 次借還表情：建立數不增加，借出數歸零', () => {
        const { pool } = makePool(16);
        const first = pool.take()!;
        pool.give(first);
        const base = pool.stats().created;
        for (let i = 0; i < 100; i++) {
            const n = pool.take()!;
            n.painted = `heart${i}`;
            n.scale = 3;
            n.opacity = 40;
            pool.give(n);
        }
        assert.equals(base, pool.stats().created, '建立數不應增加');
        assert.equals(0, pool.stats().inUse, '不應有借出中未還的');
    });

    suite.test('還池時重設（畫的圖、大小、透明度、父層、可見都回預設），重借到同一節點', () => {
        const { pool } = makePool(16);
        const a = pool.take()!;
        a.painted = 'anger';
        a.scale = 2;
        a.opacity = 80;
        a.parent = 'actor';
        pool.give(a);
        assert.equals(1, a.resets, '還池要 reset 一次');
        assert.equals('', a.painted, '畫的圖已清');
        assert.equals(1, a.scale, '大小回預設');
        assert.equals(255, a.opacity, '透明度回預設');
        assert.equals(null, a.parent, '已離開武將節點');
        const b = pool.take()!;
        assert.isTrue(a === b, '應重用同一節點');
    });

    suite.test('同時借出上限 16：借滿回 null，還一個後又能借，建立數不超過上限', () => {
        const { pool } = makePool(16);
        const held: FakeGesture[] = [];
        for (let i = 0; i < 16; i++) held.push(pool.take()!);
        assert.isTrue(pool.take() === null, '借滿不新建');
        assert.equals(16, pool.stats().created, '建立不超過上限');
        pool.give(held[0]);
        assert.isTrue(pool.take() !== null, '還一個後可再借');
    });

    suite.test('借滿時收掉最早一個再讓出：節點仍不超過上限', () => {
        const { pool, made } = makePool(4);
        const held: FakeGesture[] = [];
        for (let i = 0; i < 4; i++) held.push(pool.take()!);
        pool.give(held[0]);
        const again = pool.take()!;
        assert.isTrue(again === held[0], '讓出的是最早那一個節點');
        assert.equals(4, made.length, '不因讓出多建');
    });

    suite.test('重複還同一節點不進池兩次', () => {
        const { pool } = makePool(4);
        const n = pool.take()!;
        assert.isTrue(pool.give(n), '第一次還成功');
        assert.isFalse(pool.give(n), '重複還不算');
        assert.equals(1, pool.stats().free, '閒置只有一個');
    });

    suite.test('離開大街：閒置節點全部銷毀（drainFree），之後借新的', () => {
        const { pool } = makePool(16);
        const a = pool.take()!;
        const b = pool.take()!;
        pool.give(a);
        pool.give(b);
        let destroyed = 0;
        pool.drainFree((n) => { n.isValid = false; destroyed++; });
        assert.equals(2, destroyed, '閒置兩個都銷毀');
        assert.equals(0, pool.stats().free, '池已清空');
        pool.take();
        assert.equals(3, pool.stats().created, '清空後才新建');
    });

    return suite;
}
