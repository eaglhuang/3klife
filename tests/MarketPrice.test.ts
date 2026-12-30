import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    applyQuoteToState,
    MarketPriceInput,
    normalizeMarketPriceState,
    parseMarketPriceTuning,
    quoteMarketPrice,
    rollSeasonEvents,
    seasonEventMultiplier,
    weightedRecentSold,
} from '../assets/scripts/shared/economy/MarketPriceFluctuation';
import { parseSeasonalPriceConfig } from '../assets/scripts/core/economy/SeasonalPriceDrift';
import type { MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const TUNING_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'life', 'market-price-tuning.json');
const DRIFT_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'seasonal-price-drift.provisional.json');

function loadTuning() {
    return parseMarketPriceTuning(JSON.parse(fs.readFileSync(TUNING_PATH, 'utf8')));
}

function loadDrift() {
    return parseSeasonalPriceConfig(JSON.parse(fs.readFileSync(DRIFT_PATH, 'utf8')));
}

function listing(partial: Partial<MarketListing> & { id: string }): MarketListing {
    return {
        sellerId: 'player',
        itemId: 'rice',
        count: 1,
        unitPriceGold: 10,
        buyerId: 'npc:luoyang',
        createdSeason: 0,
        settledAt: null,
        ...partial,
    };
}

function input(overrides: Partial<MarketPriceInput> = {}): MarketPriceInput {
    return {
        goodId: 'rice',
        cityId: 'luoyang',
        basePrice: 100,
        season: 4,
        listings: [],
        prevPrice: null,
        saveSeed: 'save-A',
        ...overrides,
    };
}

