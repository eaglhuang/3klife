/**
 * NpcMarketSettlement — NPC 買家季末採購的資金與成交、食材退款記錄測試（PROG-2-10914 審查修正）
 *
 * 驗證：
 *   - 每筆採購以「特產 NPC」外部注入入帳（有 ledger、reason 含標籤），總額＝成交總額，府庫＋賣家＝注入總額（守恆）。
 *   - 成交失敗的那筆注入撤回，NPC 買方殘金歸零，其餘成交不受影響。
 *   - 空計畫仍會把 NPC 殘金歸府庫（內部轉移，分錄淨額 0）。
 *   - 食材退款（REFUND）失敗的品項會回傳給呼叫端記錄，成功的不列入。
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { createListing } from '../assets/scripts/core/economy/MarketListingModel';
import { sellMarketListing } from '../assets/scripts/core/economy/MarketListingStore';
import { settleNpcMarketPurchases, type NpcMarketSettleApi } from '../assets/scripts/core/economy/NpcMarketSettlement';
import { refundConsumedItems } from '../assets/scripts/core/economy/LifeProductStock';
import type { NpcPurchase } from '../assets/scripts/core/economy/NpcMarketBuyer';
import type { EconomySaveSlice, MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import type { EconomyWalletParams } from '../assets/scripts/core/economy/EconomyWalletModel';

const BUYER = 'npc:market-buyer';
const PARAMS: EconomyWalletParams = { saleTreasuryShare: 0.8, foodToGrainRatePerUnit: 10 };

function listingOf(id: string, sellerId: string, count: number, unitPriceGold: number): MarketListing {
    const made = createListing({ id, sellerId, itemId: 'silk', count, unitPriceGold, createdSeason: 1 });
    if (!made.ok) throw new Error('listing fixture failed');
    return made.listing;
}

function purchaseOf(listing: MarketListing): NpcPurchase {
    return {
        listingId: listing.id,
        sellerId: listing.sellerId,
        itemId: listing.itemId,
        count: listing.count,
        unitPriceGold: listing.unitPriceGold,
        priceGold: listing.count * listing.unitPriceGold,
    };
}

/** 假的市場：market.list.sell 以真的 sellMarketListing 結算；failIds 內的掛單模擬成交失敗。 */
class FakeMarket {
    public economy: EconomySaveSlice = { treasury: { gold: 0, grain: 0 }, personalGold: {} };
    public listings: MarketListing[];
    constructor(listings: MarketListing[], private readonly failIds: Set<string> = new Set()) {
        this.listings = listings;
    }
    public readonly api: NpcMarketSettleApi = {
        cmd: async (name: string, args: Record<string, unknown>) => {
            if (name !== 'market.list.sell') return { ok: false };
            const listingId = String(args.listingId);
            if (this.failIds.has(listingId)) return { ok: false };
            const sold = sellMarketListing({
                listings: this.listings,
                economy: this.economy,
                params: PARAMS,
                listingId,
                buyerId: String(args.buyerId),
                settledSeason: 3,
                eventId: String(args.eventId),
                timestamp: Number(args.timestamp),
            });
            if (!sold.ok) return { ok: false };
            this.economy = sold.economy;
            this.listings = sold.listings;
            return { ok: true };
        },
    };
}

function totalGold(economy: EconomySaveSlice): number {
    return economy.treasury.gold + Object.values(economy.personalGold).reduce((sum, v) => sum + v, 0);
}

