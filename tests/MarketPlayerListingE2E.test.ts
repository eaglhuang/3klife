import { playerSaleSilver } from '../assets/scripts/core/economy/PlayerMarketListing';
import { applyWalletDeltas, buildSaleDeltas } from '../assets/scripts/core/economy/EconomyWalletModel';
/**
 * MarketPlayerListingE2E.test.ts — 玩家上架／府庫黃金買進走真實背包路徑（PROG-2-12510）
 *
 * 不啟動 Cocos：GameSession + createLocalApi + MemoryStorageAdapter 真實接線（接法同 PayrollGiftE2E）。
 * 驗證：playerStockedGoods 只列有庫存者；listPlayerGoods 扣庫存並寫入掛單（賣家 player）；
 * 庫存不足不扣不寫；buyMarketListing 府庫扣款、賣家加錢、買到的貨入庫、掛單標成交；黃金不足／府庫未建不入庫。
 * 府庫與他人掛單只能以私有欄位注入（同 PayrollGiftE2E 的做法）。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { SilverRoutedWallet } from '../assets/scripts/core/api/localserver/SilverWalletPort';
import familyJson from '../assets/resources/data/family-config.json';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';
import { PLAYER_SELLER_ID } from '../assets/scripts/core/economy/PlayerMarketListing';
import { marketSeasonUnitCap, parseNpcMarketBuyParams, planNpcMarketPurchases, playerUnitsLeft, splitPlayerLots } from '../assets/scripts/core/economy/NpcMarketBuyer';
import { runMarketTradeSlot } from '../assets/scripts/core/economy/MarketTradeTick';
import { parseTradeDecisionParams } from '../assets/scripts/core/economy/GeneralTradeDecision';
import rawNpcBuy from '../assets/resources/data/npc-market-buyer.provisional.json';
import rawTrade from '../assets/resources/data/general-trade-decision.provisional.json';
import type { EconomySaveSlice, MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';

const GOOD_ID = 'good_smithing';
const ITEM_ID = productItemIdOf(GOOD_ID, DEFAULT_PRODUCT_STOCK_CONFIG);

class FakeWallet implements WalletAuthority {
    public balance(): number { return 0; }
    public spend(): boolean { return false; }
    public snapshot(): Record<string, number> { return {}; }
    public credit(): void { /* 不用 */ }
}

interface Rig { session: GameSession; api: ReturnType<typeof createLocalApi>['api']; }

function makeRig(adapter: MemoryStorageAdapter = new MemoryStorageAdapter()): Rig {
    const store = new PlayerSaveService(adapter);
    const bundle = createLocalApi(store, { now: () => 1_000 });
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(store);
    session.setRandomSource(() => 0.4);
    session.configureFamily(familyJson);
    bundle.setWallet(new SilverRoutedWallet(new FakeWallet(), session.silverLedger));
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    return { session, api: bundle.api };
}

async function stock(rig: Rig, qty: number): Promise<void> {
    const res = await rig.api.cmd('item.grant', { itemId: ITEM_ID, qty, source: 'REWARD' });
    if (res.ok === false) throw new Error('item.grant 失敗');
}

async function countOf(rig: Rig): Promise<number> {
    const res = await rig.api.cmd<{ count: number }>('item.count', { itemId: ITEM_ID });
    return res.ok === true ? res.result.count : -1;
}

function inject(session: GameSession, economy: EconomySaveSlice | null, listings: MarketListing[]): void {
    const s = session as unknown as { _economy: EconomySaveSlice | null; _marketListings: MarketListing[] };
    s._economy = economy;
    s._marketListings = listings;
}

const OTHER: MarketListing = { id: 'npc:1', sellerId: 'gen_x', itemId: ITEM_ID, count: 2, unitPriceGold: 30, buyerId: null, createdSeason: 0, settledAt: null };

