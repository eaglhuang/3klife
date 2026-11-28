/**
 * GeneralPoolCycle.test.ts — 人物頁箭頭切換武將（PROG-2-1683）
 *
 * Unity 對照：carousel 上一張／下一張，首尾相接。
 */
import { assert, TestSuite } from './TestRunner';
import { canCyclePool, cycleNavPool, cyclePoolItem } from '../assets/scripts/core/systems/GeneralPoolCycle';

const pool = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

export function createGeneralPoolCycleSuite(): TestSuite {
    const suite = new TestSuite('GeneralPoolCycle (人物頁箭頭切換)');

    suite.test('下一位、上一位，首尾相接', () => {
        assert.equals('b', cyclePoolItem(pool, 'a', 1)?.id);
        assert.equals('a', cyclePoolItem(pool, 'c', 1)?.id);
        assert.equals('c', cyclePoolItem(pool, 'a', -1)?.id);
    });

    suite.test('找不到目前武將回第一位，空清單回 null', () => {
        assert.equals('a', cyclePoolItem(pool, 'x', 1)?.id);
        assert.equals(null, cyclePoolItem([], 'a', 1));
    });

    suite.test('我方名冊翻頁只在名冊內打轉，不會出現非我方武將（呂布）', () => {
        const allGenerals = [{ id: 'cao' }, { id: 'lubu' }, { id: 'liu' }, { id: 'zhang' }];
        const owned = [{ id: 'cao' }, { id: 'liu' }, { id: 'zhang' }];
        const seen = new Set<string>();
        let current = 'cao';
        for (let i = 0; i < 8; i++) {
            const next = cycleNavPool(owned, current, 1);
            assert.isTrue(next !== null);
            seen.add(next!.id);
            current = next!.id;
        }
        assert.isTrue(!seen.has('lubu'));
        assert.equals('liu', cycleNavPool(owned, 'cao', 1)?.id);
        assert.equals('zhang', cycleNavPool(owned, 'cao', -1)?.id);
        assert.isTrue(allGenerals.length > owned.length);
    });

    suite.test('清單只有 1 人或沒傳清單：不可翻、按鈕應隱藏', () => {
        assert.equals(false, canCyclePool([{ id: 'a' }]));
        assert.equals(false, canCyclePool([]));
        assert.equals(false, canCyclePool(null));
        assert.equals(false, canCyclePool(undefined));
        assert.equals(null, cycleNavPool([{ id: 'a' }], 'a', 1));
        assert.equals(null, cycleNavPool(null, 'a', 1));
        assert.equals(true, canCyclePool(pool));
    });

    suite.test('目前武將不在傳入清單內：不翻，避免跳回清單外', () => {
        assert.equals(null, cycleNavPool(pool, 'lubu', 1));
    });

    return suite;
}
