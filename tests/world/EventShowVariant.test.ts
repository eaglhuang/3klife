import { TestSuite, assert } from '../TestRunner';
import { pickVariant } from '../../assets/scripts/core/world/EventShowVariant';

export function createEventShowVariantSuite(): TestSuite {
    const suite = new TestSuite('EventShowVariant');

    suite.test('同一事件 id 每次挑到同一句（固定編號）', () => {
        const a = pickVariant('evt_1201_price', 3);
        for (let i = 0; i < 20; i++) assert.equals(a, pickVariant('evt_1201_price', 3));
    });

    suite.test('結果落在 0 到 count-1 之間', () => {
        for (let i = 0; i < 200; i++) {
            const v = pickVariant(`ev${i}`, 3);
            assert.isTrue(v >= 0 && v <= 2, `越界 ${v}`);
        }
    });

    suite.test('不同事件大致分散到各句，不會全挑同一句', () => {
        const hit = [0, 0, 0];
        for (let i = 0; i < 300; i++) hit[pickVariant(`season3_evt_${i}`, 3)]++;
        for (const c of hit) assert.isTrue(c > 60, `分布過於集中 ${hit.join(',')}`);
    });

    suite.test('只有一句或句數無效時固定為 0', () => {
        assert.equals(0, pickVariant('x', 1));
        assert.equals(0, pickVariant('x', 0));
        assert.equals(0, pickVariant('x', NaN));
    });

    return suite;
}
