/**
 * MarketListingModel — 掛單撮合純模型測試（P23-E02，PROG-2-10624）
 *
 * 驗證：未成交欄位為 null、撮合分帳 1.0 與 0.8（府庫／賣家）、守恆（經 applyWalletDeltas）、
 * 重複成交與自買拒絕、餘額不足整批不變、輸入掛單表不被修改。
 * 不經 run-cli.ts 註冊（由 X02 統一註冊）。
 */
import { assert, TestSuite } from './TestRunner';
import { applyWalletDeltas, createEmptyWalletState } from '../assets/scripts/core/economy/EconomyWalletModel';
import { createListing, listingPrice, matchListing } from '../assets/scripts/core/economy/MarketListingModel';
import { EconomySaveSlice } from '../assets/scripts/core/shared-base/SharedBaseTypes';

function makeListing(overrides: Partial<Parameters<typeof createListing>[0]> = {}) {
    const made = createListing({
        id: 'L-1',
        sellerId: 'seller',
        itemId: 'silk',
        count: 4,
        unitPriceGold: 25,
        createdSeason: 3,
        ...overrides,
    });
    assert.equals(true, made.ok);
    if (!made.ok) throw new Error('listing fixture failed');
    return made.listing;
}

function funded(gold: number): EconomySaveSlice {
    return { treasury: { gold: 0, grain: 0 }, personalGold: { buyer: gold } };
}

export function createMarketListingModelSuite(): TestSuite {
    const suite = new TestSuite('MarketListingModel (掛單撮合純模型 PROG-2-10624)');

    suite.test('建立掛單：未成交欄位 buyerId、settledAt 為 null；欄位不合法即拒絕', () => {
        const listing = makeListing();
        assert.equals(null, listing.buyerId);
        assert.equals(null, listing.settledAt);
        assert.equals(100, listingPrice(listing));
        assert.equals(false, createListing({ id: 'L-2', sellerId: 's', itemId: 'silk', count: 0, unitPriceGold: 25, createdSeason: 1 }).ok);
        assert.equals(false, createListing({ id: 'L-3', sellerId: 's', itemId: 'silk', count: 1, unitPriceGold: 0, createdSeason: 1 }).ok);
        assert.equals(false, createListing({ id: '', sellerId: 's', itemId: 'silk', count: 1, unitPriceGold: 1, createdSeason: 1 }).ok);
    });

    suite.test('撮合（府庫 100%）：全部成交款進府庫，賣方得 0，買方扣款＝售價，守恆成立', () => {
        const listings = [makeListing()];
        const result = matchListing({ listings, listingId: 'L-1', buyerId: 'buyer', settledSeason: 5, eventId: 'M-1', timestamp: 1, treasuryShare: 1.0 });
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(100, result.treasuryPart);
        assert.equals(0, result.sellerPart);
        const applied = applyWalletDeltas(funded(200), result.batch);
        assert.equals(true, applied.ok);
        if (!applied.ok) return;
        assert.equals(100, applied.state.treasury.gold);
        assert.equals(100, applied.state.personalGold.buyer);
        assert.equals(undefined, applied.state.personalGold.seller);
    });

    suite.test('撮合（府庫 80%）：府庫 80、賣家 20，合計等於售價', () => {
        const result = matchListing({ listings: [makeListing()], listingId: 'L-1', buyerId: 'buyer', settledSeason: 5, eventId: 'M-2', timestamp: 1, treasuryShare: 0.8 });
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals(80, result.treasuryPart);
        assert.equals(20, result.sellerPart);
        const applied = applyWalletDeltas(funded(100), result.batch);
        assert.equals(true, applied.ok);
        if (!applied.ok) return;
        assert.equals(80, applied.state.treasury.gold);
        assert.equals(20, applied.state.personalGold.seller);
        assert.equals(0, applied.state.personalGold.buyer);
    });

    suite.test('撮合後掛單表更新 buyerId 與 settledAt，輸入表不被修改', () => {
        const listings = [makeListing()];
        const result = matchListing({ listings, listingId: 'L-1', buyerId: 'buyer', settledSeason: 5, eventId: 'M-3', timestamp: 1, treasuryShare: 1.0 });
        assert.equals(true, result.ok);
        if (!result.ok) return;
        assert.equals('buyer', result.matched.buyerId);
        assert.equals(5, result.matched.settledAt);
        assert.equals(null, listings[0].buyerId);
        assert.equals(null, listings[0].settledAt);
    });

    suite.test('重複成交、自買、找不到掛單皆拒絕', () => {
        const first = matchListing({ listings: [makeListing()], listingId: 'L-1', buyerId: 'buyer', settledSeason: 5, eventId: 'M-4', timestamp: 1, treasuryShare: 1.0 });
        assert.equals(true, first.ok);
        if (!first.ok) return;
        const again = matchListing({ listings: first.listings, listingId: 'L-1', buyerId: 'other', settledSeason: 6, eventId: 'M-5', timestamp: 2, treasuryShare: 1.0 });
        assert.equals('already-settled', again.ok ? 'ok' : again.reason);
        const self = matchListing({ listings: [makeListing()], listingId: 'L-1', buyerId: 'seller', settledSeason: 5, eventId: 'M-6', timestamp: 1, treasuryShare: 1.0 });
        assert.equals('self-trade', self.ok ? 'ok' : self.reason);
        const missing = matchListing({ listings: [makeListing()], listingId: 'L-99', buyerId: 'buyer', settledSeason: 5, eventId: 'M-7', timestamp: 1, treasuryShare: 1.0 });
        assert.equals('listing-not-found', missing.ok ? 'ok' : missing.reason);
    });

    suite.test('買方餘額不足：分錄由 applyWalletDeltas 整批拒絕，狀態不變', () => {
        const result = matchListing({ listings: [makeListing()], listingId: 'L-1', buyerId: 'buyer', settledSeason: 5, eventId: 'M-8', timestamp: 1, treasuryShare: 1.0 });
        assert.equals(true, result.ok);
        if (!result.ok) return;
        const state = funded(50);
        const applied = applyWalletDeltas(state, result.batch);
        assert.equals('insufficient-balance', applied.ok ? 'ok' : applied.reason);
        assert.equals(50, state.personalGold.buyer);
        assert.equals(0, state.treasury.gold);
    });

    suite.test('空存檔分區亦可成交（府庫由 0 起算）', () => {
        const result = matchListing({ listings: [makeListing({ count: 1, unitPriceGold: 10 })], listingId: 'L-1', buyerId: 'buyer', settledSeason: 1, eventId: 'M-9', timestamp: 1, treasuryShare: 1.0 });
        assert.equals(true, result.ok);
        if (!result.ok) return;
        const state: EconomySaveSlice = { ...createEmptyWalletState(), personalGold: { buyer: 10 } };
        const applied = applyWalletDeltas(state, result.batch);
        assert.equals(true, applied.ok);
    });

    return suite;
}
