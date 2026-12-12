import { TestSuite, assert } from './TestRunner';
import { buildGranaryRows } from '../assets/scripts/ui/life/LifeGranaryModel';

export function createLifeGranaryModelSuite(): TestSuite {
    const suite = new TestSuite('LifeGranaryModel (PROG-2-11945)');
    suite.test('空間夠：最多可換＝持有量', () => {
        const [r] = buildGranaryRows([{ goodId: 'g', itemId: 'i', count: 5, rate: 10 }], 0, 1000);
        assert.equals(5, r.maxCount);
    });
    suite.test('空間不足：依剩餘空間無條件捨去；滿倉為 0', () => {
        const line = { goodId: 'g', itemId: 'i', count: 5, rate: 10 };
        assert.equals(2, buildGranaryRows([line], 980, 1000)[0].maxCount);
        assert.equals(0, buildGranaryRows([line], 1000, 1000)[0].maxCount);
    });
    return suite;
}
