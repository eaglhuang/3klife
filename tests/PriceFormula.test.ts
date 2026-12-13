/**
 * PriceFormula 測試（包23 M2 P23-E04，PROG-2-10616）
 *
 * 驗證：係數區間 clamp、產地／非產地對比、戰中與戰後遞減、天災食材、豐收、
 * 確定性小波動（同種子同結果）、係數設定檢查。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/PriceFormula.test.ts
 * 不註冊進 tests/run-cli.ts（由 X-02 統一處理）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    PriceFormulaConfig,
    PriceGoodRef,
    computePrice,
    eventFactor,
    fluctuationFactor,
    parsePriceFormulaConfig,
    seededUnit,
    warFactor,
} from '../assets/scripts/core/economy/PriceFormula';
import rawConfig from '../assets/resources/data/price-formula.provisional.json';

const config: PriceFormulaConfig = parsePriceFormulaConfig(rawConfig);

const FOOD: PriceGoodRef = { id: 'good_test_food', category: 'food', basePrice: 100 };
const CRAFT: PriceGoodRef = { id: 'good_test_craft', category: 'craft', basePrice: 100 };
const ORIGIN_CITY = 'city_origin';
const OTHER_CITY = 'city_other';

export function createPriceFormulaSuite(): TestSuite {
    const suite = new TestSuite('PriceFormula (包23 P23-E04 物價公式 PROG-2-10616)');

    suite.test('設定：暫定檔可解析且標 provisional；缺欄位或 schema 錯誤會丟錯', () => {
        assert.isTrue(config.provisional);
        assert.equals('price-formula.v1', config.schema);
        assert.throws(() => parsePriceFormulaConfig({ ...rawConfig, schema: 'x' }));
        assert.throws(() => parsePriceFormulaConfig({ ...rawConfig, cityFactor: { origin: 0.85 } }));
        assert.throws(() => parsePriceFormulaConfig({ ...rawConfig, bounds: { ...rawConfig.bounds, war: { min: 2, max: 1.5 } } }));
    });

    suite.test('供需：比值超出區間會被 clamp 到 min／max', () => {
        const hi = computePrice({ good: CRAFT, cityId: OTHER_CITY, season: 10, originCityIds: [], supplyDemandRatio: 9 }, config);
        const lo = computePrice({ good: CRAFT, cityId: OTHER_CITY, season: 10, originCityIds: [], supplyDemandRatio: 0.01 }, config);
        assert.equals(config.supplyDemand.max, hi.factors.supplyDemand);
        assert.equals(config.supplyDemand.min, lo.factors.supplyDemand);
    });

    suite.test('城市：產地係數 0.85、非產地 1.25；產地價格低於非產地', () => {
        const origin = computePrice({ good: CRAFT, cityId: ORIGIN_CITY, season: 10, originCityIds: [ORIGIN_CITY] }, config);
        const other = computePrice({ good: CRAFT, cityId: OTHER_CITY, season: 10, originCityIds: [ORIGIN_CITY] }, config);
        assert.equals(config.cityFactor.origin, origin.factors.city);
        assert.equals(config.cityFactor.nonOrigin, other.factors.city);
        assert.isTrue(origin.price < other.price, `產地應較便宜：${origin.price} vs ${other.price}`);
    });

    suite.test('戰爭中：事件係數落在戰爭區間 [1.5, 2.0] 內', () => {
        const f = warFactor(config, 10, { warActive: true });
        assert.inRange(f, config.bounds.war.min, config.bounds.war.max);
        assert.isTrue(f > 1);
    });

    suite.test('戰後：從峰值線性遞減，第 decay 季回到 1，之後不再變動', () => {
        const ended = 20;
        const decay = config.war.postWarDecaySeasons;
        const values: number[] = [];
        for (let e = 0; e <= decay; e++) values.push(warFactor(config, ended + e, { warEndedSeason: ended }));
        assert.inRange(values[0], config.bounds.war.min, config.bounds.war.max);
        for (let i = 1; i < values.length; i++) {
            assert.isTrue(values[i] < values[i - 1], `第 ${i} 季應比前一季低`);
        }
        assert.equals(1, values[decay]);
        assert.equals(1, warFactor(config, ended + decay + 3, { warEndedSeason: ended }));
        assert.equals(1, warFactor(config, ended - 1, { warEndedSeason: ended }));
    });

    suite.test('天災：只作用於食材分類（food），非食材不受影響', () => {
        const food = eventFactor(config, 5, FOOD, { disasterActive: true });
        const craft = eventFactor(config, 5, CRAFT, { disasterActive: true });
        assert.equals(config.disaster.multiplier, food);
        assert.equals(1, craft);
        assert.inRange(food, config.bounds.disaster.min, config.bounds.disaster.max);
    });

    suite.test('豐收：變便宜，係數落在 [0.6, 0.8]', () => {
        const f = eventFactor(config, 5, FOOD, { harvestActive: true });
        assert.inRange(f, config.bounds.harvest.min, config.bounds.harvest.max);
        assert.isTrue(f < 1);
        const price = computePrice({ good: FOOD, cityId: OTHER_CITY, season: 5, originCityIds: [], events: { harvestActive: true } }, config);
        const normal = computePrice({ good: FOOD, cityId: OTHER_CITY, season: 5, originCityIds: [] }, config);
        assert.isTrue(price.price < normal.price);
    });

    suite.test('戰中＋天災食材：事件係數為兩者相乘', () => {
        const both = eventFactor(config, 5, FOOD, { warActive: true, disasterActive: true });
        const war = eventFactor(config, 5, FOOD, { warActive: true });
        const disaster = eventFactor(config, 5, FOOD, { disasterActive: true });
        assert.equals(war * disaster, both);
    });

    suite.test('小波動：同種子同結果；範圍在 ±amplitude 內；不同種子會有差異', () => {
        const a = fluctuationFactor(ORIGIN_CITY, 7, FOOD.id, config.fluctuation.amplitude);
        const b = fluctuationFactor(ORIGIN_CITY, 7, FOOD.id, config.fluctuation.amplitude);
        assert.equals(a, b);
        const amp = config.fluctuation.amplitude;
        const seen = new Set<number>();
        for (let s = 0; s < 40; s++) {
            const f = fluctuationFactor(ORIGIN_CITY, s, FOOD.id, amp);
            assert.inRange(f, 1 - amp - 1e-12, 1 + amp + 1e-12);
            seen.add(f);
        }
        assert.isTrue(seen.size > 1, '不同季應產生不同波動');
        const u = seededUnit('x');
        assert.inRange(u, 0, 0.999999999);
    });

    suite.test('主公式：同輸入兩次結果完全相同，價格為整數且最低 1', () => {
        const q = { good: FOOD, cityId: OTHER_CITY, season: 9, originCityIds: [ORIGIN_CITY], events: { warActive: true } };
        const p1 = computePrice(q, config);
        const p2 = computePrice(q, config);
        assert.equals(p1.price, p2.price);
        assert.equals(Math.round(p1.price), p1.price);
        const zero = computePrice({ good: { id: 'g0', category: 'craft', basePrice: 0 }, cityId: OTHER_CITY, season: 1, originCityIds: [] }, config);
        assert.equals(1, zero.price);
    });

    suite.test('主公式：戰後與天災可疊加，價格高於只有單一事件', () => {
        const base = { good: FOOD, cityId: OTHER_CITY, season: 22, originCityIds: [] };
        const warOnly = computePrice({ ...base, events: { warEndedSeason: 20 } }, config);
        const both = computePrice({ ...base, events: { warEndedSeason: 20, disasterActive: true } }, config);
        assert.isTrue(both.price > warOnly.price);
    });

    return suite;
}

// 獨立執行入口：印出每案結果，全部通過 exit 0
if (require.main === module) {
    createPriceFormulaSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                const mark = r.passed ? 'PASS' : 'FAIL';
                console.log(`[${mark}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}
