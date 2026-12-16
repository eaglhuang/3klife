// @spec-source → 買賣商店系統 Base 框架規格書 (doc_spec_1183) §11；神秘圖鑑總規格書 (doc_spec_1350) §6.1；PROG-2-11228
/**
 * 商店與收藏（COL）本機 adapter 的往返測試：命令成交後，狀態經 JSON 存檔再讀回，結果必須一致。
 */
import { assert, TestSuite } from './TestRunner';
import { createLocalApi, type LocalApiBundle } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { ItemAuthority, StockTable } from '../assets/scripts/core/api/localserver/ItemCommands';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import type { RewardAuthority } from '../assets/scripts/core/api/localserver/RewardCommands';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { ADMISSION_TOKEN_ID, DEFAULT_CONTAINER_ID, HOUSEHOLD_HOLDER, type HolderRef } from '../assets/scripts/shared/item/ItemConfig';
import { emptyItemMeta, type ItemMeta } from '../assets/scripts/shared/item/ItemRules';
import { emptyRewardMeta, type RewardMeta } from '../assets/scripts/shared/reward/RewardRules';
import { DEFAULT_REWARD_CONFIG, INSTANT_PRESENTATION, type RewardBundleDef } from '../assets/scripts/shared/reward/RewardConfig';
import type { ShopConfigV1, ShopStateV1 } from '../assets/scripts/shared/shop/ShopRules';
import { EMPTY_SHOP_STATE } from '../assets/scripts/shared/shop/ShopRules';
import type { CollectionConfigV1, CollectionStateV1 } from '../assets/scripts/shared/collection/CollectionRules';
import { EMPTY_COLLECTION_STATE } from '../assets/scripts/shared/collection/CollectionRules';
import { isApiFail } from '../assets/scripts/shared/api/ApiProtocol';

const SHOP_CONFIG: ShopConfigV1 = {
    schema: 'shop-config.v1',
    shops: [{
        shopId: 'SHOP_TEST',
        nameKey: 'shop.test.name',
        listings: [
            { listingId: 'L_TOKEN', itemId: ADMISSION_TOKEN_ID, unitQty: 1, price: { currency: 'gold', base: 10 }, limitMax: null, stock: null, listed: true },
            { listingId: 'L_LIMITED', itemId: ADMISSION_TOKEN_ID, unitQty: 1, price: { currency: 'gold', base: 5 }, limitMax: 1, stock: null, listed: true },
            { listingId: 'L_LADDER', itemId: ADMISSION_TOKEN_ID, unitQty: 1, price: { currency: 'gold', ladder: [1, 2, 3] }, limitMax: null, stock: null, listed: true },
            { listingId: 'L_SCARCE', itemId: ADMISSION_TOKEN_ID, unitQty: 1, price: { currency: 'gold', base: 1 }, limitMax: null, stock: 1, listed: true },
            { listingId: 'L_HIDDEN', itemId: ADMISSION_TOKEN_ID, unitQty: 1, price: { currency: 'gold', base: 1 }, limitMax: null, stock: null, listed: false },
        ],
    }],
};

const COLLECTION_CONFIG: CollectionConfigV1 = {
    schema: 'collection-def.v1',
    collections: [{
        collectionId: 'mystery.errata',
        scope: 'perGeneral',
        entries: [{ entryId: 'e1', rarity: 'common' }, { entryId: 'e2', rarity: 'rare' }],
        tiers: [{ ratio: 0.6, rewardId: 'RWD_COL_TEST' }],
    }],
};

const TEST_BUNDLE: RewardBundleDef = {
    id: 'RWD_COL_TEST',
    kind: 'reward',
    effects: [{ kind: 'colProbe', amount: 1 }],
    cap: null,
    sources: [],
    presentation: INSTANT_PRESENTATION,
};

/** 記憶體版物品庫存（家庭倉庫 main）；只實作 ItemAuthority 的讀寫與紀錄 */
class MemoryItems implements ItemAuthority {
    public table: StockTable = {};
    private metaValue: ItemMeta = emptyItemMeta();
    public read(holder: HolderRef, container: string): StockTable | null {
        return holder.kind === HOUSEHOLD_HOLDER.kind && container === DEFAULT_CONTAINER_ID ? { ...this.table } : null;
    }
    public write(_holder: HolderRef, _container: string, next: StockTable): void { this.table = { ...next }; }
    public meta(): ItemMeta { return this.metaValue; }
    public setMeta(meta: ItemMeta): void { this.metaValue = meta; }
}

