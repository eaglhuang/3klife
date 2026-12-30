/**
 * GoldGrainRate 測試（包23 M2，PROG-2-10629）
 *
 * 驗證：戰爭中與戰後遞減使糧草變貴、天災變貴、豐收變便宜、小幅波動範圍與確定性、
 * 上下限 clamp、參數檢查。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/GoldGrainRate.test.ts
 * 不註冊進 tests/run-cli.ts（由 X-02 統一處理）。
 */
import { assert, TestSuite } from './TestRunner';
import { parsePriceFormulaConfig } from '../assets/scripts/core/economy/PriceFormula';
import {
    GoldGrainRateParams,
    GoldGrainRateQuote,
    computeGoldPerGrain,
    foodGrainRateFromQuote,
    parseGoldGrainRateParams,
} from '../assets/scripts/core/economy/GoldGrainRate';
import rawPriceConfig from '../assets/resources/data/price-formula.provisional.json';
import rawRateParams from '../assets/resources/data/gold-grain-rate.provisional.json';

const priceConfig = parsePriceFormulaConfig(rawPriceConfig);
const params: GoldGrainRateParams = parseGoldGrainRateParams(rawRateParams);
/** 關閉小幅波動，方便比較事件係數。 */
const noWobble: GoldGrainRateParams = { ...params, fluctuationAmplitude: 0 };
const SEASON = 10;

