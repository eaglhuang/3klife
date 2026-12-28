/**
 * GranaryQuota — 糧倉每季額度：買糧、賣糧各自以糧的數量計、各自每季上限 120、換季歸零、讀檔不當機
 */
import { TestSuite, assert } from './TestRunner';
import {
    GRANARY_QUARTER_CAP,
    DEFAULT_GRANARY_QUOTA,
    normalizeGranaryQuota,
    granaryQuotaLeft,
    addGranaryQuota,
    planBankExchange,
    type GranaryQuota,
} from '../assets/scripts/core/economy/BankExchangeModel';

const RATE = 11;

export function createGranaryQuotaSuite(): TestSuite {
    const suite = new TestSuite('GranaryQuota（糧倉每季額度）');

    suite.test('a. 存檔再讀回額度不變', () => {
        const q: GranaryQuota = { season: 7, bought: 55, sold: 30 };
        const saved = JSON.parse(JSON.stringify(q)) as unknown;
        const back = normalizeGranaryQuota(saved);
        assert.equals(7, back.season);
        assert.equals(55, back.bought);
        assert.equals(30, back.sold);
    });

    suite.test('b. 換季後買、賣兩方向都歸零', () => {
        const q: GranaryQuota = { season: 3, bought: 120, sold: 90 };
        assert.equals(GRANARY_QUARTER_CAP, granaryQuotaLeft(q, 4, 'bought'));
        assert.equals(GRANARY_QUARTER_CAP, granaryQuotaLeft(q, 4, 'sold'));
        const next = addGranaryQuota(q, 4, 'sold', 10);
        assert.equals(4, next.season);
        assert.equals(0, next.bought);
        assert.equals(10, next.sold);
    });

    suite.test('c. 欄位缺漏或壞掉不當機，視為預設', () => {
        assert.equals(DEFAULT_GRANARY_QUOTA.season, normalizeGranaryQuota(undefined).season);
        const none = normalizeGranaryQuota(undefined);
        assert.equals(-1, none.season);
        assert.equals(0, none.bought);
        assert.equals(0, none.sold);
        assert.equals(-1, normalizeGranaryQuota(42).season);
        assert.equals(-1, normalizeGranaryQuota('bad').season);
        assert.equals(-1, normalizeGranaryQuota(null).season);
        const noSeason = normalizeGranaryQuota({ bought: 5, sold: 6 });
        assert.equals(-1, noSeason.season);
        assert.equals(5, noSeason.bought);
        const neg = normalizeGranaryQuota({ season: 2, bought: -10, sold: -1.5 });
        assert.equals(2, neg.season);
        assert.equals(0, neg.bought);
        assert.equals(0, neg.sold);
        const badType = normalizeGranaryQuota({ season: '2', bought: '9', sold: null });
        assert.equals(-1, badType.season);
        assert.equals(0, badType.bought);
        assert.equals(0, badType.sold);
    });

    suite.test('d. 同一季先買進 N 糧再賣出 N 糧，金淨變化不為正', () => {
        const season = 5;
        // 先買：付 10 金，得 110 糧（10 × 11）
        const buy = planBankExchange({ direction: 'goldToFood', amount: 10, gold: 100, food: 0, foodCap: 1000, grainPerGold: RATE });
        assert.isTrue(buy.ok);
        if (!buy.ok) return;
        const n = buy.foodDelta;
        let q = addGranaryQuota(DEFAULT_GRANARY_QUOTA, season, 'bought', n);
        // 再賣：付出同樣 N 糧
        const sell = planBankExchange({ direction: 'foodToGold', amount: n, gold: buy.gold, food: buy.food, foodCap: 1000, grainPerGold: RATE });
        assert.isTrue(sell.ok);
        if (!sell.ok) return;
        q = addGranaryQuota(q, season, 'sold', -sell.foodDelta);
        const goldNet = (buy.gold - 100) + (sell.gold - buy.gold);
        assert.isTrue(goldNet <= 0, `金淨變化不可為正，實得 ${goldNet}`);
        assert.equals(n, q.bought);
        assert.equals(n, q.sold);
    });

    suite.test('e. 買滿 120 後再買被拒，賣方向各自獨立', () => {
        const season = 9;
        let q: GranaryQuota = { season, bought: 0, sold: 0 };
        q = addGranaryQuota(q, season, 'bought', 120);
        assert.equals(0, granaryQuotaLeft(q, season, 'bought'));
        // 買方向已滿：任何正量都超過剩餘額度
        assert.isTrue(1 > granaryQuotaLeft(q, season, 'bought'));
        // 賣方向仍是 120
        assert.equals(GRANARY_QUARTER_CAP, granaryQuotaLeft(q, season, 'sold'));
        q = addGranaryQuota(q, season, 'sold', 100);
        assert.equals(20, granaryQuotaLeft(q, season, 'sold'));
        assert.equals(0, granaryQuotaLeft(q, season, 'bought'));
    });

    return suite;
}