export function createMarketPriceSuite(): TestSuite {
    const suite = new TestSuite('MarketPrice (生活經濟市場物價)');

    suite.test('調校檔可通過解析，且 schema 正確', () => {
        const t = loadTuning();
        assert.equals('market-price-tuning.v1', t.schema);
        assert.isTrue(t.seasonEvents.length > 0);
    });

    suite.test('同 seed、同季、同商品 → 季事件與報價完全相同（可存檔重現）', () => {
        const t = loadTuning();
        const d = loadDrift();
        const a = quoteMarketPrice(input(), d, t);
        const b = quoteMarketPrice(input(), d, t);
        assert.equals(a.price, b.price);
        assert.equals(JSON.stringify(a.activeEventIds), JSON.stringify(b.activeEventIds));
    });

    suite.test('季事件只在對應季節發生（春季事件不會落在夏季）', () => {
        const t = loadTuning();
        for (let seed = 0; seed < 50; seed++) {
            for (const id of rollSeasonEvents(t, `s${seed}`, 1)) {
                const def = t.seasonEvents.find((e) => e.id === id);
                assert.equals(1, def!.season);
            }
        }
    });

    suite.test('事件發生率大致符合 chance（機率為 0 的事件永不發生）', () => {
        const t = parseMarketPriceTuning({
            schema: 'market-price-tuning.v1',
            provisional: true,
            seasonEvents: [
                { id: 'never', season: 0, chance: 0, multiplier: 1.1 },
                { id: 'always', season: 0, chance: 1, multiplier: 1.05 },
            ],
            eventMultiplierBounds: { min: 0.9, max: 1.1 },
            aiPartyPrefixes: ['npc:'],
            aiTradeWeight: 1,
        });
        for (let seed = 0; seed < 30; seed++) {
            const ids = rollSeasonEvents(t, `x${seed}`, 0);
            assert.isFalse(ids.includes('never'));
            assert.isTrue(ids.includes('always'));
        }
    });

    suite.test('事件乘數夾在 eventMultiplierBounds 內', () => {
        const t = loadTuning();
        const m = seasonEventMultiplier(t, t.seasonEvents.map((e) => e.id));
        assert.inRange(m, t.eventMultiplierBounds.min, t.eventMultiplierBounds.max);
        assert.equals(1, seasonEventMultiplier(t, []));
    });

    suite.test('報價永遠落在基價 × 全域上下限之內', () => {
        const t = loadTuning();
        const d = loadDrift();
        for (let i = 0; i < 100; i++) {
            const q = quoteMarketPrice(input({ saveSeed: `seed-${i}`, season: i % 12 }), d, t);
            assert.inRange(q.price, Math.ceil(100 * d.bounds.min), Math.floor(100 * d.bounds.max));
        }
    });

    suite.test('單季漲跌不超過 maxSeasonChange（相對上一季價格）', () => {
        const t = loadTuning();
        const d = loadDrift();
        const prev = 100;
        for (let i = 0; i < 100; i++) {
            const q = quoteMarketPrice(input({ saveSeed: `p${i}`, prevPrice: prev, listings: [] }), d, t);
            assert.inRange(q.price, Math.ceil(prev * (1 - d.maxSeasonChange)), Math.floor(prev * (1 + d.maxSeasonChange)));
        }
    });

    suite.test('電腦武將（npc:）成交會計入供需，玩家之間成交也計入', () => {
        const t = loadTuning();
        const ls = [
            listing({ id: 'a', sellerId: 'npc:luoyang', settledAt: 3, buyerId: 'player' }),
            listing({ id: 'b', sellerId: 'player', settledAt: 3, buyerId: 'player2' }),
            listing({ id: 'c', sellerId: 'player', settledAt: null, buyerId: null }),
        ];
        assert.equals(2, weightedRecentSold(ls, 'rice', 4, 3, t));
    });

    suite.test('AI 權重調低後，AI 成交對供需影響變小', () => {
        const base = loadTuning();
        const low = parseMarketPriceTuning({ ...base, aiTradeWeight: 0 });
        const ls = [listing({ id: 'a', sellerId: 'npc:luoyang', settledAt: 3, buyerId: 'player' })];
        assert.equals(0, weightedRecentSold(ls, 'rice', 4, 3, low));
    });

    suite.test('視窗外或其他商品的成交不計入', () => {
        const t = loadTuning();
        const ls = [
            listing({ id: 'old', sellerId: 'npc:luoyang', settledAt: 0, buyerId: 'player' }),
            listing({ id: 'other', itemId: 'silk', sellerId: 'npc:luoyang', settledAt: 4, buyerId: 'player' }),
        ];
        assert.equals(0, weightedRecentSold(ls, 'rice', 4, 3, t));
    });

    suite.test('讀檔正規化：壞價格丟棄、合法值保留、不補值', () => {
        const s = normalizeMarketPriceState({
            lastSeason: 5,
            prices: { rice: 120, silk: -3, tea: 1.5, wine: 'x', salt: 0, ok: 7 },
        });
        assert.equals(5, s.lastSeason as number);
        assert.equals(JSON.stringify({ rice: 120, ok: 7 }), JSON.stringify(s.prices));
    });

    suite.test('讀檔正規化：缺欄位與非物件回預設', () => {
        const empty = normalizeMarketPriceState(null);
        assert.equals(null, empty.lastSeason);
        assert.equals(0, Object.keys(empty.prices).length);
        const badSeason = normalizeMarketPriceState({ lastSeason: 'x', prices: [] });
        assert.equals(null, badSeason.lastSeason);
    });

    suite.test('存讀檔往返：寫回狀態後再正規化，結果不變', () => {
        const t = loadTuning();
        const d = loadDrift();
        const q = quoteMarketPrice(input(), d, t);
        const state = applyQuoteToState(normalizeMarketPriceState({}), 'rice', 4, q);
        const again = normalizeMarketPriceState(JSON.parse(JSON.stringify(state)));
        assert.equals(JSON.stringify(state), JSON.stringify(again));
    });

    suite.test('解析調校檔：壞值直接丟錯（不靜默補值）', () => {
        const t = loadTuning();
        assert.throws(() => parseMarketPriceTuning({ ...t, schema: 'wrong' }));
        assert.throws(() => parseMarketPriceTuning({ ...t, aiTradeWeight: -1 }));
        assert.throws(() => parseMarketPriceTuning({ ...t, eventMultiplierBounds: { min: 1.2, max: 1.5 } }));
    });

    return suite;
}
