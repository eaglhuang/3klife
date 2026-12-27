/** 大街頭上泡泡節點池：收掉還池重用；反覆 100 次節點數不增加；上限；重複還不進池兩次；失效節點不重用 */
import { TestSuite, assert } from './TestRunner';
import { LifeBubbleNodePool } from '../assets/scripts/ui/life/LifeBubbleNodePool';

interface FakeBubble { isValid: boolean; text: string; resets: number }

function makePool(max: number) {
    const made: FakeBubble[] = [];
    const pool = new LifeBubbleNodePool<FakeBubble>(
        () => { const n: FakeBubble = { isValid: true, text: '', resets: 0 }; made.push(n); return n; },
        max,
        (n) => { n.text = ''; n.resets++; },
    );
    return { pool, made };
}

export function createLifeStreetHeadBubblePool1227Suite(): TestSuite {
    const suite = new TestSuite('LifeStreetHeadBubblePool1227（頭上泡泡還池重用）');

    suite.test('反覆 100 次借還：建立數不增加，借出數歸零', () => {
        const { pool } = makePool(32);
        const first = pool.take()!;
        pool.give(first);
        const base = pool.stats().created;
        for (let i = 0; i < 100; i++) {
            const n = pool.take()!;
            n.text = `第${i}句話`;
            pool.give(n);
        }
        assert.equals(base, pool.stats().created, '建立數不應增加');
        assert.equals(0, pool.stats().inUse, '不應有借出中未還的');
        assert.equals(1, pool.stats().free, '閒置只留一個');
    });

    suite.test('還池時重設（字清空、重設次數 +1），重借到的是同一個節點', () => {
        const { pool } = makePool(32);
        const a = pool.take()!;
        a.text = '舊字';
        pool.give(a);
        assert.equals(1, a.resets, '還池要 reset 一次');
        const b = pool.take()!;
        assert.isTrue(a === b, '應重用同一節點');
        assert.equals('', b.text, '重用時字已清');
    });

    suite.test('借出上限：借滿回 null，還一個後又能借', () => {
        const { pool } = makePool(32);
        const held: FakeBubble[] = [];
        for (let i = 0; i < 32; i++) held.push(pool.take()!);
        assert.isTrue(pool.take() === null, '借滿不新建');
        assert.equals(32, pool.stats().created, '建立不超過上限');
        pool.give(held[0]);
        assert.isTrue(pool.take() !== null, '還一個後可再借');
    });

    suite.test('重複還同一節點只進池一次；未借出的還回 false', () => {
        const { pool, made } = makePool(4);
        const n = pool.take()!;
        assert.isTrue(pool.give(n), '第一次還成功');
        assert.isFalse(pool.give(n), '重複還不算');
        assert.equals(1, pool.stats().free, '閒置只有一個');
        pool.take();
        pool.take();
        assert.equals(2, made.length, '閒置那個借掉後，第二次借要新建');
        assert.isFalse(pool.give({ isValid: true, text: '', resets: 0 }), '不是池借出的不收');
    });

    suite.test('失效節點不重用：借到的一定有效', () => {
        const { pool, made } = makePool(4);
        const a = pool.take()!;
        pool.give(a);
        a.isValid = false;
        const b = pool.take()!;
        assert.isTrue(b !== a && b.isValid, '失效的略過，另建新的');
        assert.equals(2, made.length, '失效那個不再借出');
    });

    suite.test('lentNodes 與 drainFree：全部還掉、閒置清空', () => {
        const { pool } = makePool(8);
        const a = pool.take()!;
        pool.take();
        pool.give(a);
        assert.equals(1, pool.lentNodes().length, '借出中只剩一個');
        let disposed = 0;
        pool.drainFree(() => { disposed++; });
        assert.equals(1, disposed, '閒置那個被處理');
        assert.equals(0, pool.stats().free, '閒置清空');
    });

    return suite;
}
