/**
 * PriceRiseCap 測試：成交單價最多漲 35%（基價 × 1.35），只限漲幅，跌幅不動。
 * 涵蓋：共用函式、季節價（SeasonalPriceDrift）、行情價（MarketPriceFluctuation quoteMarketPrice／quote）。
 */
import { assert, TestSuite } from './TestRunner';
import { capPriceRise, capPriceMultiplier, maxRisenPrice, MAX_PRICE_MULTIPLIER, MAX_PRICE_RISE } from '../assets/scripts/shared/economy/PriceRiseCap';
import {
    computeSeasonalPrice,
    parseSeasonalPriceConfig,
} from '../assets/scripts/core/economy/SeasonalPriceDrift';
import type { SeasonalPriceConfig } from '../assets/scripts/core/economy/SeasonalPriceDrift';
import {
    DEFAULT_MARKET_PRICE_CONFIG,
    priceMultiplier,
    quote,
    quoteMarketPrice,
} from '../assets/scripts/shared/economy/MarketPriceFluctuation';
import type { MarketPriceTuning } from '../assets/scripts/shared/economy/MarketPriceFluctuation';
import type { MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import rawSeasonal from '../assets/resources/data/seasonal-price-drift.provisional.json';

const BASES = [1, 2, 3, 7, 100, 9999];
const SEASONAL: SeasonalPriceConfig = parseSeasonalPriceConfig(rawSeasonal);
const CITIES = ['city_a', 'city_b', 'city_c'];
const GOOD = 'good_cap';

/** 強制每季都有「大事件」的行情設定（倍率 9，會被上限夾住） */
const TUNING_FORCE: MarketPriceTuning = {
    schema: 'market-price-tuning.v1',
    provisional: true,
    seasonEvents: [0, 1, 2, 3].map((s) => ({ id: `ev${s}`, season: s, chance: 1, multiplier: 9 })),
    eventMultiplierBounds: { min: 0.1, max: 9 },
    aiPartyPrefixes: ['npc:'],
    aiTradeWeight: 1,
};

/** 大量近期成交（供需拉滿） */
function heavyListings(season: number): MarketListing[] {
    const out: MarketListing[] = [];
    for (let i = 0; i < 200; i++) {
        out.push({ id: `L${i}`, itemId: GOOD, sellerId: 'npc:x', buyerId: 'p', settledAt: season, qty: 1, unitPrice: 1 } as unknown as MarketListing);
    }
    return out;
}

export function createPriceRiseCapSuite(): TestSuite {
    const suite = new TestSuite('PriceRiseCap (成交價最多漲 35%)');

    suite.test('常數：漲幅 0.35、倍率上限 1.35', () => {
        assert.equals(0.35, MAX_PRICE_RISE);
        assert.equals(1.35, MAX_PRICE_MULTIPLIER);
    });

    suite.test('整數上限：100 → 135（無浮點誤差）；9999 → 13498', () => {
        assert.equals(135, maxRisenPrice(100));
        assert.equals(13498, maxRisenPrice(9999));
    });

    suite.test('整數上限：基價 2 → 2（2.7 不可四捨五入成 3）；基價 1、3、7 各自 floor', () => {
        assert.equals(2, maxRisenPrice(2));
        assert.equals(1, maxRisenPrice(1));
        assert.equals(4, maxRisenPrice(3));
        assert.equals(9, maxRisenPrice(7));
        assert.equals(2, capPriceRise(2, 3));
        assert.equals(1, capPriceRise(1, 5));
    });

    suite.test('capPriceRise：沒超過上限的價格原樣不動；超過的壓到上限；跌價不受影響', () => {
        assert.equals(135, capPriceRise(100, 135));
        assert.equals(120, capPriceRise(100, 120));
        assert.equals(135, capPriceRise(100, 136));
        assert.equals(60, capPriceRise(100, 60));
        assert.equals(1, capPriceRise(100, 1));
    });

    suite.test('capPriceMultiplier：倍率夾在 1.35 以內，以下原樣', () => {
        assert.equals(1.35, capPriceMultiplier(1.6));
        assert.equals(1.2, capPriceMultiplier(1.2));
        assert.equals(0.6, capPriceMultiplier(0.6));
    });

    suite.test('季節價：各基價 × 全季節 × 極端供需 × 多城市 × 多上一季價，都 ≤ 基價 1.35 倍且 ≥ 1', () => {
        const prevs: (number | null)[] = [null, 1, 3, 50, 1000];
        for (const base of BASES) {
            const lim = maxRisenPrice(base);
            for (const city of CITIES) {
                for (let season = 0; season < 12; season++) {
                    for (const sold of [0, 1, 10, 1000]) {
                        for (const prev of prevs) {
                            const q = computeSeasonalPrice({ goodId: GOOD, cityId: city, basePrice: base, season, recentSold: sold, prevPrice: prev }, SEASONAL);
                            assert.isTrue(q.price <= lim, `base ${base} price ${q.price} > ${lim}`);
                            assert.isTrue(q.price >= 1, `base ${base} price ${q.price} < 1`);
                        }
                    }
                }
            }
        }
    });

    suite.test('季節價：舊存檔的高價（prev 遠高於 1.35 倍）會被壓回上限', () => {
        const q = computeSeasonalPrice({ goodId: GOOD, cityId: 'city_a', basePrice: 100, season: 1, recentSold: 10, prevPrice: 1000 }, SEASONAL);
        assert.isTrue(q.price <= 135, `got ${q.price}`);
    });

    suite.test('季節價：跌價不受影響（上一季低價、本季供給低 → 可繼續降）', () => {
        const q = computeSeasonalPrice({ goodId: GOOD, cityId: 'city_a', basePrice: 100, season: 2, recentSold: 0, prevPrice: 200 }, SEASONAL);
        assert.isTrue(q.price < 200);
        assert.equals('down', q.trend);
    });

    suite.test('行情價 quoteMarketPrice：強制大事件＋大量成交仍 ≤ 基價 1.35 倍，趨勢與價格一致', () => {
        for (const base of BASES) {
            const lim = maxRisenPrice(base);
            for (let season = 0; season < 8; season++) {
                for (const prev of [null, 1, base, base * 3]) {
                    const q = quoteMarketPrice({
                        goodId: GOOD, cityId: 'city_a', basePrice: base, season,
                        listings: heavyListings(season), prevPrice: prev, saveSeed: `seed-${season}`,
                    }, SEASONAL, TUNING_FORCE);
                    assert.isTrue(q.price <= lim, `base ${base} price ${q.price} > ${lim}`);
                    assert.isTrue(q.price >= 1);
                }
            }
        }
    });

    suite.test('行情價 quoteMarketPrice：多種子、無事件，結果 ≤ 上限', () => {
        const tuningNone: MarketPriceTuning = { ...TUNING_FORCE, seasonEvents: [] };
        for (const base of BASES) {
            for (let i = 0; i < 20; i++) {
                const q = quoteMarketPrice({
                    goodId: GOOD, cityId: 'city_b', basePrice: base, season: i,
                    listings: [], prevPrice: null, saveSeed: `s${i}`,
                }, SEASONAL, tuningNone);
                assert.isTrue(q.price <= maxRisenPrice(base));
            }
        }
    });

    suite.test('quote：全部基價 × 季節 × 品類 × 事件 × 多種子，結果與倍率都 ≤ 1.35 倍', () => {
        const cfg = { ...DEFAULT_MARKET_PRICE_CONFIG, eventMultipliers: { ...DEFAULT_MARKET_PRICE_CONFIG.eventMultipliers, crazy: 9 } };
        for (const base of BASES) {
            for (const season of [0, 1, 2, 3, 7]) {
                for (const cat of [undefined, 'food', 'tool', 'luxury']) {
                    for (const ev of [undefined, 'famine', 'crazy']) {
                        for (const seed of ['a', 'b', 'c', 'save|1224']) {
                            const opts = { categoryKey: cat, eventId: ev };
                            const m = priceMultiplier(GOOD, season, seed, opts, cfg);
                            assert.isTrue(m <= MAX_PRICE_MULTIPLIER, `mult ${m}`);
                            const p = quote(base, GOOD, season, seed, opts, cfg);
                            assert.isTrue(p <= maxRisenPrice(base), `base ${base} quote ${p}`);
                            assert.isTrue(p >= 1);
                        }
                    }
                }
            }
        }
    });

    suite.test('quote：未超標的價格與上限前的算法相同（基價 100，平穩季節）', () => {
        const m = priceMultiplier(GOOD, 0, 'calm', {});
        const expected = Math.max(1, Math.round(100 * m));
        assert.equals(expected, quote(100, GOOD, 0, 'calm', {}));
    });

    suite.test('quote：基價 2 的最高價為 2（不會 2×1.35=2.7 四捨五入成 3）', () => {
        const cfg = { ...DEFAULT_MARKET_PRICE_CONFIG, minMultiplier: 1.35, maxMultiplier: 1.6 };
        assert.equals(2, quote(2, GOOD, 0, 'x', {}, cfg));
    });

    return suite;
}
