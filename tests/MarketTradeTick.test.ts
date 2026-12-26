/**
 * MarketTradeTick.test.ts — 生活圈市場時段推進（武將買賣成交、府庫入帳、成交紀錄、作品賣出事件）
 *
 * 鎖住：有錢的武將會在市場成交且守恆；NPC 掛單全額入府庫；錢包不足不買；
 * 成交紀錄寫入並可被「近期賣出數」讀取；作品掛單成交會回報稱讚事件。
 */
import { assert, TestSuite } from './TestRunner';
import { parseTradeDecisionParams } from '../assets/scripts/core/economy/GeneralTradeDecision';
import type { TradeCityProfile, TradeGeneral, TradeGoodRef, TradeProduct } from '../assets/scripts/core/economy/GeneralTradeDecision';
import { recentSoldCount, runMarketTradeSlot } from '../assets/scripts/core/economy/MarketTradeTick';
import type { EconomySaveSlice, MarketListing, MarketTradeRecord } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import rawParams from '../assets/resources/data/general-trade-decision.provisional.json';

const PARAMS = parseTradeDecisionParams(rawParams);
const CITY: TradeCityProfile = { cityId: 'city_a', specialties: ['good_smithing'], priceOffset: { arms: 1, food: 1 } };
const GOODS: TradeGoodRef[] = [{ itemId: 'good_smithing', category: 'arms', basePrice: 100 }];
const alwaysRoll = () => 0;

function economy(gold: number, personal: Record<string, number>): EconomySaveSlice {
    return { treasury: { gold, grain: 5000 }, personalGold: { ...personal } };
}
function totalGold(e: EconomySaveSlice): number {
    return e.treasury.gold + Object.values(e.personalGold).reduce((a, b) => a + b, 0);
}
function general(id: string, gold: number, products: TradeProduct[] = []): TradeGeneral {
    return { generalId: id, personality: 'Brave', personalGold: gold, products };
}

