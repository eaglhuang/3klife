import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    classifyPriceBand,
    DEFAULT_MARKET_PRICE_CONFIG,
    describePriceBand,
    hashToUnit,
    MarketPriceConfig,
    normalizeSeasonIndex,
    priceMultiplier,
    quote,
} from '../assets/scripts/shared/economy/MarketPriceFluctuation';
import { MAX_PRICE_MULTIPLIER } from '../assets/scripts/shared/economy/PriceRiseCap';

const DATA_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'market-price-fluctuation.json');

export function createMarketPriceFluctuationSuite(): TestSuite {
    const suite = new TestSuite('MarketPriceFluctuation (生活經濟物價波動)');

    suite.test('同季同物品同 seed 結果固定（可存檔重現）', () => {
        const a = priceMultiplier('rice', 2, 'save-A|1206', { categoryKey: 'food' });
        const b = priceMultiplier('rice', 2, 'save-A|1206', { categoryKey: 'food' });
        const c = priceMultiplier('rice', 2, 'save-A|1206', { categoryKey: 'food' });
        assert.equals(a, b);
        assert.equals(b, c);
    });

    suite.test('不同 seed 會得到不同波動（不是永遠同價）', () => {
        const seen = new Set<number>();
        for (let i = 0; i < 20; i++) seen.add(priceMultiplier('rice', 1, `seed-${i}`));
        assert.isTrue(seen.size > 1);
    });

    suite.test('波動範圍落在季節係數 ×(1±波動半幅) 之內（品類縮放 1）', () => {
        const cfg = DEFAULT_MARKET_PRICE_CONFIG;
        const seasonal = cfg.seasonCoefficients[1];
        const lo = seasonal * (1 - cfg.fluctuationBand) - 1e-6;
        const hi = seasonal * (1 + cfg.fluctuationBand) + 1e-6;
        for (let i = 0; i < 200; i++) {
            const m = priceMultiplier('wheat', 1, `s${i}`);
            assert.isTrue(m >= lo && m <= hi);
        }
    });

    suite.test('事件加成與上下限夾住：極端事件被夾到 maxMultiplier', () => {
        const cfg: MarketPriceConfig = {
            ...DEFAULT_MARKET_PRICE_CONFIG,
            eventMultipliers: { crazy: 9 },
        };
        // 裁定漲幅上限 35%：倍率再被夾在 MAX_PRICE_MULTIPLIER（1.35）以內
        assert.equals(MAX_PRICE_MULTIPLIER, priceMultiplier('rice', 0, 'x', { eventId: 'crazy' }, cfg));
        const cfgLow: MarketPriceConfig = { ...DEFAULT_MARKET_PRICE_CONFIG, eventMultipliers: { crash: 0.01 } };
        assert.equals(cfgLow.minMultiplier, priceMultiplier('rice', 0, 'x', { eventId: 'crash' }, cfgLow));
    });

    suite.test('未知事件 id 與未知品類視為 1，不報錯', () => {
        const plain = priceMultiplier('rice', 3, 'same');
        const unknown = priceMultiplier('rice', 3, 'same', { eventId: 'no-such-event', categoryKey: 'no-such-cat' });
        assert.equals(plain, unknown);
    });

    suite.test('季節 index 正規化：超出循環、負數循環、非有限視為第 0 季', () => {
        assert.equals(0, normalizeSeasonIndex(4, 4));
        assert.equals(3, normalizeSeasonIndex(-1, 4));
        assert.equals(0, normalizeSeasonIndex(Number.NaN, 4));
        assert.equals(1, normalizeSeasonIndex(1.9, 4));
        assert.equals(priceMultiplier('rice', 0, 's'), priceMultiplier('rice', 4, 's'));
    });

    suite.test('hashToUnit 落在 [0,1) 且同輸入同輸出', () => {
        for (let i = 0; i < 50; i++) {
            const v = hashToUnit(`k${i}`);
            assert.isTrue(v >= 0 && v < 1);
        }
        assert.equals(hashToUnit('abc'), hashToUnit('abc'));
    });

    suite.test('quote：基價非正或非有限回 0；正基價最低回 1', () => {
        assert.equals(0, quote(0, 'rice', 0, 's'));
        assert.equals(0, quote(-5, 'rice', 0, 's'));
        assert.equals(0, quote(Number.NaN, 'rice', 0, 's'));
        assert.equals(1, quote(1, 'rice', 0, 's', {}, { ...DEFAULT_MARKET_PRICE_CONFIG, minMultiplier: 0.01, maxMultiplier: 0.01 }));
    });

    suite.test('quote 等於基價 × 倍率四捨五入，且與 priceMultiplier 一致', () => {
        const m = priceMultiplier('rice', 2, 'seedQ', { categoryKey: 'food' });
        assert.equals(Math.round(100 * m), quote(100, 'rice', 2, 'seedQ', { categoryKey: 'food' }));
    });

    suite.test('行情分級：高、低、平穩門檻與玩家字樣', () => {
        const cfg = DEFAULT_MARKET_PRICE_CONFIG;
        assert.equals('high', classifyPriceBand(1.08, cfg));
        assert.equals('low', classifyPriceBand(0.92, cfg));
        assert.equals('normal', classifyPriceBand(1.0, cfg));
        assert.equals(cfg.playerText.high, describePriceBand(1.2, cfg));
        assert.equals(cfg.playerText.low, describePriceBand(0.7, cfg));
        assert.equals(cfg.playerText.normal, describePriceBand(1.0, cfg));
    });

    suite.test('資料檔 market-price-fluctuation.json 與 DEFAULT_MARKET_PRICE_CONFIG 內容一致', () => {
        const raw = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
        assert.equals(JSON.stringify(DEFAULT_MARKET_PRICE_CONFIG.seasonCoefficients), JSON.stringify(raw.seasonCoefficients));
        assert.equals(DEFAULT_MARKET_PRICE_CONFIG.fluctuationBand, raw.fluctuationBand);
        assert.equals(DEFAULT_MARKET_PRICE_CONFIG.minMultiplier, raw.minMultiplier);
        assert.equals(DEFAULT_MARKET_PRICE_CONFIG.maxMultiplier, raw.maxMultiplier);
        assert.equals(JSON.stringify(DEFAULT_MARKET_PRICE_CONFIG.eventMultipliers), JSON.stringify(raw.eventMultipliers));
        assert.equals(JSON.stringify(DEFAULT_MARKET_PRICE_CONFIG.categoryBandScale), JSON.stringify(raw.categoryBandScale));
        assert.equals(raw.priceBandThresholds.high, DEFAULT_MARKET_PRICE_CONFIG.priceBandThresholds.high);
        assert.equals(raw.priceBandThresholds.low, DEFAULT_MARKET_PRICE_CONFIG.priceBandThresholds.low);
        assert.equals(raw.playerText.high, DEFAULT_MARKET_PRICE_CONFIG.playerText.high);
        assert.equals(raw.playerText.low, DEFAULT_MARKET_PRICE_CONFIG.playerText.low);
        assert.equals(raw.playerText.normal, DEFAULT_MARKET_PRICE_CONFIG.playerText.normal);
    });

    return suite;
}
