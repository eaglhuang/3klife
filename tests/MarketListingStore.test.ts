/**
 * MarketListingStore — 掛單寫入、成交入口、背包快照與 market.list.* 命令測試（PROG-2-10883）
 *
 * 驗證：同 id 掛單略過不覆蓋；成交分帳府庫八成、賣家兩成且守恆；失敗（已成交、自買、餘額不足）狀態不變；
 * 背包快照同步扣減、不足拒絕、不寫入；食材換糧草在快照上判定；命令層回傳業務拒絕與寫回宿主。
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { createListing } from '../assets/scripts/core/economy/MarketListingModel';
import { appendListingsUnique, createSnapshotInventoryPort, sellMarketListing } from '../assets/scripts/core/economy/MarketListingStore';
import { settleFoodToGrain, type FoodDisposition } from '../assets/scripts/core/economy/LifeProductStock';
import type { EconomySaveSlice, MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import type { EconomyWalletParams } from '../assets/scripts/core/economy/EconomyWalletModel';
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerMarketCommands, type MarketHost } from '../assets/scripts/core/api/localserver/MarketCommands';

const PARAMS: EconomyWalletParams = { saleTreasuryShare: 0.8, foodToGrainRatePerUnit: 10 };

function listingOf(id: string, sellerId = 'seller', count = 4, unitPriceGold = 25): MarketListing {
    const made = createListing({ id, sellerId, itemId: 'silk', count, unitPriceGold, createdSeason: 2 });
    if (!made.ok) throw new Error('listing fixture failed');
    return made.listing;
}

function fundedEconomy(gold: number): EconomySaveSlice {
    return { treasury: { gold: 0, grain: 0 }, personalGold: { buyer: gold } };
}

export function createMarketListingStoreSuite(): TestSuite {
    const suite = new TestSuite('MarketListingStore (掛單寫入／成交入口／背包快照 PROG-2-10883)');

    suite.test('掛單寫入：同 id 已存在者略過且既有掛單不被覆蓋；輸入不被修改', () => {
        const existing = [listingOf('A', 'seller', 4, 25)];
        const incoming = [listingOf('A', 'other', 9, 99), listingOf('B')];
        const merged = appendListingsUnique(existing, incoming);
        assert.equals(JSON.stringify(['A', 'B']), JSON.stringify(merged.listings.map((l) => l.id)));
        assert.equals('seller', merged.listings[0].sellerId);
        assert.equals(JSON.stringify(['B']), JSON.stringify(merged.added.map((l) => l.id)));
        assert.equals(JSON.stringify(['A']), JSON.stringify(merged.skippedIds));
        assert.equals(1, existing.length);
    });

    suite.test('成交分帳（府庫 0.8）：買方扣 100，府庫 80、賣家 20，掛單標記成交且守恆', () => {
        const listings = [listingOf('L-1')];
        const sold = sellMarketListing({
            listings, economy: fundedEconomy(200), params: PARAMS, listingId: 'L-1', buyerId: 'buyer',
            settledSeason: 5, eventId: 'sale:1', timestamp: 1,
        });
        assert.equals(true, sold.ok);
        if (!sold.ok) return;
        assert.equals(100, sold.price);
        assert.equals(80, sold.treasuryPart);
        assert.equals(20, sold.sellerPart);
        assert.equals(80, sold.economy.treasury.gold);
        assert.equals(100, sold.economy.personalGold.buyer);
        assert.equals(20, sold.economy.personalGold.seller);
        assert.equals(5, sold.listings[0].settledAt);
        assert.equals('buyer', sold.listings[0].buyerId);
        assert.equals(null, listings[0].settledAt);
    });

    suite.test('成交拒絕：已成交、自買、掛單不存在、餘額不足都不改狀態', () => {
        const economy = fundedEconomy(50);
        const listings = [listingOf('L-1')];
        const broke = sellMarketListing({ listings, economy, params: PARAMS, listingId: 'L-1', buyerId: 'buyer', settledSeason: 3, eventId: 'sale:2', timestamp: 1 });
        assert.equals(false, broke.ok);
        assert.equals(50, economy.personalGold.buyer);
        assert.equals(null, listings[0].settledAt);

        const self = sellMarketListing({ listings, economy: fundedEconomy(500), params: PARAMS, listingId: 'L-1', buyerId: 'seller', settledSeason: 3, eventId: 'sale:3', timestamp: 1 });
        assert.equals(false, self.ok);
        if (!self.ok) assert.equals('self-trade', self.reason);

        const missing = sellMarketListing({ listings, economy, params: PARAMS, listingId: 'nope', buyerId: 'buyer', settledSeason: 3, eventId: 'sale:4', timestamp: 1 });
        assert.equals(false, missing.ok);
        if (!missing.ok) assert.equals('listing-not-found', missing.reason);

        const first = sellMarketListing({ listings, economy: fundedEconomy(500), params: PARAMS, listingId: 'L-1', buyerId: 'buyer', settledSeason: 3, eventId: 'sale:5', timestamp: 1 });
        assert.equals(true, first.ok);
        if (!first.ok) return;
        const again = sellMarketListing({ listings: first.listings, economy: first.economy, params: PARAMS, listingId: 'L-1', buyerId: 'buyer2', settledSeason: 4, eventId: 'sale:6', timestamp: 2 });
        assert.equals(false, again.ok);
        if (!again.ok) assert.equals('already-settled', again.reason);
    });

    suite.test('背包快照：countOf 讀快照、consume 同步扣減並記錄、不足拒絕、grant 一律拒絕', () => {
        const port = createSnapshotInventoryPort({ food_a: 5 });
        assert.equals(5, port.countOf('food_a'));
        assert.equals(0, port.countOf('missing'));
        assert.equals('ok', port.consume('food_a', 3).code);
        assert.equals(2, port.countOf('food_a'));
        assert.equals('refused', port.consume('food_a', 3).code);
        assert.equals('refused', port.grant('food_a', 1).code);
        assert.equals(JSON.stringify([{ itemId: 'food_a', count: 3 }]), JSON.stringify(port.consumedLog()));
    });

    suite.test('食材換糧草：在快照上判定，府庫糧草 = 數量 × 比率，扣貨清單正確；快照不足整批不動', () => {
        const entries: FoodDisposition[] = [
            { goodId: 'fish', itemId: 'food_fish', count: 3, mode: 'to_grain', policy: 'toGrain', grainRate: 10 },
        ];
        const enough = settleFoodToGrain({
            eventId: 'food:1', timestamp: 1, state: { treasury: { gold: 0, grain: 7 }, personalGold: {} },
            inventory: createSnapshotInventoryPort({ food_fish: 3 }), entries,
        });
        assert.equals(true, enough.ok);
        if (!enough.ok) return;
        assert.equals(37, enough.state.treasury.grain);
        assert.equals(30, enough.grainGained);
        assert.equals(JSON.stringify([{ itemId: 'food_fish', count: 3 }]), JSON.stringify(enough.consumed));

        const short = settleFoodToGrain({
            eventId: 'food:2', timestamp: 1, state: { treasury: { gold: 0, grain: 7 }, personalGold: {} },
            inventory: createSnapshotInventoryPort({ food_fish: 2 }), entries,
        });
        assert.equals(false, short.ok);
        if (!short.ok) assert.equals('insufficient-item', short.reason);
    });

    suite.test('命令層：market.list.add 寫回掛單表、重複 id 回 ok=false；market.list.sell 成交寫回經濟與掛單', async () => {
        let listings: MarketListing[] = [];
        let economy: EconomySaveSlice = fundedEconomy(300);
        const host: MarketHost = {
            listings: () => listings,
            setListings: (next) => { listings = next; },
            economy: () => economy,
            setEconomy: (next) => { economy = next; },
            walletParams: () => PARAMS,
            currentSeason: () => 6,
        };
        const adapter = new LocalApiAdapter();
        registerMarketCommands(adapter, () => host);

        const added = await adapter.cmd<{ ok: boolean }>('market.list.add', { id: 'L-9', sellerId: 'seller', itemId: 'silk', count: 2, unitPriceGold: 50 });
        assert.equals(true, added.ok);
        if (added.ok) assert.equals(true, (added.result as { ok: boolean }).ok);
        assert.equals(6, listings[0].createdSeason);

        const dup = await adapter.cmd<{ ok: boolean; reason?: string }>('market.list.add', { id: 'L-9', sellerId: 'seller', itemId: 'silk', count: 2, unitPriceGold: 50 });
        assert.equals(true, dup.ok);
        if (dup.ok) assert.equals('duplicate-id', dup.result.reason);

        const sold = await adapter.cmd<{ ok: boolean; price?: number; treasuryPart?: number; sellerPart?: number }>('market.list.sell', {
            listingId: 'L-9', buyerId: 'buyer', eventId: 'sale:cmd', timestamp: 10,
        });
        assert.equals(true, sold.ok);
        if (sold.ok) {
            assert.equals(100, sold.result.price);
            assert.equals(80, sold.result.treasuryPart);
            assert.equals(20, sold.result.sellerPart);
        }
        assert.equals(80, economy.treasury.gold);
        assert.equals(6, listings[0].settledAt);

        const open = await adapter.query<{ listings: MarketListing[] }>('market.list.query', {});
        assert.equals(true, open.ok);
        if (open.ok) assert.equals(0, open.result.listings.length);
    });

    return suite;
}