class MemoryWallet implements WalletAuthority {
    public constructor(public gold: number) {}
    public balance(currency: string): number { return currency === 'gold' ? this.gold : 0; }
    public spend(currency: string, amount: number): boolean {
        if (currency !== 'gold' || this.gold < amount) return false;
        this.gold -= amount;
        return true;
    }
    public snapshot(): Record<string, number> { return { gold: this.gold }; }
    public credit(currency: string, amount: number): void { if (currency === 'gold') this.gold += amount; }
}

class MemoryReward implements RewardAuthority {
    public rewardMeta: RewardMeta = emptyRewardMeta();
    public meta(): RewardMeta { return this.rewardMeta; }
    public setMeta(meta: RewardMeta): void { this.rewardMeta = meta; }
}

/** 整包存檔：商店、收藏狀態以 JSON 寫出再讀回，模擬存檔往返 */
interface Persisted { shop: ShopStateV1; collection: CollectionStateV1; items: StockTable; gold: number; }

function rig(persisted?: Persisted): { bundle: LocalApiBundle; items: MemoryItems; wallet: MemoryWallet; shop: { s: ShopStateV1 }; col: { s: CollectionStateV1 }; probes: number[] } {
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
    const items = new MemoryItems();
    if (persisted) items.table = { ...persisted.items };
    const wallet = new MemoryWallet(persisted ? persisted.gold : 100);
    const shop = { s: persisted ? persisted.shop : EMPTY_SHOP_STATE };
    const col = { s: persisted ? persisted.collection : EMPTY_COLLECTION_STATE };
    const probes: number[] = [];
    bundle.setItemAuthority(items);
    bundle.setWallet(wallet);
    bundle.setShopConfig(SHOP_CONFIG);
    bundle.setShopAuthority({ state: () => shop.s, setState: (s) => { shop.s = s; } });
    bundle.setCollectionConfig(COLLECTION_CONFIG);
    bundle.setCollectionAuthority({ state: () => col.s, setState: (s) => { col.s = s; } });
    bundle.setRewardAuthority(new MemoryReward());
    bundle.setRewardConfig({ ...DEFAULT_REWARD_CONFIG, pools: [], bundles: [TEST_BUNDLE] });
    bundle.registerRewardEffect('colProbe', (effect) => { probes.push(Number(effect.amount)); return { applied: effect, trace: ['probe'] }; });
    return { bundle, items, wallet, shop, col, probes };
}

function snapshotOf(r: ReturnType<typeof rig>): Persisted {
    return { shop: r.shop.s, collection: r.col.s, items: r.items.table, gold: r.wallet.gold };
}

/** 經 JSON 存檔再讀回（深拷貝，避免共用參照） */
function roundTrip(p: Persisted): Persisted {
    return JSON.parse(JSON.stringify(p)) as Persisted;
}

function errorCodeOf(result: { ok: boolean }): string {
    if (result.ok) return '';
    return (result as unknown as { errorCode: string }).errorCode;
}

