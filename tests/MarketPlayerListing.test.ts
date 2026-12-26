/**
 * PlayerMarketListing — 玩家上架與府庫黃金買進純函式測試（PROG-2-12510）
 *
 * 驗證：上架庫存不足／價格不合法拒絕；上架產生未成交掛單（賣家 player）；
 * 府庫買進扣全額、賣家加全額（守恆）；買自己、已成交、府庫未建、黃金不足皆拒絕且狀態不變。
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { createListing } from '../assets/scripts/core/economy/MarketListingModel';
import { planPlayerListing, planSilverPurchase, PLAYER_SELLER_ID } from '../assets/scripts/core/economy/PlayerMarketListing';
import type { EconomySaveSlice, MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';

function listingOf(id: string, sellerId = 'general-a', count = 3, unitPriceGold = 20): MarketListing {
    const made = createListing({ id, sellerId, itemId: 'tea', count, unitPriceGold, createdSeason: 1 });
    if (!made.ok) throw new Error('listing fixture failed');
    return made.listing;
}

function economyWith(gold: number, sellerGold = 0): EconomySaveSlice {
    return { treasury: { gold, grain: 0 }, personalGold: { 'general-a': sellerGold } };
}

export function createPlayerMarketListingSuite(): TestSuite {
    const suite = new TestSuite('PlayerMarketListing (玩家上架／家族銀兩買進 PROG-2-12510)');

    suite.test('上架：庫存不足、數量或單價不合法皆拒絕', () => {
        const base = { listingId: 'player:3:1', itemId: 'tea', season: 3 };
        const short = planPlayerListing({ ...base, count: 5, unitPriceGold: 10, stock: 4 });
        assert.equals(false, short.ok);
        assert.equals('no-stock', (short as { reason: string }).reason);
        const zero = planPlayerListing({ ...base, count: 0, unitPriceGold: 10, stock: 4 });
        assert.equals('bad-count', (zero as { reason: string }).reason);
        const free = planPlayerListing({ ...base, count: 2, unitPriceGold: 0, stock: 4 });
        assert.equals('bad-price', (free as { reason: string }).reason);
    });

    suite.test('上架：成功產生未成交掛單，賣家為玩家', () => {
        const res = planPlayerListing({ listingId: 'player:3:1', itemId: 'tea', count: 2, unitPriceGold: 15, season: 3, stock: 5 });
        assert.equals(true, res.ok);
        if (!res.ok) return;
        assert.equals(PLAYER_SELLER_ID, res.listing.sellerId);
        assert.equals(null, res.listing.settledAt);
        assert.equals(null, res.listing.buyerId);
        assert.equals(3, res.listing.createdSeason);
    });

    suite.test('銀兩買進：付兩倍標價、府庫不動、賣家私房加原單位全額，掛單標記成交', () => {
        const listings = [listingOf('L1', 'general-a', 3, 20)];
        const res = planSilverPurchase({ listings, economy: economyWith(100, 5), silverBalance: 120, listingId: 'L1', settledSeason: 4 });
        assert.equals(true, res.ok);
        if (!res.ok) return;
        assert.equals(120, res.price);
        assert.equals(100, res.economy.treasury.gold);
        assert.equals(65, res.economy.personalGold['general-a']);
        assert.equals(4, res.listings[0].settledAt as number);
        assert.equals(PLAYER_SELLER_ID, res.listings[0].buyerId as string);
        // 輸入不被修改
        assert.equals(null, listings[0].settledAt);
    });

    suite.test('銀兩買進拒絕：找不到、已成交、未開帳、銀兩不足、買自己的掛單', () => {
        const listings = [listingOf('L1')];
        const buy = (list: MarketListing[], economy: EconomySaveSlice | null, listingId: string, silverBalance = 1000) =>
            planSilverPurchase({ listings: list, economy, silverBalance, listingId, settledSeason: 4 }) as { reason: string };
        assert.equals('not-found', buy(listings, economyWith(100), 'NOPE').reason);
        assert.equals('already-settled', buy([{ ...listingOf('L2'), settledAt: 2, buyerId: 'x' }], economyWith(100), 'L2').reason);
        assert.equals('no-treasury', buy(listings, null, 'L1').reason);
        assert.equals('insufficient-silver', buy(listings, economyWith(100), 'L1', 119).reason);
        assert.equals('self-listing', buy([listingOf('L3', PLAYER_SELLER_ID)], economyWith(100), 'L3').reason);
    });

    return suite;
}