export function createNpcMarketSettlementSuite(): TestSuite {
    const suite = new TestSuite('NpcMarketSettlement (NPC 採購資金 ledger／失敗歸零／殘金歸府庫／退款記錄 PROG-2-10914)');

    suite.test('NPC 付款：每筆為特產 NPC 外部注入（有 ledger、標籤正確），總額守恆（府庫＋賣家＝注入）', async () => {
        const a = listingOf('A', 'seller', 2, 25);
        const b = listingOf('B', 'seller', 1, 30);
        const market = new FakeMarket([a, b]);
        const result = await settleNpcMarketPurchases({
            api: market.api, buyerId: BUYER, season: 4, timestamp: 9,
            purchases: [purchaseOf(a), purchaseOf(b)],
            economy: () => market.economy, setEconomy: (next) => { market.economy = next; },
        });
        assert.equals(2, result.bought);
        assert.equals(80, result.gold);
        assert.equals(0, result.failed.length);

        const external = result.ledger.filter((entry) => entry.externalSource !== undefined);
        assert.equals(2, external.length);
        assert.equals(80, external.reduce((sum, entry) => sum + entry.delta, 0));
        assert.equals(true, external.every((entry) => entry.externalSource === 'specialty-npc' && entry.reason.includes('特產 NPC')));

        assert.equals(64, market.economy.treasury.gold);
        assert.equals(16, market.economy.personalGold.seller);
        assert.equals(0, market.economy.personalGold[BUYER] ?? 0);
        assert.equals(80, totalGold(market.economy));
        assert.equals(true, market.listings.every((l) => l.settledAt !== null));
    });

    suite.test('成交失敗：該筆注入撤回、NPC 殘金歸零，其餘成交照常；不留下未入帳的金額', async () => {
        const a = listingOf('A', 'seller', 2, 25);
        const b = listingOf('B', 'seller', 1, 30);
        const market = new FakeMarket([a, b], new Set(['B']));
        const result = await settleNpcMarketPurchases({
            api: market.api, buyerId: BUYER, season: 4, timestamp: 9,
            purchases: [purchaseOf(a), purchaseOf(b)],
            economy: () => market.economy, setEconomy: (next) => { market.economy = next; },
        });
        assert.equals(1, result.bought);
        assert.equals(50, result.gold);
        assert.equals(JSON.stringify(['B']), JSON.stringify(result.failed));
        assert.equals(0, market.economy.personalGold[BUYER] ?? 0);
        assert.equals(40, market.economy.treasury.gold);
        assert.equals(50, totalGold(market.economy));
        assert.equals(null, market.listings.find((l) => l.id === 'B')?.settledAt ?? null);
        assert.equals(1, result.ledger.filter((entry) => entry.externalSource !== undefined).length);
    });

    suite.test('空計畫：NPC 殘金仍歸府庫（內部轉移，分錄淨額 0）', async () => {
        const market = new FakeMarket([]);
        market.economy = { treasury: { gold: 5, grain: 0 }, personalGold: { [BUYER]: 37 } };
        const result = await settleNpcMarketPurchases({
            api: market.api, buyerId: BUYER, season: 5, timestamp: 9,
            purchases: [],
            economy: () => market.economy, setEconomy: (next) => { market.economy = next; },
        });
        assert.equals(0, result.bought);
        assert.equals(37, result.swept);
        assert.equals(0, market.economy.personalGold[BUYER] ?? 0);
        assert.equals(42, market.economy.treasury.gold);
        assert.equals(0, result.ledger.reduce((sum, entry) => sum + entry.delta, 0));
        assert.equals(true, result.ledger.every((entry) => entry.externalSource === undefined));
    });

    suite.test('食材退款：REFUND 失敗（回傳 ok=false 或拋例外）的品項列入記錄，成功的不列入，且不中斷其餘退款', async () => {
        const calls: Array<{ itemId: string; qty: unknown; source: unknown }> = [];
        const api = {
            cmd: async (_name: string, args: unknown) => {
                const { itemId, qty, source } = args as { itemId: string; qty: unknown; source: unknown };
                calls.push({ itemId, qty, source });
                if (itemId === 'food_b') return { ok: false };
                if (itemId === 'food_c') throw new Error('network');
                return { ok: true };
            },
        };
        const lost = await refundConsumedItems(api, [
            { itemId: 'food_a', count: 2 },
            { itemId: 'food_b', count: 3 },
            { itemId: 'food_c', count: 1 },
        ], 'season-food:7');
        assert.equals(JSON.stringify([{ itemId: 'food_b', count: 3 }, { itemId: 'food_c', count: 1 }]), JSON.stringify(lost));
        assert.equals(3, calls.length);
        assert.equals(true, calls.every((c) => c.source === 'REFUND'));
    });

    return suite;
}