export function createMarketTradeTickSuite(): TestSuite {
    const suite = new TestSuite('MarketTradeTick (生活圈市場時段買賣 PROG-2-11269)');

    suite.test('有錢的市場武將會買 NPC 特產掛單：成交紀錄寫入、府庫入帳、總金額守恆', () => {
        const before = economy(0, { G2: 100000 });
        const out = runMarketTradeSlot({
            season: 4, timestamp: 1000, economy: before, listings: [], records: [],
            generals: [general('G2', 100000)], city: CITY, goods: GOODS, treasuryGrain: 5000,
            params: PARAMS, treasuryShare: 0.8, rng: alwaysRoll,
        });
        assert.equals(1, out.report.bought);
        assert.equals(1, out.newRecords.length);
        const rec = out.newRecords[0];
        assert.equals('npc:city_a', rec.sellerId);
        assert.equals('G2', rec.buyerId);
        assert.equals(rec.price, out.economy.treasury.gold, 'NPC 掛單全額入府庫');
        assert.equals(100000 - rec.price, out.economy.personalGold.G2);
        assert.equals(totalGold(before), totalGold(out.economy), '守恆：買賣不憑空增減金');
        assert.equals(1, out.records.length);
    });

    suite.test('錢包不足的武將不買，府庫與錢包都不變', () => {
        const before = economy(0, { G2: 100 });
        const out = runMarketTradeSlot({
            season: 4, timestamp: 1, economy: before, listings: [], records: [],
            generals: [general('G2', 100)], city: CITY, goods: GOODS, treasuryGrain: 5000,
            params: PARAMS, treasuryShare: 0.8, rng: alwaysRoll,
        });
        assert.equals(0, out.report.bought);
        assert.equals(0, out.newRecords.length);
        assert.equals(0, out.economy.treasury.gold);
        assert.equals(100, out.economy.personalGold.G2);
    });

    suite.test('武將上架的作品被別人買走：府庫得八成、賣方得兩成，並回報作品稱讚事件', () => {
        const work: TradeProduct = {
            productId: 'P1', itemId: 'good_smithing', kind: 'other', category: 'arms', count: 1, unitPriceGold: 500,
            work: { workId: 'W-1', skillId: 'smithing', rarity: 'rare' },
        };
        const before = economy(0, { G1: 0, G2: 100000 });
        const out = runMarketTradeSlot({
            season: 4, timestamp: 2, economy: before, listings: [], records: [],
            generals: [general('G1', 0, [work]), general('G2', 100000)], city: CITY, goods: GOODS, treasuryGrain: 5000,
            params: PARAMS, treasuryShare: 0.8, rng: alwaysRoll,
        });
        const workSale = out.newRecords.find((r) => r.sellerId === 'G1');
        assert.equals(true, workSale !== undefined, 'G1 的作品應被成交');
        if (!workSale) return;
        assert.equals(500, workSale.price);
        assert.equals(1, out.soldWorks.length);
        assert.equals('W-1', out.soldWorks[0].workId);
        assert.equals('smithing', out.soldWorks[0].skillId);
        assert.equals(400, out.economy.treasury.gold, '府庫八成 = 400');
        assert.equals(100, out.economy.personalGold.G1, '賣方兩成 = 100');
        assert.equals(totalGold(before), totalGold(out.economy), '守恆');
    });

    suite.test('成交紀錄可被近期賣出數讀取：只計同品項、視窗內的季數', () => {
        const records: MarketTradeRecord[] = [
            { season: 3, timestamp: 1, listingId: 'a', sellerId: 'npc:c', buyerId: 'x', itemId: 'good_smithing', count: 4, price: 1 },
            { season: 4, timestamp: 2, listingId: 'b', sellerId: 'npc:c', buyerId: 'x', itemId: 'good_smithing', count: 6, price: 1 },
            { season: 4, timestamp: 3, listingId: 'c', sellerId: 'npc:c', buyerId: 'x', itemId: 'good_farming', count: 9, price: 1 },
        ];
        assert.equals(6, recentSoldCount(records, 'good_smithing', 4, 1));
        assert.equals(10, recentSoldCount(records, 'good_smithing', 4, 2));
        assert.equals(0, recentSoldCount(records, 'good_smithing', 2, 1));
    });

    suite.test('同一時段不會讓同一位武將買兩次；輸入掛單表不被修改', () => {
        const listings = [] as const;
        const out = runMarketTradeSlot({
            season: 4, timestamp: 4, economy: economy(0, { G2: 1000000 }), listings, records: [],
            generals: [general('G2', 1000000)], city: CITY, goods: GOODS, treasuryGrain: 5000,
            params: PARAMS, treasuryShare: 0.8, rng: alwaysRoll,
        });
        assert.isTrue(out.report.bought <= 1);
        assert.equals(0, listings.length);
    });

    suite.test('商人掛單編號不重用：上一輪（同季與隔季）成交後，新掛單仍買得到', () => {
        let state = economy(0, { G2: 1000000 });
        let listings: readonly MarketListing[] = [];
        let records: readonly MarketTradeRecord[] = [];
        const seen: string[] = [];
        [4, 4, 4, 5, 6].forEach((season, i) => {
            const out = runMarketTradeSlot({
                season, timestamp: 100 + i, economy: state, listings, records,
                generals: [general('G2', state.personalGold.G2)], city: CITY, goods: GOODS, treasuryGrain: 5000,
                params: PARAMS, treasuryShare: 0.8, rng: alwaysRoll,
            });
            assert.equals(0, out.report.rejected, `第 ${i + 1} 輪（第 ${season} 季）被拒`);
            assert.equals(1, out.report.bought, `第 ${i + 1} 輪（第 ${season} 季）應成交`);
            seen.push(out.newRecords[0].listingId);
            state = out.economy; listings = out.listings; records = out.records;
        });
        assert.equals(seen.length, new Set(seen).size, `成交編號重複：${seen.join(', ')}`);
        assert.equals(listings.length, new Set(listings.map((l) => l.id)).size, '掛單表編號重複');
    });

    suite.test('舊存檔：已成交的舊編號、與它撞號的未成交舊商人單，下一輪自動換掉且買得到', () => {
        const old = (settledAt: number | null): MarketListing => ({
            id: 'npc:city_a:good_smithing', sellerId: 'npc:city_a', itemId: 'good_smithing', count: 1,
            unitPriceGold: 100, buyerId: settledAt === null ? null : 'G2', settledAt, createdSeason: 3,
        });
        const out = runMarketTradeSlot({
            season: 4, timestamp: 9, economy: economy(0, { G2: 1000000 }), listings: [old(3), old(null)], records: [],
            generals: [general('G2', 1000000)], city: CITY, goods: GOODS, treasuryGrain: 5000,
            params: PARAMS, treasuryShare: 0.8, rng: alwaysRoll,
        });
        assert.equals(0, out.report.rejected);
        assert.equals(1, out.report.bought);
        assert.equals(out.listings.length, new Set(out.listings.map((l) => l.id)).size, '撞號的舊未成交單應已清掉');
        assert.equals(3, out.listings.find((l) => l.id === 'npc:city_a:good_smithing')!.settledAt, '舊成交紀錄原樣保留');
    });

    return suite;
}

if (require.main === module) {
    createMarketTradeTickSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                const mark = r.passed ? 'PASS' : 'FAIL';
                console.log(`[${mark}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed ? 1 : 0);
        });
}
