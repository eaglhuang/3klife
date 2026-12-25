/**
 * 【待修重現，目前會紅】玩家上架：同一個事件迴圈內按兩次「上架」，庫房扣兩批、看板只出現一張掛單，一批貨消失。
 *
 * 用真的 LifePlayerListPanel.list → GameSession.listPlayerGoods → LocalApi（item.consume）；只假造畫面元件、錢包與存檔。
 * 限制：整條鏈只有 microtask，兩次分開的觸控事件（不同 macrotask）不會交錯，所以實機手指連按目前重現不出來（見對照組 B）。
 */
import { assert, TestSuite } from '../TestRunner';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { createLocalApi } from '../../assets/scripts/core/api/localserver/createLocalApi';
import { DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../../assets/scripts/core/economy/LifeProductStock';
import { ServiceLoader } from '../../assets/scripts/core/managers/ServiceLoader';
import { LifePlayerListPanel } from '../../assets/scripts/ui/life/cocos/LifePlayerListPanel';

const GOOD_ID = 'good_smithing';
const ITEM_ID = productItemIdOf(GOOD_ID, DEFAULT_PRODUCT_STOCK_CONFIG);

async function rig() {
    const store = new PlayerSaveService(new MemoryStorageAdapter());
    const bundle = createLocalApi(store, { now: () => 1_000 });
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(store);
    bundle.setWallet({ balance: () => 0, spend: () => false, snapshot: () => ({}), credit: () => undefined } as never);
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    await bundle.api.cmd('item.grant', { itemId: ITEM_ID, qty: 6, source: 'REWARD' });
    Object.defineProperty(ServiceLoader.getInstance(), 'session', { value: session, configurable: true });
    const panel = new LifePlayerListPanel() as unknown as {
        goods: unknown[]; qty: Map<string, number>; refresh: () => Promise<void>; list: (i: number) => Promise<void>;
    };
    panel.goods = [{ goodId: GOOD_ID, itemId: ITEM_ID, count: 6, basePrice: 40, name: '鍛造品' }];
    panel.qty = new Map([[GOOD_ID, 3]]);
    panel.refresh = async () => undefined;
    const seen = async () => {
        const res = await bundle.api.cmd<{ count: number }>('item.count', { itemId: ITEM_ID });
        const left = res.ok === true ? res.result.count : -1;
        const listed = session.marketListings.reduce((n, l) => n + l.count, 0);
        return { left, listed, listings: session.marketListings.length };
    };
    return { panel, seen };
}

export function createPlayerListDoubleClickReproSuite(): TestSuite {
    const suite = new TestSuite('待修重現：上架連按兩次');

    suite.test('同一事件迴圈內按兩次：扣掉的件數要等於掛出的件數', async () => {
        const r = await rig();
        await Promise.all([r.panel.list(0), r.panel.list(0)]);
        const s = await r.seen();
        assert.equals(6, s.left + s.listed, `庫房剩 ${s.left}、看板 ${s.listed} 件（${s.listings} 張），合計應為 6`);
    });

    suite.test('對照組 A：等第一次完成再按第二次，兩張掛單、貨沒少', async () => {
        const r = await rig();
        await r.panel.list(0);
        await r.panel.list(0);
        const s = await r.seen();
        assert.equals(6, s.left + s.listed);
        assert.equals(2, s.listings);
    });

    suite.test('對照組 B：兩次點擊分屬不同 macrotask（實機情形），貨沒少', async () => {
        const r = await rig();
        const first = r.panel.list(0);
        await new Promise((resolve) => setImmediate(resolve));
        await Promise.all([first, r.panel.list(0)]);
        const s = await r.seen();
        assert.equals(6, s.left + s.listed);
    });

    return suite;
}

if (require.main === module) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createPlayerListDoubleClickReproSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
