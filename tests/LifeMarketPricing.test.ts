/**
 * LifeMarketPricing.test.ts — 生活圈市場價格浮動接線（PROG-2-11243 季節價）、城市選擇、應景句接線
 *
 * 鎖住：有 priceDrift 時 NPC 掛單單價會依近期賣出數浮動（賣得多就漲）；
 * 視窗外的成交不計入；單季漲跌上限以上一時段單價為準；沒有 priceDrift 維持基準價；
 * 生活圈城市依玩家所在城市 id 取，找不到才退回第一座。
 */
import { assert, TestSuite } from './TestRunner';
import { parseTradeDecisionParams } from '../assets/scripts/core/economy/GeneralTradeDecision';
import type { TradeCityProfile, TradeGoodRef } from '../assets/scripts/core/economy/GeneralTradeDecision';
import { makeNpcUnitPricer, runMarketTradeSlot } from '../assets/scripts/core/economy/MarketTradeTick';
import { parseSeasonalPriceConfig } from '../assets/scripts/core/economy/SeasonalPriceDrift';
import { cityProfileOrFirst } from '../assets/scripts/core/city/CityProfile';
import type { CityProfile } from '../assets/scripts/core/city/CityProfile';
import type { EconomySaveSlice, MarketListing, MarketTradeRecord } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import rawParams from '../assets/resources/data/general-trade-decision.provisional.json';
import rawDrift from '../assets/resources/data/seasonal-price-drift.provisional.json';

const PARAMS = parseTradeDecisionParams(rawParams);
const DRIFT = parseSeasonalPriceConfig(rawDrift);
const CITY: TradeCityProfile = { cityId: 'city_a', specialties: ['good_smithing'], priceOffset: { arms: 1, food: 1 } };
const GOOD: TradeGoodRef = { itemId: 'good_smithing', category: 'arms', basePrice: 100 };
const GOODS: TradeGoodRef[] = [GOOD];

function sale(season: number, count: number): MarketTradeRecord {
    return { season, timestamp: 0, listingId: `l${season}`, sellerId: 'npc:city_a', buyerId: 'G2', itemId: GOOD.itemId, count, price: 100 * count };
}

function economy(): EconomySaveSlice {
    return { treasury: { gold: 0, grain: 5000 }, personalGold: { G2: 100000 } };
}

function npcPrices(listings: readonly MarketListing[]): number[] {
    return listings.filter((l) => l.sellerId.startsWith('npc:')).map((l) => l.unitPriceGold);
}

export function createLifeMarketPricingSuite(): TestSuite {
    const suite = new TestSuite('LifeMarketPricing (市場價格浮動接線／城市選擇／應景句)');

    suite.test('沒有 priceDrift 時不套浮動（回傳 undefined，NPC 維持基準價）', () => {
        const pricer = makeNpcUnitPricer({ season: 4, records: [sale(4, 20)], listings: [], city: CITY, priceDrift: undefined });
        assert.equals(undefined, pricer);
    });

    suite.test('近期賣得多價格上揚；賣得少價格下跌', () => {
        const busy = makeNpcUnitPricer({ season: 4, records: [sale(4, 10)], listings: [], city: CITY, priceDrift: { config: DRIFT, cityId: CITY.cityId } });
        const quiet = makeNpcUnitPricer({ season: 4, records: [], listings: [], city: CITY, priceDrift: { config: DRIFT, cityId: CITY.cityId } });
        assert.isTrue(!!busy && !!quiet);
        if (busy && quiet) assert.isTrue(busy(GOOD) > quiet(GOOD), '賣得多的價格應高於賣得少的');
    });

    suite.test('視窗外的成交不計入近期賣出數', () => {
        const window = DRIFT.demand.window;
        const far = makeNpcUnitPricer({ season: 4, records: [sale(4 - window, 50)], listings: [], city: CITY, priceDrift: { config: DRIFT, cityId: CITY.cityId } });
        const none = makeNpcUnitPricer({ season: 4, records: [], listings: [], city: CITY, priceDrift: { config: DRIFT, cityId: CITY.cityId } });
        if (far && none) assert.equals(none(GOOD), far(GOOD));
    });

    suite.test('單季漲跌不超過上限：以上一時段 NPC 單價為準', () => {
        const prev: MarketListing = {
            id: `npc:city_a:${GOOD.itemId}`, sellerId: 'npc:city_a', itemId: GOOD.itemId, count: 5,
            unitPriceGold: 100, buyerId: null, settledAt: null, createdSeason: 3,
        };
        const pricer = makeNpcUnitPricer({ season: 4, records: [sale(4, 50)], listings: [prev], city: CITY, priceDrift: { config: DRIFT, cityId: CITY.cityId } });
        assert.isTrue(!!pricer);
        if (pricer) {
            const p = pricer(GOOD);
            const cap = DRIFT.maxSeasonChange;
            assert.isTrue(p >= Math.ceil(100 * (1 - cap)) && p <= Math.floor(100 * (1 + cap)), `單季變動應受上限約束，實際 ${p}`);
        }
    });

    suite.test('市場時段推進會用浮動價更新 NPC 掛單：賣得多時 NPC 單價高於基準價', () => {
        const drift = { config: DRIFT, cityId: CITY.cityId };
        const busy = runMarketTradeSlot({
            season: 4, timestamp: 1000, economy: economy(), listings: [], records: [sale(4, 10)],
            generals: [], city: CITY, goods: GOODS, treasuryGrain: 5000, params: PARAMS, treasuryShare: 0.8,
            priceDrift: drift, rng: () => 0.99,
        });
        const base = runMarketTradeSlot({
            season: 4, timestamp: 1000, economy: economy(), listings: [], records: [sale(4, 10)],
            generals: [], city: CITY, goods: GOODS, treasuryGrain: 5000, params: PARAMS, treasuryShare: 0.8,
            rng: () => 0.99,
        });
        const drifted = npcPrices(busy.listings);
        assert.isTrue(drifted.length > 0, '應有 NPC 掛單');
        assert.isTrue(drifted.every((p) => p > GOOD.basePrice), `浮動價應高於基準價 ${GOOD.basePrice}：${drifted.join(',')}`);
        assert.isTrue(npcPrices(base.listings).every((p) => p === GOOD.basePrice), '沒有 priceDrift 時維持基準價');
    });

    suite.test('城市依玩家所在城市 id 取；找不到或未給才退回第一座', () => {
        const cities = [{ cityId: 'luoyang' }, { cityId: 'xuchang' }] as unknown as CityProfile[];
        assert.equals('xuchang', cityProfileOrFirst(cities, 'xuchang')?.cityId ?? '');
        assert.equals('luoyang', cityProfileOrFirst(cities, 'nowhere')?.cityId ?? '');
        assert.equals('luoyang', cityProfileOrFirst(cities)?.cityId ?? '');
        assert.equals(null, cityProfileOrFirst([]));
    });

    return suite;
}