export function createGoldGrainRateSuite(): TestSuite {
    const suite = new TestSuite('GoldGrainRate (包23 黃金換糧草比率 PROG-2-10629)');

    suite.test('參數：暫定檔可解析且標 provisional；schema、上下限與基準錯誤會丟錯', () => {
        assert.isTrue(params.provisional);
        assert.equals('gold-grain-rate.v1', params.schema);
        assert.throws(() => parseGoldGrainRateParams({ ...rawRateParams, schema: 'x' }));
        assert.throws(() => parseGoldGrainRateParams({ ...rawRateParams, eventBounds: { min: 2, max: 1 } }));
        assert.throws(() => parseGoldGrainRateParams({ ...rawRateParams, normalGrainPerGold: { min: 15, max: 8 } }));
        assert.throws(() => parseGoldGrainRateParams({ ...rawRateParams, normalGrainPerGold: { min: 0, max: 8 } }));
        assert.throws(() => parseGoldGrainRateParams({ ...rawRateParams, baseGoldPerGrain: 0 }));
        assert.throws(() => parseGoldGrainRateParams({ ...rawRateParams, grainCategory: '' }));
    });

    suite.test('天災：糧草變貴，比率高於平時', () => {
        const normal = computeGoldPerGrain({ season: SEASON }, priceConfig, noWobble);
        const disaster = computeGoldPerGrain({ season: SEASON, events: { disasterActive: true } }, priceConfig, noWobble);
        assert.isTrue(disaster.goldPerGrain > normal.goldPerGrain, `天災應變貴：${disaster.goldPerGrain} vs ${normal.goldPerGrain}`);
    });

    suite.test('豐收：糧草變便宜，比率低於平時', () => {
        const normal = computeGoldPerGrain({ season: SEASON }, priceConfig, noWobble);
        const harvest = computeGoldPerGrain({ season: SEASON, events: { harvestActive: true } }, priceConfig, noWobble);
        assert.isTrue(harvest.goldPerGrain < normal.goldPerGrain, `豐收應變便宜：${harvest.goldPerGrain} vs ${normal.goldPerGrain}`);
    });

    suite.test('戰爭：戰爭中最貴，戰後隨季數遞減回常價', () => {
        const normal = computeGoldPerGrain({ season: SEASON }, priceConfig, noWobble).goldPerGrain;
        const active = computeGoldPerGrain({ season: SEASON, events: { warActive: true } }, priceConfig, noWobble).goldPerGrain;
        const justEnded = computeGoldPerGrain({ season: SEASON, events: { warEndedSeason: SEASON } }, priceConfig, noWobble).goldPerGrain;
        const longAgo = computeGoldPerGrain(
            { season: SEASON, events: { warEndedSeason: SEASON - priceConfig.war.postWarDecaySeasons - 1 } },
            priceConfig,
            noWobble,
        ).goldPerGrain;
        assert.isTrue(active > justEnded, '戰爭中應比戰後初期更貴');
        assert.isTrue(justEnded > normal, '戰後初期仍高於常價');
        assert.equals(normal, longAgo);
    });

    suite.test('clamp：事件疊加超過上限時被 bounds.max 截住，且標記 clamped', () => {
        const tight: GoldGrainRateParams = { ...noWobble, eventBounds: { min: 0.05, max: 0.12 } };
        const quote = computeGoldPerGrain({ season: SEASON, events: { warActive: true, disasterActive: true } }, priceConfig, tight);
        assert.equals(0.12, quote.goldPerGrain);
        assert.isTrue(quote.clamped);
        assert.isTrue(quote.rawGoldPerGrain > 0.12);
    });

    suite.test('波動：落在 [1-振幅, 1+振幅] 內；同季同範圍同結果', () => {
        const a = computeGoldPerGrain({ season: SEASON }, priceConfig, params);
        const b = computeGoldPerGrain({ season: SEASON }, priceConfig, params);
        assert.equals(a.goldPerGrain, b.goldPerGrain);
        assert.inRange(a.factors.fluctuation, 1 - params.fluctuationAmplitude, 1 + params.fluctuationAmplitude);
        const zero = computeGoldPerGrain({ season: SEASON }, priceConfig, noWobble);
        assert.equals(1, zero.factors.fluctuation);
    });

    suite.test('波動：不同季節的小幅波動會變動（確定性但非常數）', () => {
        const values = new Set<number>();
        for (let season = 0; season < 12; season++) {
            values.add(computeGoldPerGrain({ season }, priceConfig, params).factors.fluctuation);
        }
        assert.isTrue(values.size > 1);
    });

    suite.test('平時行情：1 金換 8～15 糧（goldPerGrain 落在 [1/15, 1/8]）；平時超出時截到平時上限', () => {
        assert.inRange(params.normalBounds.min, 1 / 15 - 1e-9, 1 / 15 + 1e-9);
        assert.inRange(params.normalBounds.max, 1 / 8 - 1e-9, 1 / 8 + 1e-9);
        for (let season = 0; season < 12; season++) {
            const q = computeGoldPerGrain({ season }, priceConfig, params).goldPerGrain;
            assert.inRange(q, params.normalBounds.min, params.normalBounds.max);
        }
        const pricey = computeGoldPerGrain({ season: SEASON }, priceConfig, { ...noWobble, baseGoldPerGrain: 0.5 });
        assert.equals(params.normalBounds.max, pricey.goldPerGrain);
        assert.isTrue(pricey.clamped);
    });

    suite.test('事件不被平時上限截平：戰爭（約 0.18）高於戰後峰值（約 0.16），且兩者都超出平時上限 0.125', () => {
        const war = computeGoldPerGrain({ season: SEASON, events: { warActive: true } }, priceConfig, noWobble).goldPerGrain;
        const peak = computeGoldPerGrain({ season: SEASON, events: { warEndedSeason: SEASON } }, priceConfig, noWobble).goldPerGrain;
        assert.inRange(war, 0.1799, 0.1801);
        assert.inRange(peak, 0.1599, 0.1601);
        assert.isTrue(war > peak);
        assert.isTrue(peak > params.normalBounds.max);
    });

    suite.test('食物換糧匯率：本季等於基準時即為 grainValue；戰爭少糧、豐收多糧；區間邊界與事件極端值', () => {
        const base = params.baseGoldPerGrain;
        const quoteAt = (goldPerGrain: number): GoldGrainRateQuote => ({
            goldPerGrain,
            rawGoldPerGrain: goldPerGrain,
            factors: { event: 1, fluctuation: 1 },
            clamped: false,
        });
        assert.equals(10, foodGrainRateFromQuote(10, quoteAt(base), base));
        const war = computeGoldPerGrain({ season: SEASON, events: { warActive: true } }, priceConfig, noWobble);
        assert.equals(6, foodGrainRateFromQuote(10, war, base));
        assert.equals(15, foodGrainRateFromQuote(10, quoteAt(params.normalBounds.min), base));
        assert.equals(8, foodGrainRateFromQuote(10, quoteAt(params.normalBounds.max), base));
        assert.equals(20, foodGrainRateFromQuote(10, quoteAt(params.eventBounds.min), base));
        assert.equals(2, foodGrainRateFromQuote(10, quoteAt(params.eventBounds.max), base));
        assert.equals(1, foodGrainRateFromQuote(1, quoteAt(0.5), base));
        assert.throws(() => foodGrainRateFromQuote(0, quoteAt(base), base));
        assert.throws(() => foodGrainRateFromQuote(1.5, quoteAt(base), base));
        assert.throws(() => foodGrainRateFromQuote(10, quoteAt(0), base));
    });

    return suite;
}

if (require.main === module) {
    createGoldGrainRateSuite()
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
