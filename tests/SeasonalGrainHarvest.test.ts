/**
 * SeasonalGrainHarvest — 季節收成與食材換糧退回率測試（PROG-2-11177）
 *
 * 驗證：收成表讀取（缺欄、負數、非整數即拒絕）、季序對應（發薪時季序已推進，收成屬於剛結束那一季）、
 * 收成量查表，以及食材換糧在品目沒有 grainValue 時退回 foodToGrainRatePerUnit。
 */
import { assert, TestSuite } from './TestRunner';
import {
    endedSeasonOf,
    harvestGrainOf,
    parseSeasonalHarvestTable,
} from '../assets/scripts/core/economy/SeasonalGrainHarvest';
import {
    DEFAULT_LIFE_GOODS,
    resolveFoodDispositions,
    type LifeGood,
} from '../assets/scripts/core/economy/LifeProductStock';

export function createSeasonalGrainHarvestSuite(): TestSuite {
    const suite = new TestSuite('SeasonalGrainHarvest (季節收成 PROG-2-11177)');

    suite.test('收成表：四季齊全的非負整數才接受，缺漏、負數、小數皆拒絕', () => {
        const ok = parseSeasonalHarvestTable({ spring: 25, summer: 35, autumn: 80, winter: 10 });
        assert.equals(80, ok?.autumn ?? -1);
        assert.equals(null, parseSeasonalHarvestTable({ spring: 25, summer: 35, autumn: 80 }));
        assert.equals(null, parseSeasonalHarvestTable({ spring: 25, summer: 35, autumn: -1, winter: 10 }));
        assert.equals(null, parseSeasonalHarvestTable({ spring: 25, summer: 35, autumn: 80.5, winter: 10 }));
        assert.equals(null, parseSeasonalHarvestTable(null));
    });

    suite.test('季序：發薪時季序已推進，收成歸屬剛結束的那一季（春→冬循環）', () => {
        assert.equals(4, endedSeasonOf(1)); // 冬季結束後推進到春
        assert.equals(1, endedSeasonOf(2)); // 春結束
        assert.equals(2, endedSeasonOf(3)); // 夏結束
        assert.equals(3, endedSeasonOf(4)); // 秋結束
    });

    suite.test('收成量：依剛結束的季查表；季序不合法回傳 0（不入帳）', () => {
        const table = { spring: 25, summer: 35, autumn: 80, winter: 10 };
        assert.equals(80, harvestGrainOf(3, table));
        assert.equals(10, harvestGrainOf(4, table));
        assert.equals(0, harvestGrainOf(0, table));
        assert.equals(0, harvestGrainOf(5, table));
    });

    suite.test('食材換糧：品目有正整數 grainValue 時採用品目值；沒有時退回全域 fallback', () => {
        const cooking = resolveFoodDispositions([{ goodId: 'good_cooking_brew', count: 1 }], {}, undefined, undefined, undefined, 10);
        assert.equals(true, cooking.ok);
        if (cooking.ok) assert.equals(18, cooking.entries[0].grainRate);

        const zeroGood = { ...(DEFAULT_LIFE_GOODS.get('good_cooking_brew') as LifeGood), id: 'good_zero_food', grainValue: 0 } as LifeGood;
        const goods = new Map<string, LifeGood>([['good_zero_food', zeroGood]]);
        const fallback = resolveFoodDispositions([{ goodId: 'good_zero_food', count: 1 }], {}, undefined, goods, undefined, 10);
        assert.equals(true, fallback.ok);
        if (fallback.ok) assert.equals(10, fallback.entries[0].grainRate);
    });

    return suite;
}