export function createMarketPlayerListingE2ESuite(): TestSuite {
    const suite = new TestSuite('MarketPlayerListingE2E (玩家上架／買進真實背包 PROG-2-12510)');

    suite.test('寄售每季上限：武將與 NPC 合計不超過市集需求件數（9），下一季重算', async () => {
        const params = parseNpcMarketBuyParams(rawNpcBuy);
        const cap = marketSeasonUnitCap(params);
        assert.equals(9, cap);
        const lot = (i: number, settledAt: number | null = null): MarketListing => ({ id: `player:0:${i}`, sellerId: PLAYER_SELLER_ID, itemId: ITEM_ID, count: 1, unitPriceGold: 30, buyerId: settledAt === null ? null : 'gen_x', createdSeason: 0, settledAt });
        const listings = Array.from({ length: 20 }, (_, i) => lot(i, i < 7 ? 0 : null));
        assert.equals(2, playerUnitsLeft(listings, 0, params));
        assert.equals(cap, playerUnitsLeft(listings, 1, params));
        const npcPlan = planNpcMarketPurchases(listings, params, { citizenCount: params.defaultCitizenCount, priceFactor: 1, playerUnitsLeft: 2 });
        assert.equals(2, npcPlan.units);
        const generals = ['a', 'b', 'c', 'd'].map((generalId) => ({ generalId, personality: 'Brave' as const, personalGold: 1000, products: [] }));
        const out = runMarketTradeSlot({
            season: 0, timestamp: 1, economy: { treasury: { gold: 0, grain: 999 }, personalGold: { a: 1000, b: 1000, c: 1000, d: 1000 } },
            listings, records: [], generals, city: { cityId: 'home', specialties: [], priceOffset: {} }, goods: [], treasuryGrain: 999,
            params: parseTradeDecisionParams(rawTrade), treasuryShare: 0.8, playerUnitsLeft: 2, rng: () => 0,
        });
        assert.equals(2, out.report.bought);
    });

    suite.test('超過每季上限的舊掛單拆筆後跨季全部賣完（含超出 NPC 預算的單）', async () => {
        const params = parseNpcMarketBuyParams(rawNpcBuy);
        const old = (id: string, count: number, unitPriceGold: number): MarketListing => ({ id, sellerId: PLAYER_SELLER_ID, itemId: ITEM_ID, count, unitPriceGold, buyerId: null, createdSeason: 0, settledAt: null });
        let board = [old('player:0:1', 25, 30), old('player:0:2', 9, 40), OTHER];
        for (let season = 1; season <= 10; season++) {
            board = splitPlayerLots(board, params);
            const plan = planNpcMarketPurchases(board, params, { citizenCount: params.defaultCitizenCount, priceFactor: 1, playerUnitsLeft: playerUnitsLeft(board, season, params) });
            assert.isTrue(plan.purchases.filter((p) => p.sellerId === PLAYER_SELLER_ID).reduce((n, p) => n + p.count, 0) <= 9);
            const bought = new Set(plan.purchases.map((p) => p.listingId));
            board = board.map((l) => (bought.has(l.id) ? { ...l, buyerId: params.buyerId, settledAt: season } : l));
        }
        const mine = board.filter((l) => l.sellerId === PLAYER_SELLER_ID);
        assert.equals(34, mine.reduce((n, l) => n + l.count, 0));
        assert.equals(0, mine.filter((l) => l.settledAt === null).length);
        assert.equals(mine.length, new Set(mine.map((l) => l.id)).size);
    });

    suite.test('playerSeasonSellLeft：本季還能賣的件數扣掉本季已成交的玩家掛單', async () => {
        const rig = makeRig();
        assert.equals(9, rig.session.playerSeasonSellLeft);
        inject(rig.session, null, [{ ...OTHER, id: 'player:0:1', sellerId: PLAYER_SELLER_ID, count: 4, buyerId: 'gen_x', settledAt: 0 }]);
        assert.equals(5, rig.session.playerSeasonSellLeft);
    });

    suite.test('playerStockedGoods：無庫存不列、有庫存才列', async () => {
        const rig = makeRig();
        assert.equals(0, (await rig.session.playerStockedGoods()).length);
        await stock(rig, 3);
        const rows = await rig.session.playerStockedGoods();
        assert.equals(1, rows.length);
        assert.equals(GOOD_ID, rows[0].goodId);
        assert.equals(3, rows[0].count);
    });

    suite.test('listPlayerGoods：扣庫存並寫入玩家掛單；庫存不足不扣不寫', async () => {
        const rig = makeRig();
        await stock(rig, 3);
        const ok = await rig.session.listPlayerGoods(GOOD_ID, 2, 40);
        assert.equals(true, ok.ok);
        assert.equals(1, await countOf(rig));
        const mine = rig.session.marketListings.filter((l) => l.sellerId === PLAYER_SELLER_ID);
        assert.equals(1, mine.length);
        assert.equals(2, mine[0].count);
        assert.equals(null, mine[0].settledAt);
        const over = await rig.session.listPlayerGoods(GOOD_ID, 5, 40);
        assert.equals(false, over.ok);
        assert.equals(1, await countOf(rig));
        assert.equals(1, rig.session.marketListings.length);
    });

    suite.test('buyMarketListing：扣家族銀兩兩倍標價、府庫不動、賣家加私房、貨入庫、掛單成交', async () => {
        const rig = makeRig();
        inject(rig.session, { treasury: { gold: 100, grain: 0 }, personalGold: { gen_x: 5 } }, [{ ...OTHER }]);
        const before = rig.session.silverLedger.silverBalance();
        const res = await rig.session.buyMarketListing('npc:1');
        assert.equals(true, res.ok);
        assert.equals(120, (res as { price: number }).price);
        assert.equals(before - 120, rig.session.silverLedger.silverBalance());
        assert.equals(100, rig.session.treasuryGold as number);
        assert.equals(65, rig.session.economySlice!.personalGold['gen_x']);
        assert.equals(2, await countOf(rig));
        assert.equals(true, rig.session.marketListings[0].settledAt !== null);
    });

    suite.test('buyMarketListing：銀兩不足、未開帳、重複購買皆不入庫、狀態不變', async () => {
        const rig = makeRig();
        inject(rig.session, { treasury: { gold: 500, grain: 0 }, personalGold: {} }, [{ ...OTHER }]);
        const all = rig.session.silverLedger.silverBalance();
        rig.session.silverLedger.spendSilver(all - 119);
        const poor = await rig.session.buyMarketListing('npc:1');
        assert.equals('insufficient-silver', (poor as { reason: string }).reason);
        assert.equals(0, await countOf(rig));
        assert.equals(119, rig.session.silverLedger.silverBalance());
        inject(rig.session, null, [{ ...OTHER }]);
        const none = await rig.session.buyMarketListing('npc:1');
        assert.equals('no-treasury', (none as { reason: string }).reason);
        rig.session.silverLedger.creditSilver(500);
        inject(rig.session, { treasury: { gold: 500, grain: 0 }, personalGold: {} }, [{ ...OTHER }]);
        assert.equals(true, (await rig.session.buyMarketListing('npc:1')).ok);
        const again = await rig.session.buyMarketListing('npc:1');
        assert.equals('already-settled', (again as { reason: string }).reason);
        assert.equals(2, await countOf(rig));
        assert.equals(499, rig.session.silverLedger.silverBalance());
    });

    suite.test('下架：分季拆單只退未成交筆（掛出＝已售＋退回），連按只退一次，讀檔後仍守恆', async () => {
        const adapter = new MemoryStorageAdapter();
        const rig = makeRig(adapter);
        await stock(rig, 25);
        const listed = await rig.session.listPlayerGoods(GOOD_ID, 25, 30);
        assert.equals(true, listed.ok);
        rig.session.splitBoardPlayerLots();
        const lots = rig.session.marketListings;
        assert.equals(3, lots.length);
        rig.session.settleBoardListings([{ listingId: lots[0].id, buyerId: 'gen_x', season: 0 }]);
        const sold = lots[0].count;
        const [a, b] = await Promise.all([rig.session.delistPlayerGoods(lots[1].id), rig.session.delistPlayerGoods(lots[2].id)]);
        assert.equals(true, a.ok);
        assert.equals(false, b.ok);
        assert.equals(25, sold + await countOf(rig));
        assert.equals(false, (await rig.session.delistPlayerGoods(lots[1].id)).ok);
        assert.equals('already-settled', (await rig.session.delistPlayerGoods(lots[0].id) as { reason: string }).reason);
        assert.equals(25 - sold, await countOf(rig));

        await rig.session.save();
        const loaded = makeRig(adapter);
        assert.isTrue(await loaded.session.load());
        const left = loaded.session.marketListings;
        assert.equals(1, left.length);
        assert.equals(25, left[0].count + await countOf(loaded));
        assert.equals(false, (await loaded.session.delistPlayerGoods(lots[1].id)).ok);
        assert.equals(25 - sold, await countOf(loaded));
    });

    suite.test('下架：他人掛單與不存在的掛單不退貨、不改看板', async () => {
        const rig = makeRig();
        inject(rig.session, null, [{ ...OTHER }]);
        assert.equals('not-yours', (await rig.session.delistPlayerGoods('npc:1') as { reason: string }).reason);
        assert.equals('not-found', (await rig.session.delistPlayerGoods('player:9:9') as { reason: string }).reason);
        assert.equals(1, rig.session.marketListings.length);
        assert.equals(0, await countOf(rig));
    });

    suite.test('寄售成交：稅後全額×2 進銀兩、府庫與私房不動；NPC 不收稅、武將收稅', () => {
        assert.equals(200, playerSaleSilver([{ price: 100, buyerId: 'npc:collector' }], 0.05).silver);
        assert.equals(190, playerSaleSilver([{ price: 100, buyerId: 'g1' }], 0.05).silver);
        const real = buildSaleDeltas({ eventId: 'x', buyerId: 'g1', sellerId: 'player', price: 100, timestamp: 0, treasuryShare: 0.8, taxRate: 0.05, itemLabel: '' });
        if (real.ok !== true) throw new Error('split');
        assert.equals(0, real.treasuryPart);
        assert.equals(95, real.sellerPart);
        const applied = applyWalletDeltas({ treasury: { gold: 7, grain: 0 }, personalGold: { g1: 100 } }, real.batch);
        if (applied.ok !== true) throw new Error(applied.reason);
        assert.equals(7, applied.state.treasury.gold);
        assert.equals(0, applied.state.personalGold.g1);
        assert.equals(undefined, applied.state.personalGold.player);
    });

    return suite;
}
