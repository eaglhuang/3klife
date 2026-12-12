/**
 * GrainExchangeTable — 成品換糧草季節兌換表測試（前綴 GRAINEX）
 *
 * 驗證：兌換表解析（缺檔、schema 不符、壞列略過）、依季取值、季序對應、
 * resolveFoodDispositions 優先採用兌換表、表無值時沿用舊公式，以及真實資料檔的關鍵數值。
 */
import { assert, TestSuite } from './TestRunner';
import {
    grainExchangeRateOf,
    grainExchangeSeasonOf,
    parseGrainExchangeTable,
} from '../assets/scripts/core/economy/GrainExchangeTable';
import { resolveFoodDispositions } from '../assets/scripts/core/economy/LifeProductStock';
import grainExchangeData from '../assets/resources/data/grain-exchange.provisional.json';

const FAKE_TABLE = {
    schema: 'grain-exchange.v1',
    provisional: true,
    items: [
        { goodId: 'good_a', grainBySeason: { spring: 10, summer: 9, autumn: 8, winter: 12 } },
        { goodId: 'good_bad', grainBySeason: { spring: 10, summer: 9, autumn: -1, winter: 12 } },
        { grainBySeason: { spring: 1, summer: 1, autumn: 1, winter: 1 } },
        { goodId: 'good_short', grainBySeason: { spring: 5 } },
    ],
};

export function createGrainExchangeTableSuite(): TestSuite {
    const suite = new TestSuite('GrainExchangeTable (成品換糧草季節兌換表 GRAINEX)');

    suite.test('解析：缺檔、schema 不符或 items 非陣列回傳 null', () => {
        assert.equals(null, parseGrainExchangeTable(undefined));
        assert.equals(null, parseGrainExchangeTable(null));
        assert.equals(null, parseGrainExchangeTable({ ...FAKE_TABLE, schema: 'grain-exchange.v0' }));
        assert.equals(null, parseGrainExchangeTable({ schema: 'grain-exchange.v1', items: 'x' }));
    });

    suite.test('解析：壞列（缺 goodId、負數、缺季）略過，合法列保留', () => {
        const table = parseGrainExchangeTable(FAKE_TABLE);
        assert.isTrue(table !== null);
        if (!table) return;
        assert.equals(10, grainExchangeRateOf(table, 'good_a', 'spring') ?? -1);
        assert.equals(undefined, grainExchangeRateOf(table, 'good_bad', 'autumn'));
        assert.equals(undefined, grainExchangeRateOf(table, 'good_short', 'spring'));
        assert.equals(1, table.byGoodId.size);
    });

    suite.test('取值：依季名取對應數量；表為空或成品不在表內回傳 undefined', () => {
        const table = parseGrainExchangeTable(FAKE_TABLE);
        assert.equals(12, grainExchangeRateOf(table, 'good_a', 'winter') ?? -1);
        assert.equals(8, grainExchangeRateOf(table, 'good_a', 'autumn') ?? -1);
        assert.equals(undefined, grainExchangeRateOf(table, 'good_missing', 'spring'));
        assert.equals(undefined, grainExchangeRateOf(null, 'good_a', 'spring'));
        assert.equals(undefined, grainExchangeRateOf(undefined, 'good_a', 'spring'));
    });

    suite.test('季序：剛結束的季 1～4 對應春夏秋冬，界外回傳 undefined', () => {
        assert.equals('spring', grainExchangeSeasonOf(1));
        assert.equals('summer', grainExchangeSeasonOf(2));
        assert.equals('autumn', grainExchangeSeasonOf(3));
        assert.equals('winter', grainExchangeSeasonOf(4));
        assert.equals(undefined, grainExchangeSeasonOf(0));
        assert.equals(undefined, grainExchangeSeasonOf(5));
    });

    suite.test('真實資料檔：可解析，烹飪成品冬季 22、夏季 16（已含季節倍率）', () => {
        const table = parseGrainExchangeTable(grainExchangeData);
        assert.isTrue(table !== null);
        assert.equals(22, grainExchangeRateOf(table, 'good_cooking_brew', 'winter') ?? -1);
        assert.equals(16, grainExchangeRateOf(table, 'good_cooking_brew', 'summer') ?? -1);
    });

    suite.test('換糧：表有值時以表值取代舊公式；表無值時沿用 grainValue', () => {
        const table = parseGrainExchangeTable(FAKE_TABLE);
        const rateOf = (goodId: string) => grainExchangeRateOf(table, goodId, 'winter');
        // good_cooking_brew 不在假表內 → 沿用 grainValue（18）
        const fallback = resolveFoodDispositions([{ goodId: 'good_cooking_brew', count: 2 }], {}, undefined, undefined, undefined, undefined, rateOf);
        assert.isTrue(fallback.ok);
        if (fallback.ok) assert.equals(18, fallback.entries[0].grainRate);
        // 回呼給值時採用回呼值，不論 grainValue
        const overridden = resolveFoodDispositions([{ goodId: 'good_cooking_brew', count: 2 }], {}, undefined, undefined, undefined, undefined, (goodId) =>
            goodId === 'good_cooking_brew' ? 22 : rateOf(goodId));
        assert.isTrue(overridden.ok);
        if (overridden.ok) {
            assert.equals(22, overridden.entries[0].grainRate);
            assert.equals(2, overridden.entries[0].count);
        }
    });

    suite.test('換糧：未傳兌換回呼時行為與舊公式一致', () => {
        const legacy = resolveFoodDispositions([{ goodId: 'good_cooking_brew', count: 1 }]);
        const withNoTable = resolveFoodDispositions([{ goodId: 'good_cooking_brew', count: 1 }], {}, undefined, undefined, undefined, undefined, () => undefined);
        assert.isTrue(legacy.ok && withNoTable.ok);
        if (legacy.ok && withNoTable.ok) assert.equals(legacy.entries[0].grainRate, withNoTable.entries[0].grainRate);
    });

    return suite;
}
