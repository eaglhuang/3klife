/** 上架／下架同一次寫檔（中途別處存檔不掉貨）；請喝茶的好感要落檔。 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { SilverRoutedWallet } from '../assets/scripts/core/api/localserver/SilverWalletPort';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { normalizeItemConfig } from '../assets/scripts/shared/item/ItemConfig';
import { holdSavesOnRewardCommands } from '../assets/scripts/core/systems/SavesHeld';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { purchaseIntel } from '../assets/scripts/ui/coreux/IntelPurchaseModel';
import { GroceryShopController } from '../assets/scripts/core/economy/GroceryShopController';
import { parseGroceryShopConfig } from '../assets/scripts/core/economy/GroceryShopModel';
import { grocerySeasonOf } from '../assets/scripts/core/economy/GroceryStock';
import { parseSeasonalPriceConfig } from '../assets/scripts/core/economy/SeasonalPriceDrift';
import { sellMarketItem } from '../assets/scripts/ui/life/LifeMarketSellController';

const fs = require('fs') as typeof import('fs');
const read = (p: string): any => JSON.parse(fs.readFileSync(p, 'utf8'));
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0)); };
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const FISH = 'ITEM_GOOD_FISHING';
const SMITH = 'ITEM_GOOD_SMITHING';

async function rig() {
    FriendshipService.resetInstance();
    const storage = new MemoryStorageAdapter();
    const store = new PlayerSaveService(storage);
    const written: any[] = [];
    const save = store.save.bind(store);
    store.save = async (snapshot, rev) => { written.push(clone(snapshot)); return save(snapshot, rev); };
    const bundle = createLocalApi(store, { now: () => 1_000 });
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new ApiSaveGateway(bundle.api, store));
    session.setAutoSave(false);
    session.configureFamily(read('assets/resources/data/family-config.json'));
    const wallet = new SilverRoutedWallet(null, session.silverLedger);
    bundle.setWallet(wallet);
    bundle.setRewardAuthority(session.rewardAuthority());
    bundle.setRewardConfig(normalizeRewardConfig(read('assets/resources/data/reward-config.json')));
    holdSavesOnRewardCommands(bundle.api, () => session);
    bundle.setItemConfig(normalizeItemConfig(read('assets/resources/data/item-config.json')));
    bundle.setItemAuthority(session.itemAuthority());
    bundle.setGrainHost({ creditMilitaryFood: (amount) => session.creditMilitaryFood(amount) });
    bundle.setMarketHost(session.marketHost);
    session.setItemApi(bundle.api);
    session.setAutoSave(true);

    // 插話：每個命令前後各一次「別處存檔」
    const noise = { on: false };
    const raw = bundle.api.cmd.bind(bundle.api);
    (bundle.api as any).cmd = async (name: string, args: unknown, opts?: any) => {
        const poke = noise.on && !name.startsWith('save.');
        if (poke) await session.save();
        const res = await (raw as any)(name, args, opts);
        if (poke) await session.save();
        return res;
    };
    const silver = () => session.silverLedger.silverBalance();
    const begin = async () => { await session.save(); await settle(); written.length = 0; noise.on = true; };
    const end = async () => { await settle(); noise.on = false; };
    return { session, api: bundle.api, wallet, written, silver, begin, end };
}

// familyState 沒寫＝銀兩沒動過（起始值）
const silverOf = (s: any): number => s.familyState?.silver ?? read('assets/resources/data/family-config.json').startingSilver;
const inv = (s: any, id: string): number => s.inventory?.[id] ?? 0;

export function createMarketTeaAtomicSuite(): TestSuite {
    const suite = new TestSuite('MarketTeaAtomic');

    suite.test('市集上架：扣貨與掛單同進同出', async () => {
        const r = await rig();
        await r.api.cmd('item.grant', { itemId: SMITH, qty: 3, source: 'DROP' });
        await r.begin();
        const out = await r.session.listPlayerGoods('good_smithing', 2, 40);
        await r.end();
        assert.isTrue(out.ok, JSON.stringify(out));
        for (const s of r.written) {
            const listed = (s.marketListings ?? []).reduce((n: number, l: any) => n + l.count, 0);
            assert.equals(3, inv(s, SMITH) + listed, `第 ${r.written.indexOf(s) + 1}/${r.written.length} 筆：庫 ${inv(s, SMITH)} 掛 ${listed}；末筆 庫 ${inv(r.written[r.written.length - 1], SMITH)}`);
        }
    });

    suite.test('市集下架：掛單與退貨同進同出', async () => {
        const r = await rig();
        await r.api.cmd('item.grant', { itemId: SMITH, qty: 3, source: 'DROP' });
        const listed0 = await r.session.listPlayerGoods('good_smithing', 2, 40);
        assert.isTrue(listed0.ok);
        await r.begin();
        const out = await r.session.delistPlayerGoods((listed0 as any).listingId);
        await r.end();
        assert.isTrue(out.ok, JSON.stringify(out));
        for (const s of r.written) {
            const listed = (s.marketListings ?? []).reduce((n: number, l: any) => n + l.count, 0);
            assert.equals(3, inv(s, SMITH) + listed, `第 ${r.written.indexOf(s) + 1}/${r.written.length} 筆：庫 ${inv(s, SMITH)} 掛 ${listed}；末筆 庫 ${inv(r.written[r.written.length - 1], SMITH)}`);
        }
    });

    suite.test('泡茶請喝茶：好感加了就落檔', async () => {
        const r = await rig();
        await r.begin();
        const { LifeProtoScene } = require('../assets/scripts/ui/life/cocos/LifeProtoScene');
        const { services } = require('../assets/scripts/core/managers/ServiceLoader');
        services().initialize();
        const holder = services() as any;
        const own = Object.getOwnPropertyDescriptor(holder, 'session');
        const dialogue = holder.dialogue;
        const source = dialogue.giftReactionSource;
        Object.defineProperty(holder, 'session', { configurable: true, get: () => r.session });
        dialogue.giftReactionSource = () => ({ ensureTag: async () => undefined, levelOf: () => 'like', pick: () => null });
        try {
            await (LifeProtoScene.prototype as any).inviteTea.call({ tr: () => '' }, 'zhang-fei', 'ok');
        } finally {
            dialogue.giftReactionSource = source;
            if (own) Object.defineProperty(holder, 'session', own); else delete holder.session;
        }
        await r.end();
        const now = FriendshipService.getInstance().get('zhang-fei');
        assert.isTrue(now > 0, '沒加到好感');
        assert.equals(now, r.written[r.written.length - 1]?.friendships?.['zhang-fei'] ?? 0);
    });

    return suite;
}
