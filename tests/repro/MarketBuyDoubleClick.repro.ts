/**
 * 【待修重現，目前會紅】市集買進：GameSession.buyMarketListing 自己沒有擋重入，同一筆掛單呼叫兩次會入庫兩次、只付一次錢。
 *
 * 用真的 GameSession.buyMarketListing → LocalApi（item.grant）；只假造府庫、掛單、錢包與存檔。
 * 目前唯一的 UI 呼叫端 LifeListingBoardPanel 用 tapGuard.runExclusive 擋住了（見對照組），所以畫面上按不出來。
 */
import { assert, TestSuite } from '../TestRunner';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { createLocalApi } from '../../assets/scripts/core/api/localserver/createLocalApi';
import { DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../../assets/scripts/core/economy/LifeProductStock';
import { ServiceLoader } from '../../assets/scripts/core/managers/ServiceLoader';
import { tapGuard } from '../../assets/scripts/core/systems/TapGuardCore';
import { LifeListingBoardPanel } from '../../assets/scripts/ui/life/cocos/LifeListingBoardPanel';

const ITEM_ID = productItemIdOf('good_smithing', DEFAULT_PRODUCT_STOCK_CONFIG);

async function rig() {
    const store = new PlayerSaveService(new MemoryStorageAdapter());
    const bundle = createLocalApi(store, { now: () => 1_000 });
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(store);
    bundle.setWallet({ balance: () => 0, spend: () => false, snapshot: () => ({}), credit: () => undefined } as never);
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    const s = session as unknown as { _economy: unknown; _marketListings: unknown[] };
    s._economy = { treasury: { gold: 500, grain: 0 }, personalGold: {} };
    s._marketListings = [{ id: 'npc:1', sellerId: 'gen_x', itemId: ITEM_ID, count: 2, unitPriceGold: 30, buyerId: null, createdSeason: 0, settledAt: null }];
    const seen = async () => {
        const res = await bundle.api.cmd<{ count: number }>('item.count', { itemId: ITEM_ID });
        return { items: res.ok === true ? res.result.count : -1, gold: session.treasuryGold };
    };
    return { session, seen };
}

export function createMarketBuyDoubleClickReproSuite(): TestSuite {
    const suite = new TestSuite('待修重現：市集買進連按兩次');

    suite.test('權威端同時呼叫兩次：只能入庫 2 件、扣 60', async () => {
        const r = await rig();
        await Promise.all([r.session.buyMarketListing('npc:1'), r.session.buyMarketListing('npc:1')]);
        const s = await r.seen();
        assert.equals(2, s.items, `入庫 ${s.items} 件、府庫剩 ${s.gold}`);
        assert.equals(440, s.gold);
    });

    suite.test('對照組：走看板按鈕的同一條路（tapGuard.runExclusive），只買一次', async () => {
        const r = await rig();
        Object.defineProperty(ServiceLoader.getInstance(), 'session', { value: r.session, configurable: true });
        const panel = new LifeListingBoardPanel() as unknown as { rowListingIds: string[]; refresh: () => Promise<void>; buy: (i: number) => Promise<void> };
        panel.rowListingIds = ['npc:1'];
        panel.refresh = async () => undefined;
        await Promise.all([tapGuard.runExclusive(() => panel.buy(0)), tapGuard.runExclusive(() => panel.buy(0))]);
        const s = await r.seen();
        assert.equals(2, s.items);
        assert.equals(440, s.gold);
    });

    return suite;
}

if (require.main === module) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createMarketBuyDoubleClickReproSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