export function createShopCollectionLocalApiSuite(): TestSuite {
    const suite = new TestSuite('ShopCollectionLocalApi (商店與收藏本機 adapter PROG-2-11228)');

    suite.test('shop.shelf 只列上架商品，並帶單位價與限購剩餘', async () => {
        const { bundle } = rig();
        const res = await bundle.api.query<{ listings: Array<{ listingId: string; limitLeft: number | null }> }>('shop.shelf', { shopId: 'SHOP_TEST' });
        if (isApiFail(res)) throw new Error('shop.shelf 失敗');
        const ids = res.result.listings.map((l) => l.listingId);
        assert.equals('L_TOKEN,L_LIMITED,L_LADDER,L_SCARCE', ids.join(','));
        assert.equals(1, res.result.listings.find((l) => l.listingId === 'L_LIMITED')?.limitLeft ?? -1);
    });

    suite.test('shop.buy 成交：扣款、入庫、狀態與回應一致', async () => {
        const r = rig();
        const res = await r.bundle.api.cmd<{ paid: { amount: number }; delivered: Array<{ qty: number }> }>('shop.buy', { shopId: 'SHOP_TEST', listingId: 'L_TOKEN', qty: 2 });
        if (isApiFail(res)) throw new Error('shop.buy 失敗');
        assert.equals(20, res.result.paid.amount);
        assert.equals(2, res.result.delivered[0].qty);
        assert.equals(80, r.wallet.gold);
        assert.equals(2, r.items.table[ADMISSION_TOKEN_ID] ?? 0);
    });

    suite.test('階梯價依已購次數計價：第一次 1、第二次 2，連買 2 單位合計 3', async () => {
        const r = rig();
        const res = await r.bundle.api.cmd<{ paid: { amount: number } }>('shop.buy', { shopId: 'SHOP_TEST', listingId: 'L_LADDER', qty: 2 });
        if (isApiFail(res)) throw new Error('shop.buy 失敗');
        assert.equals(3, res.result.paid.amount);
    });

    suite.test('限購：終身上限 1，第二次購買回 E203', async () => {
        const r = rig();
        await r.bundle.api.cmd('shop.buy', { shopId: 'SHOP_TEST', listingId: 'L_LIMITED', qty: 1 });
        const second = await r.bundle.api.cmd('shop.buy', { shopId: 'SHOP_TEST', listingId: 'L_LIMITED', qty: 1 });
        assert.equals('E203', errorCodeOf(second));
    });

    suite.test('庫存用盡：庫存 1 買 2 回 E202，且不扣款不入庫', async () => {
        const r = rig();
        const res = await r.bundle.api.cmd('shop.buy', { shopId: 'SHOP_TEST', listingId: 'L_SCARCE', qty: 2 });
        assert.equals('E202', errorCodeOf(res));
        assert.equals(100, r.wallet.gold);
        assert.equals(0, r.items.table[ADMISSION_TOKEN_ID] ?? 0);
    });

    suite.test('餘額不足回 E204，不交付物品', async () => {
        const r = rig();
        r.wallet.gold = 5;
        const res = await r.bundle.api.cmd('shop.buy', { shopId: 'SHOP_TEST', listingId: 'L_TOKEN', qty: 1 });
        assert.equals('E204', errorCodeOf(res));
        assert.equals(0, r.items.table[ADMISSION_TOKEN_ID] ?? 0);
    });

    suite.test('報價已變（expectPrice 不符）回 E205；客戶端夾帶價格回 E103', async () => {
        const r = rig();
        const changed = await r.bundle.api.cmd('shop.buy', { shopId: 'SHOP_TEST', listingId: 'L_TOKEN', qty: 1, expectPrice: { currency: 'gold', amount: 1 } });
        assert.equals('E205', errorCodeOf(changed));
        const forged = await r.bundle.api.cmd('shop.buy', { shopId: 'SHOP_TEST', listingId: 'L_TOKEN', qty: 1, price: { currency: 'gold', amount: 0 } });
        assert.equals('E103', errorCodeOf(forged));
    });

    suite.test('未知商店回 E201；下架商品回 E206', async () => {
        const r = rig();
        assert.equals('E201', errorCodeOf(await r.bundle.api.cmd('shop.buy', { shopId: 'NOPE', listingId: 'L_TOKEN', qty: 1 })));
        assert.equals('E206', errorCodeOf(await r.bundle.api.cmd('shop.buy', { shopId: 'SHOP_TEST', listingId: 'L_HIDDEN', qty: 1 })));
    });

    suite.test('商店存檔往返：買過後經 JSON 讀回，貨架與限購剩餘、再購行為一致', async () => {
        const first = rig();
        await first.bundle.api.cmd('shop.buy', { shopId: 'SHOP_TEST', listingId: 'L_LIMITED', qty: 1 });
        await first.bundle.api.cmd('shop.buy', { shopId: 'SHOP_TEST', listingId: 'L_LADDER', qty: 1 });
        const before = await first.bundle.api.query('shop.shelf', { shopId: 'SHOP_TEST' });
        const restored = rig(roundTrip(snapshotOf(first)));
        const after = await restored.bundle.api.query('shop.shelf', { shopId: 'SHOP_TEST' });
        if (isApiFail(before) || isApiFail(after)) throw new Error('shop.shelf 失敗');
        assert.equals(JSON.stringify(before.result), JSON.stringify(after.result));
        // 限購跨存檔仍生效；階梯第二階（已購 1 次後＝2）
        assert.equals('E203', errorCodeOf(await restored.bundle.api.cmd('shop.buy', { shopId: 'SHOP_TEST', listingId: 'L_LIMITED', qty: 1 })));
        const ladder = await restored.bundle.api.cmd<{ paid: { amount: number } }>('shop.buy', { shopId: 'SHOP_TEST', listingId: 'L_LADDER', qty: 1 });
        if (isApiFail(ladder)) throw new Error('階梯購買失敗');
        assert.equals(2, ladder.result.paid.amount);
    });

    suite.test('收藏：解鎖冪等、未知條目 E261、收集度與階梯達標', async () => {
        const r = rig();
        const subject = { subject: 'general-1', collectionId: 'mystery.errata' };
        const first = await r.bundle.api.cmd<{ added: boolean }>('collection.unlock', { ...subject, entryId: 'e1' });
        if (isApiFail(first)) throw new Error('unlock 失敗');
        assert.isTrue(first.result.added);
        const again = await r.bundle.api.cmd<{ added: boolean }>('collection.unlock', { ...subject, entryId: 'e1' });
        if (isApiFail(again)) throw new Error('重複 unlock 不應失敗');
        assert.isFalse(again.result.added);
        assert.equals('E261', errorCodeOf(await r.bundle.api.cmd('collection.unlock', { ...subject, entryId: 'nope' })));
        const stats = await r.bundle.api.query<{ unlockedCount: number; tiers: Array<{ reached: boolean }> }>('collection.stats', subject);
        if (isApiFail(stats)) throw new Error('stats 失敗');
        assert.equals(1, stats.result.unlockedCount);
        assert.isFalse(stats.result.tiers[0].reached);
        await r.bundle.api.cmd('collection.unlock', { ...subject, entryId: 'e2' });
        const reached = await r.bundle.api.query<{ tiers: Array<{ reached: boolean }> }>('collection.stats', subject);
        if (isApiFail(reached)) throw new Error('stats 失敗');
        assert.isTrue(reached.result.tiers[0].reached);
    });

    suite.test('收藏領獎：未達標回 E262；達標後交獎勵框架，重領回 E263，且獎勵只發一次', async () => {
        const r = rig();
        const subject = { subject: 'general-1', collectionId: 'mystery.errata' };
        assert.equals('E262', errorCodeOf(await r.bundle.api.cmd('collection.claim', { ...subject, tierIndex: 0 })));
        await r.bundle.api.cmd('collection.unlock', { ...subject, entryId: 'e1' });
        await r.bundle.api.cmd('collection.unlock', { ...subject, entryId: 'e2' });
        const claimed = await r.bundle.api.cmd('collection.claim', { ...subject, tierIndex: 0 });
        assert.isTrue(claimed.ok);
        assert.equals('E263', errorCodeOf(await r.bundle.api.cmd('collection.claim', { ...subject, tierIndex: 0 })));
        assert.equals(1, r.probes.length);
    });

    suite.test('收藏存檔往返：解鎖與已領階梯經 JSON 讀回仍在，領過的階梯不能再領', async () => {
        const first = rig();
        const subject = { subject: 'general-1', collectionId: 'mystery.errata' };
        await first.bundle.api.cmd('collection.unlock', { ...subject, entryId: 'e1' });
        await first.bundle.api.cmd('collection.unlock', { ...subject, entryId: 'e2' });
        await first.bundle.api.cmd('collection.claim', { ...subject, tierIndex: 0 });
        const restored = rig(roundTrip(snapshotOf(first)));
        const got = await restored.bundle.api.query<{ entries: Array<{ unlocked: boolean }> }>('collection.get', subject);
        if (isApiFail(got)) throw new Error('get 失敗');
        assert.isTrue(got.result.entries.every((e) => e.unlocked));
        assert.equals('E263', errorCodeOf(await restored.bundle.api.cmd('collection.claim', { ...subject, tierIndex: 0 })));
    });

    suite.test('收藏範圍：每位武將各自獨立，缺 subject 回 E001', async () => {
        const r = rig();
        await r.bundle.api.cmd('collection.unlock', { subject: 'general-1', collectionId: 'mystery.errata', entryId: 'e1' });
        const other = await r.bundle.api.query<{ unlockedCount: number }>('collection.stats', { subject: 'general-2', collectionId: 'mystery.errata' });
        if (isApiFail(other)) throw new Error('stats 失敗');
        assert.equals(0, other.result.unlockedCount);
        assert.equals('E001', errorCodeOf(await r.bundle.api.query('collection.stats', { collectionId: 'mystery.errata' })));
    });

    return suite;
}
