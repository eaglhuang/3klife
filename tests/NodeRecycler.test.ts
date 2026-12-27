/**
 * NodeRecycler.test.ts — 共用節點回收池
 *
 * 鎖住：同一 key 連播時節點建立數不再增加、超過上限丟最舊的、無效節點不重用、reset 在重用時呼叫、clear 全部銷毀。
 */
import { assert, TestSuite } from './TestRunner';
import { NodeRecycler, type RecyclableNode } from '../assets/scripts/core/systems/NodeRecycler';

class FakeNode implements RecyclableNode {
    public valid = true;
    public resets = 0;
    get isValid(): boolean { return this.valid; }
    destroy(): boolean { this.valid = false; return true; }
}

export function createNodeRecyclerSuite(): TestSuite {
    const suite = new TestSuite('NodeRecycler (共用節點回收池)');

    suite.test('同一特效連播多次後，節點建立數不再增加', () => {
        const pool = new NodeRecycler<FakeNode>(4);
        let made = 0;
        const factory = (): FakeNode => { made += 1; return new FakeNode(); };
        for (let i = 0; i < 10; i++) {
            const node = pool.acquire('ult-landing', factory);
            pool.release('ult-landing', node);
        }
        assert.equals(1, made, '連播 10 次只該建 1 組');
        assert.equals(1, pool.createdCount);
    });

    suite.test('空閒數超過上限時丟掉最舊的（destroy），最新的留著', () => {
        const pool = new NodeRecycler<FakeNode>(2);
        const nodes = [new FakeNode(), new FakeNode(), new FakeNode()];
        for (const n of nodes) pool.release('k', n);
        assert.equals(false, nodes[0].isValid, '最舊的要被銷毀');
        assert.equals(true, nodes[1].isValid);
        assert.equals(true, nodes[2].isValid);
        assert.equals(2, pool.freeCount('k'));
    });

    suite.test('已失效的節點不重用，改建新的；重用時呼叫 reset', () => {
        const pool = new NodeRecycler<FakeNode>(4);
        const dead = new FakeNode();
        pool.release('k', dead);
        dead.destroy();
        let made = 0;
        const fresh = pool.acquire('k', () => { made += 1; return new FakeNode(); });
        assert.equals(1, made, '失效節點不能拿來用');
        assert.equals(true, fresh.isValid);

        pool.release('k', fresh);
        const again = pool.acquire('k', () => new FakeNode(), (n) => { n.resets += 1; });
        assert.equals(fresh, again, '空閒的有效節點要重用');
        assert.equals(1, again.resets);
    });

    suite.test('clear 把所有空閒節點銷毀並清空', () => {
        const pool = new NodeRecycler<FakeNode>(4);
        const a = new FakeNode();
        const b = new FakeNode();
        pool.release('x', a);
        pool.release('y', b);
        pool.clear();
        assert.equals(false, a.isValid);
        assert.equals(false, b.isValid);
        assert.equals(0, pool.freeCount('x') + pool.freeCount('y'));
    });

    return suite;
}
