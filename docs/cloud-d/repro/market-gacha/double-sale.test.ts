import { prodWiring } from '../prod-wiring';
import { assert, TestSuite } from '../../../../tests/TestRunner';
import { GameSession, InMemoryRosterStore } from '../../../../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../../../../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../../../../assets/scripts/core/services/PlayerSaveService';
import { createLocalApi } from '../../../../assets/scripts/core/api/localserver/createLocalApi';
import { services } from '../../../../assets/scripts/core/managers/ServiceLoader';
import { DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../../../../assets/scripts/core/economy/LifeProductStock';
import { runLifeMarketSlot } from '../../../../assets/scripts/ui/life/LifeMarketRunner';

const GOOD = 'good_smithing';
const ITEM = productItemIdOf(GOOD, DEFAULT_PRODUCT_STOCK_CONFIG);

async function rig() {
    const store = new PlayerSaveService(new MemoryStorageAdapter());
    const bundle = createLocalApi(store, { now: () => 1_000 });
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([{ id: 'gen_a', name: '甲', personality: { type: 'Brave' } } as never]));
    session.setSaveService(prodWiring(store).gateway);
    session.setRandomSource(() => 0.4);
    bundle.setWallet({ balance: () => 0, spend: () => false, snapshot: () => ({}), credit: () => undefined });
    bundle.setItemAuthority(session.itemAuthority());
    bundle.setMarketHost(session.marketHost);
    session.setItemApi(bundle.api);
    (session as any)._economy = { treasury: { gold: 1000, grain: 0 }, personalGold: { gen_a: 20 } };
    Object.defineProperty(services(), 'session', { value: session, configurable: true, writable: true });
    await bundle.api.cmd('item.grant', { itemId: ITEM, qty: 1, source: 'REWARD' });
    return { session, api: bundle.api };
}

async function flow(buyFirst: boolean) {
    const { session, api } = await rig();
    await session.planSeasonEndListings();               // 季末：NPC 商人補貨到看板
    const listed = await session.listPlayerGoods(GOOD, 1, 10);   // 看板→上架自己的貨 1 件、單價 10
    if (!listed.ok) throw new Error('上架失敗 ' + JSON.stringify(listed));
    if (buyFirst) {
        const npc = session.marketListings.find((l) => l.sellerId !== 'player' && l.settledAt === null)!;
        const b = await session.buyMarketListing(npc.id);         // 看板→買任一筆別人的貨
        if (!b.ok) throw new Error('買進失敗 ' + JSON.stringify(b));
    }
    for (let slot = 1; slot <= 40; slot++) {              // 生活圈時段推進（LifeProtoScene.tickMarket）
        runLifeMarketSlot({ season: session.gameTime.totalSeasonsElapsed, slotSeq: slot, actors: [{ realId: 'gen_a', sceneId: 'mkt_street' }] });
    }
    const sales = () => (session.economySlice!.marketRecords ?? []).filter((r) => r.listingId === listed.listingId).length;
    const board = () => session.marketListings.find((l) => l.id === listed.listingId)!;
    const midPaid = session.economySlice!.personalGold['player'] ?? 0;
    const midBoard = board().settledAt;
    const generalBuys = sales();
    await session.planSeasonEndNpcBuys(api);              // 換季：NPC 採購
    return { generalBuys, midPaid, midBoard, finalPaid: session.economySlice!.personalGold['player'] ?? 0, board: board() };
}

export function createDoubleSaleSuite(): TestSuite {
    const suite = new TestSuite('同一筆玩家掛單賣兩次');
    suite.test('對照：沒在看板買過東西，只成交一次（賣家得 2 金）', async () => {
        const r = await flow(false);
        console.log(JSON.stringify(r));
        assert.equals(2, r.finalPaid);
    });
    suite.test('在看板買過任一筆後，武將買走的掛單看板也要標成交', async () => {
        const r = await flow(true);
        console.log(JSON.stringify(r));
        assert.equals(1, r.generalBuys, '武將應買到一次（前提）');
        assert.isTrue(r.midBoard !== null, '武將已買走並付款，看板仍顯示未成交');
    });
    suite.test('在看板買過任一筆後，1 件貨只能收一次錢（賣家得 2 金）', async () => {
        const r = await flow(true);
        assert.equals(2, r.finalPaid);
    });
    return suite;
}
