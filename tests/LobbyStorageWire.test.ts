import { assert, TestSuite } from './TestRunner';
import { GameSession, WAREHOUSE_EXPANSION_ITEM } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { ITEM_LONGEVITY_PILL } from '../assets/scripts/core/systems/ItemDef';
import { bagHostOf, warehouseHostOf, wishReadyCount, type LobbyStorageContext } from '../assets/scripts/ui/scenes/lobby/LobbyStorageModel';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';

const general = (id: string, name: string, age?: number): GeneralConfig => ({ id, name, age, str: 50, int: 50, lea: 50, pol: 50, cha: 50 } as unknown as GeneralConfig);

function setup(gems = 500) {
    const session = new GameSession(1);
    session.enrollGenerals([general('zhao-yun', '趙雲', 30), general('zhuge-liang', '諸葛亮')]);
    let wallet = gems;
    const log: string[] = [];
    const ctx = {
        node: {}, session: () => session, lookup: (key: string) => key, bringToFront: () => undefined,
        gems: () => wallet, spendGems: (n: number) => { if (wallet < n) return false; wallet -= n; return true; },
        grantItem: (id: string, n: number) => session.addItem(id, n, 'SHOP'),
        now: () => 1_000, useLongevityPill: (t: { id: string }) => { log.push(`pill ${t.id}`); return Promise.resolve('ok'); },
        openWish: () => { log.push('wish'); }, openShop: () => { log.push('shop'); }, refresh: () => { log.push('refresh'); },
    } as unknown as LobbyStorageContext;
    return { session, ctx, log, walletOf: () => wallet };
}

export function createLobbyStorageWireSuite(): TestSuite {
    const suite = new TestSuite('LobbyStorageWire（背包、倉庫新畫面接大廳 PROG-2-12447）');

    suite.test('背包：名冊轉成選武將清單、延壽丹走大廳指定的動作、許願與商店轉回大廳', async () => {
        const { ctx, log } = setup();
        const host = bagHostOf(ctx);
        assert.equals('zhao-yun,zhuge-liang', host.generals!().map((g) => g.id).join(','));
        assert.equals(0, host.generals!()[1].age);
        await host.useOnGeneral![ITEM_LONGEVITY_PILL]({ id: 'zhao-yun', name: '趙雲' });
        host.openWish();
        host.openShop();
        host.onClosed?.();
        assert.equals('pill zhao-yun,wish,shop,refresh', log.join(','));
    });

    suite.test('背包：沒有許願時可領數為 0', () => {
        const { session, ctx } = setup();
        assert.equals(0, wishReadyCount(session, 1_000));
        assert.equals(0, bagHostOf(ctx).wishReady!());
    });

    suite.test('倉庫：擴容扣大廳錢包的靈玉，錢不夠不扣也不發道具', () => {
        const poor = setup(10);
        const before = poor.session.warehouseExpansions;
        assert.isFalse(warehouseHostOf(poor.ctx).expand());
        assert.equals(10, poor.walletOf());
        assert.equals(before, poor.session.warehouseExpansions);

        const rich = setup(500);
        const host = warehouseHostOf(rich.ctx);
        assert.equals(500, host.gems());
        assert.isTrue(host.expand());
        assert.isTrue(rich.walletOf() < 500);
        assert.equals(before + 1, rich.session.warehouseExpansions);
        assert.equals(1, rich.session.itemCount(WAREHOUSE_EXPANSION_ITEM));
    });

    suite.test('倉庫：存檔與刷新在動作之後呼叫；已用格數讀 session', () => {
        const { session, ctx, log } = setup();
        const host = warehouseHostOf(ctx);
        assert.equals(session.warehouseUsedSlots, host.used!());
        host.onChanged?.();
        assert.isTrue(log.includes('refresh'));
    });

    suite.test('大廳換成新畫面：舊背包與倉庫面板不再掛，入口走新頁', () => {
        const src = readLobbySceneSources();
        assert.isTrue(src.includes('new LobbyStorageWire('));
        assert.isFalse(src.includes('new WarehousePanelController('));
        assert.isFalse(src.includes('new ItemBagController('));
        assert.isFalse(src.includes("'WarehouseHost'"));
        assert.isFalse(src.includes("'ItemBagHost'"));
        assert.isTrue(src.includes('this._storageUx().openBag()'));
        assert.isTrue(src.includes('this._storageUx().openWarehouse()'));
    });

    return suite;
}
