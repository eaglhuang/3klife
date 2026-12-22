/**
 * 12/22 使用者裁定測試：店鋪價差 40%、市場交易稅 5%、靈玉獨立欄位、傳承卡上限 +10、待琢磨負向突變、存檔只存最終值。
 * 數值一律從 JSON 讀入核對，不在測試裡另寫一份。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { applyWalletDeltas, buildSaleDeltas, parseEconomyWalletParams, createEmptyWalletState } from '../assets/scripts/core/economy/EconomyWalletModel';
import { settleMarketSale } from '../assets/scripts/core/economy/MarketSaleSettlement';
import type { EconomySaveSlice, MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import { guardEconomySlice } from '../assets/scripts/core/economy/EconomySaveGuard';
import { matchListing } from '../assets/scripts/core/economy/MarketListingModel';
import { sellMarketListing } from '../assets/scripts/core/economy/MarketListingStore';
import { runMarketTradeSlot } from '../assets/scripts/core/economy/MarketTradeTick';
import { parseTradeDecisionParams } from '../assets/scripts/core/economy/GeneralTradeDecision';
import type { TradeCityProfile, TradeGoodRef } from '../assets/scripts/core/economy/GeneralTradeDecision';
import { createChild } from '../assets/scripts/core/systems/BreedingSystem';
import type { BreedingGeneral } from '../assets/scripts/core/systems/BreedingSystem';
import {
    DEFAULT_LIFE_MARKET_SELL, findSellPrice, normalizeLifeMarketSellConfig, sellQuote, sellUnitSilver,
} from '../assets/scripts/shared/item/LifeMarketSellRules';
import { quote, DEFAULT_MARKET_PRICE_CONFIG } from '../assets/scripts/shared/economy/MarketPriceFluctuation';
import {
    DEFAULT_INHERITANCE_RULINGS, clampCardBonus, describeNegativeMutation, parseInheritanceRulings, toFinalStatsOnly,
} from '../assets/scripts/core/systems/InheritanceRulings';

const ROOT = path.resolve(__dirname, '..');
const readJson = (rel: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

export function createEconomyInheritRulings1222Suite(): TestSuite {
    const suite = new TestSuite('EconomyInheritRulings1222 (使用者 12/22 經濟與傳承裁定)');

    suite.test('店鋪價差 40%：JSON 收購比例為 0.6，且與程式後備值一致', () => {
        const raw = readJson('assets/resources/data/life-market-sell.json');
        assert.equals(0.6, raw.buybackRatio);
        assert.equals(raw.buybackRatio, normalizeLifeMarketSellConfig(raw).buybackRatio);
        assert.equals(raw.buybackRatio, DEFAULT_LIFE_MARKET_SELL.buybackRatio);
    });

    suite.test('店裡沒賣的物品：收購價維持原表，不打折（現有 6 項都沒有店鋪在賣）', () => {
        const raw = readJson('assets/resources/data/life-market-sell.json');
        const cfg = normalizeLifeMarketSellConfig(raw);
        for (const row of raw.prices) {
            assert.equals(row.silver, findSellPrice(cfg, row.itemId));
            assert.equals(undefined, row.shopSellSilver);
        }
        const id = DEFAULT_LIFE_MARKET_SELL.prices[0].itemId;
        const base = DEFAULT_LIFE_MARKET_SELL.prices[0].silver;
        assert.equals(quote(base, id, 0, 'default', {}, DEFAULT_MARKET_PRICE_CONFIG), sellUnitSilver(DEFAULT_LIFE_MARKET_SELL, id));
        const q = sellQuote(DEFAULT_LIFE_MARKET_SELL, id, 2, 5);
        assert.equals(true, q.ok);
        if (q.ok) assert.equals(q.unitSilver * 2, q.total);
    });

    suite.test('店裡有賣的物品（有 shopSellSilver）：收購價＝店鋪賣價×0.6，四捨五入、至少 1', () => {
        const cfg = normalizeLifeMarketSellConfig({
            schema: 'life-market-sell.v1', currency: 'silver', buybackRatio: 0.6,
            prices: [{ itemId: 'A', silver: 99, shopSellSilver: 40 }, { itemId: 'B', silver: 5, shopSellSilver: 1 }, { itemId: 'C', silver: 12 }],
        });
        assert.equals(24, findSellPrice(cfg, 'A'));
        assert.equals(1, findSellPrice(cfg, 'B'));
        assert.equals(12, findSellPrice(cfg, 'C'));
        assert.equals(null, findSellPrice(cfg, 'Z'));
        // 壞的店鋪賣價整列丟掉
        const bad = normalizeLifeMarketSellConfig({ schema: 'life-market-sell.v1', currency: 'silver', prices: [{ itemId: 'A', silver: 9, shopSellSilver: -3 }] });
        assert.equals(0, bad.prices.length);
    });

    suite.test('市場交易稅 5%：JSON 值、參數解析、非法值拒絕', () => {
        const raw = readJson('assets/resources/data/economy-wallet.provisional.json');
        assert.equals(0.05, raw.marketTaxRate);
        assert.equals(0.05, parseEconomyWalletParams(raw)?.marketTaxRate);
        assert.equals(null, parseEconomyWalletParams({ ...raw, marketTaxRate: 1.5 }));
        assert.equals(null, parseEconomyWalletParams({ ...raw, marketTaxRate: 'x' }));
        assert.equals(undefined, parseEconomyWalletParams({ saleTreasuryShare: 0.8, foodToGrainRatePerUnit: 10 })?.marketTaxRate);
    });

    suite.test('成交價 200：稅 10 回收、其餘 190 依 8/2 分帳；買方扣 200、府庫與賣方合計少 10', () => {
        const params = parseEconomyWalletParams(readJson('assets/resources/data/economy-wallet.provisional.json'))!;
        const state = { ...createEmptyWalletState(), personalGold: { buyer: 500, seller: 0 } };
        const r = settleMarketSale(state, params, { eventId: 'EV-T', buyerId: 'buyer', sellerId: 'seller', price: 200, timestamp: 1, itemLabel: 'x' });
        assert.equals(true, r.ok);
        if (!r.ok) return;
        assert.equals(10, r.taxPart);
        assert.equals(152, r.treasuryPart);
        assert.equals(38, r.sellerPart);
        assert.equals(300, r.state.personalGold.buyer);
        assert.equals(38, r.state.personalGold.seller);
        assert.equals(152, r.state.treasury.gold);
        assert.equals(200, 38 + 152 + 10);
    });

    suite.test('稅率 0 時分錄與舊行為一致（不多出稅分錄）；稅金分錄走 market-tax 消耗並可原子套用', () => {
        const none = buildSaleDeltas({ eventId: 'E', buyerId: 'b', sellerId: 's', price: 100, timestamp: 1, treasuryShare: 0.8, itemLabel: 'x' });
        assert.equals(true, none.ok);
        if (none.ok) { assert.equals(0, none.taxPart); assert.equals(3, none.batch.length); }
        const taxed = buildSaleDeltas({ eventId: 'E', buyerId: 'b', sellerId: 's', price: 100, timestamp: 1, treasuryShare: 0.8, taxRate: 0.05, itemLabel: 'x' });
        assert.equals(true, taxed.ok);
        if (!taxed.ok) return;
        assert.equals(5, taxed.taxPart);
        assert.equals(true, taxed.batch.some((e) => e.consumption === 'market-tax'));
        const applied = applyWalletDeltas({ ...createEmptyWalletState(), personalGold: { b: 100 } }, taxed.batch);
        assert.equals(true, applied.ok);
    });

    suite.test('傳承卡上限 +10：JSON 與後備一致；超過夾到 10、負數與壞值為 0', () => {
        const raw = readJson('assets/resources/data/inheritance-rulings.provisional.json');
        assert.equals(10, raw.cardBonusCap);
        assert.equals(raw.cardBonusCap, DEFAULT_INHERITANCE_RULINGS.cardBonusCap);
        assert.equals(10, clampCardBonus(25));
        assert.equals(10, clampCardBonus(10));
        assert.equals(7, clampCardBonus(7));
        assert.equals(0, clampCardBonus(-3));
        assert.equals(0, clampCardBonus(NaN));
        assert.equals(8, clampCardBonus(25, parseInheritanceRulings({ cardBonusCap: 8 })));
        assert.equals(10, parseInheritanceRulings(null).cardBonusCap);
    });

    suite.test('負向突變顯示為可克服的「待琢磨」：回 i18n key 與克服途徑；非負向不顯示', () => {
        const raw = readJson('assets/resources/data/inheritance-rulings.provisional.json');
        const d = describeNegativeMutation('str', -4, parseInheritanceRulings(raw));
        assert.equals(true, d !== null);
        if (d) {
            assert.equals(4, d.deficit);
            assert.equals('trait_unrefined', d.traitId);
            assert.equals(true, d.nameKey.startsWith('lineage.trait.unrefined'));
            assert.equals(true, d.overcomeVia.length > 0);
        }
        assert.equals(null, describeNegativeMutation('str', 0));
        assert.equals(null, describeNegativeMutation('str', 5));
    });

    suite.test('待琢磨新字串走 i18n-requests，不直接改 i18n 主檔', () => {
        const req = readJson('i18n-requests/econ-inherit-rulings-1222.json');
        const keys = req.requests.map((r: any) => r.key);
        const cfg = readJson('assets/resources/data/inheritance-rulings.provisional.json').unrefinedTrait;
        assert.equals(true, keys.includes(cfg.nameKey));
        assert.equals(true, keys.includes(cfg.descKey));
    });

    suite.test('存檔只存最終五維與 parentIds：剝掉中間計算欄位', () => {
        const child = { stats: { str: 70 }, parentIds: ['a', 'b'], latentBonus: 3, cardBonusUsed: 5 } as any;
        const saved = toFinalStatsOnly(child);
        assert.equals(JSON.stringify(['stats', 'parentIds']), JSON.stringify(Object.keys(saved)));
        saved.parentIds.push('z');
        assert.equals(2, child.parentIds.length);
    });


    const WALLET = parseEconomyWalletParams(readJson('assets/resources/data/economy-wallet.provisional.json'))!;
    const listing = (id: string, sellerId: string, price: number): MarketListing => ({
        id, sellerId, itemId: 'good_smithing', count: 1, unitPriceGold: price, buyerId: null, settledAt: null, createdSeason: 1,
    } as MarketListing);
    const eco = (gold: number, personal: Record<string, number>): EconomySaveSlice => ({ treasury: { gold, grain: 0 }, personalGold: { ...personal } });

    suite.test('存檔→讀檔→過季→成交：金額正確（讀檔不丟欄位、成交收稅後守恆）', () => {
        const saved = JSON.stringify(eco(1000, { buyer: 500, seller: 20 }));
        const loaded = guardEconomySlice(JSON.parse(saved));
        assert.equals(1000, loaded.treasury.gold);
        assert.equals(500, loaded.personalGold.buyer);
        const sold = sellMarketListing({
            listings: [listing('L1', 'seller', 200)], economy: loaded, params: WALLET,
            listingId: 'L1', buyerId: 'buyer', settledSeason: 5, eventId: 'E1', timestamp: 1,
        });
        assert.equals(true, sold.ok);
        if (!sold.ok) return;
        assert.equals(10, sold.taxPart);
        assert.equals(152, sold.treasuryPart);
        assert.equals(38, sold.sellerPart);
        assert.equals(300, sold.economy.personalGold.buyer);
        assert.equals(58, sold.economy.personalGold.seller);
        assert.equals(1152, sold.economy.treasury.gold);
        // 回傳數字與實際帳面一致：買方少 200 = 府庫多 152 + 賣方多 38 + 稅 10
        assert.equals(200, (1152 - 1000) + (58 - 20) + sold.taxPart);
    });

    suite.test('自動撮合（matchListing）：武將賣給武將收稅，批次含 market-tax 回收且回傳的入帳數字與批次一致', () => {
        const m = matchListing({
            listings: [listing('L1', 'seller', 200)], listingId: 'L1', buyerId: 'buyer', settledSeason: 5, eventId: 'E', timestamp: 1,
            treasuryShare: 0.8, taxRate: 0.05,
        });
        assert.equals(true, m.ok);
        if (!m.ok) return;
        assert.equals(10, m.taxPart);
        assert.equals(152, m.treasuryPart);
        assert.equals(38, m.sellerPart);
        const applied = applyWalletDeltas(eco(0, { buyer: 500 }), m.batch);
        assert.equals(true, applied.ok);
        if (applied.ok) {
            assert.equals(152, applied.state.treasury.gold);
            assert.equals(38, applied.state.personalGold.seller);
            assert.equals(300, applied.state.personalGold.buyer);
        }
        // 不傳稅率＝舊行為
        const old = matchListing({ listings: [listing('L1', 'seller', 200)], listingId: 'L1', buyerId: 'buyer', settledSeason: 5, eventId: 'E', timestamp: 1, treasuryShare: 0.8 });
        assert.equals(true, old.ok);
        if (old.ok) assert.equals(0, old.taxPart);
    });

    suite.test('自動撮合（MarketTradeTick）：武將作品成交收 5% 稅；NPC 掛單全額入府庫不收稅', () => {
        const PARAMS = parseTradeDecisionParams(readJson('assets/resources/data/general-trade-decision.provisional.json'));
        const CITY: TradeCityProfile = { cityId: 'city_a', specialties: ['good_smithing'], priceOffset: { arms: 1, food: 1 } };
        const GOODS: TradeGoodRef[] = [{ itemId: 'good_smithing', category: 'arms', basePrice: 100 }];
        const gen = (id: string, gold: number, products: any[] = []) => ({ generalId: id, personality: 'Brave' as const, personalGold: gold, products });
        // NPC：府庫收到的 = 成交價
        const npcOut = runMarketTradeSlot({
            season: 4, timestamp: 1, economy: eco(0, { G2: 100000 }), listings: [], records: [],
            generals: [gen('G2', 100000)], city: CITY, goods: GOODS, treasuryGrain: 5000,
            params: PARAMS, treasuryShare: 0.8, taxRate: 0.05, rng: () => 0,
        });
        assert.equals(1, npcOut.report.bought);
        assert.equals(npcOut.newRecords[0].price, npcOut.economy.treasury.gold);
        // 武將作品：府庫八成＋賣方兩成都從扣稅後的淨額分
        const work = { productId: 'P1', itemId: 'good_smithing', kind: 'other', category: 'arms', count: 1, unitPriceGold: 500, work: { workId: 'W-1', skillId: 'smithing', rarity: 'rare' } };
        const out = runMarketTradeSlot({
            season: 4, timestamp: 2, economy: eco(0, { G1: 0, G2: 100000 }), listings: [], records: [],
            generals: [gen('G1', 0, [work]), gen('G2', 100000)], city: CITY, goods: GOODS, treasuryGrain: 5000,
            params: PARAMS, treasuryShare: 0.8, taxRate: 0.05, rng: () => 0,
        });
        const sale = out.newRecords.find((r) => r.sellerId === 'G1');
        assert.equals(true, sale !== undefined);
        if (!sale) return;
        const tax = Math.round(sale.price * 0.05);
        const net = sale.price - tax;
        const treasuryPart = Math.round(net * 0.8);
        assert.equals(true, tax > 0);
        assert.equals(net - treasuryPart, out.economy.personalGold.G1);
        const npcSales = out.newRecords.filter((r) => r.sellerId.startsWith('npc:')).reduce((a, r) => a + r.price, 0);
        assert.equals(npcSales + treasuryPart, out.economy.treasury.gold);
    });

    suite.test('NPC 掛單走手動成交（sellMarketListing）不收稅', () => {
        const sold = sellMarketListing({
            listings: [listing('L1', 'npc:city_a', 200)], economy: eco(0, { buyer: 500 }), params: WALLET,
            listingId: 'L1', buyerId: 'buyer', settledSeason: 5, eventId: 'E2', timestamp: 1,
        });
        assert.equals(true, sold.ok);
        if (sold.ok) assert.equals(0, sold.taxPart);
    });

    suite.test('生子：有傳承卡加成多加（上限 +10）、沒卡與舊行為相同、LUK 上限照舊', () => {
        const person = (id: string, g: '男' | '女') => ({ id, name: id, faction: 'shu', gender: g, age: 30, hp: 1000, vitality: 100, maxVitality: 100, str: 60, int: 60, lea: 60, pol: 60, cha: 60, luk: 40 }) as unknown as BreedingGeneral;
        const make = (cardBonus?: Record<string, number>) => createChild({
            id: 'c', father: person('f', '男'), mother: person('m', '女'), ep: { ep: 80 } as never, factors: [],
            pedigree: {} as never, random: () => 0.5, cardBonus,
        } as never);
        const none = make();
        const noneExplicit = make(undefined);
        assert.equals(none.str, noneExplicit.str);
        const card = make({ str: 4, int: 25, luk: 50 });
        assert.equals((none.str ?? 0) + 4, card.str);
        assert.equals((none.int ?? 0) + 10, card.int);
        assert.equals(none.pol, card.pol);
        // LUK 仍被上限夾住：加成不會讓 LUK 超過沒加成時的上限
        assert.equals(true, (card.luk ?? 0) >= (none.luk ?? 0));
        assert.equals(true, (card.luk ?? 0) <= 100);
    });

    return suite;
}
