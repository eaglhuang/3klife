/**
 * GroceryShopController 測試（雜貨鋪買賣的副作用順序：扣錢→入庫、入帳→移除作品，失敗就退回）
 *
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/GroceryShopController.test.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { TapEvent, TapGuard, TapNode } from '../assets/scripts/core/systems/TapGuardCore';
import {
    EMPTY_GROCERY_MARKET, GroceryMarketSave, GroceryWalletPort, parseGroceryShopConfig, walletLines,
} from '../assets/scripts/core/economy/GroceryShopModel';
import { GroceryShopController, GroceryWorkView } from '../assets/scripts/core/economy/GroceryShopController';
import { parseSeasonalPriceConfig } from '../assets/scripts/core/economy/SeasonalPriceDrift';
import { normalizeGroceryMarket } from '../assets/scripts/core/economy/GroceryShopModel';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const readJson = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));
const cfg = parseGroceryShopConfig(readJson('grocery-shop.json'));
const seasonCfg = parseSeasonalPriceConfig(readJson('seasonal-price-drift.provisional.json'));

interface Harness {
    silver: number;
    save: GroceryMarketSave;
    grants: Array<{ itemId: string; count: number }>;
    removed: string[];
    saves: number;
    grantOk: boolean;
    removeOk: boolean;
    works: GroceryWorkView[];
    controller: GroceryShopController;
}

/** rotated=false 時品項全部常駐（舊行為），購買類測試不受季節上架影響；rotated=true 才啟用每季進貨。 */
function harness(silver: number, works: GroceryWorkView[] = [], rotated = false): Harness {
    const h: Harness = {
        silver, save: EMPTY_GROCERY_MARKET, grants: [], removed: [], saves: 0,
        grantOk: true, removeOk: true, works, controller: null as unknown as GroceryShopController,
    };
    const wallet: GroceryWalletPort = {
        balance: (c) => (c === 'silver' ? h.silver : 0),
        spend: (c, amount) => { if (c !== 'silver' || h.silver < amount) return false; h.silver -= amount; return true; },
        credit: (c, amount) => { if (c === 'silver') h.silver += amount; },
    };
    h.controller = new GroceryShopController({
        cfg: rotated ? cfg : { ...cfg, rotation: undefined }, seasonCfg, wallet, season: () => 8,
        getSave: () => h.save,
        setSave: (s) => { h.save = s; h.saves++; },
        grantItem: (itemId, count) => { h.grants.push({ itemId, count }); return h.grantOk; },
        removeWork: (uid) => { h.removed.push(uid); return h.removeOk; },
        works: () => h.works,
    });
    return h;
}

export function createGroceryShopControllerSuite(): TestSuite {
    const suite = new TestSuite('GroceryShopController (雜貨鋪買賣副作用)');

    suite.test('double tap on the buy button spends once', async () => {
        const unguarded = harness(100000);
        await Promise.all([unguarded.controller.buy('salt', 1), unguarded.controller.buy('salt', 1)]);
        assert.equals(2, unguarded.grants.length, 'the controller itself does not deduplicate');

        const h = harness(100000);
        const guard = new TapGuard();
        const button: TapNode = { name: 'Btn', activeInHierarchy: true, isValid: true };
        const pending: Array<Promise<boolean>> = [];
        for (let i = 0; i < 2; i++) {
            const event: TapEvent = { type: 'touch-end' };
            guard.intercept(button, event, () => {
                if (event.type === 'touch-end') pending.push(guard.runExclusive(() => h.controller.buy('salt', 1)));
            });
        }
        await Promise.all(pending);
        assert.equals(1, h.grants.length);
    });

    suite.test('買入：扣銀兩、入庫、存檔各一次', async () => {
        const h = harness(100000);
        const r = await h.controller.buy('salt', 3);
        assert.isTrue(r.ok);
        if (!r.ok) return;
        assert.equals(100000 - r.amount, h.silver);
        assert.equals(1, h.grants.length);
        assert.equals('salt', h.grants[0].itemId);
        assert.equals(3, h.grants[0].count);
        assert.equals(1, h.saves);
        assert.equals(1, h.save.log.length);
    });

    suite.test('買入：銀兩不足整筆不成交（不入庫、不存檔、錢包不變）', async () => {
        const h = harness(0);
        const r = await h.controller.buy('salt', 1);
        assert.isFalse(r.ok);
        assert.equals(0, h.silver);
        assert.equals(0, h.grants.length);
        assert.equals(0, h.saves);
    });

    suite.test('買入：入庫失敗就退回銀兩，回 grant-failed', async () => {
        const h = harness(100000);
        h.grantOk = false;
        const before = h.silver;
        const r = await h.controller.buy('oil', 2);
        assert.isFalse(r.ok);
        if (!r.ok) assert.equals('grant-failed', r.reason);
        assert.equals(before, h.silver);
        assert.equals(0, h.saves);
    });

    suite.test('買入：未知品項直接拒絕，不扣錢', async () => {
        const h = harness(100000);
        const r = await h.controller.buy('no_such_item', 1);
        assert.isFalse(r.ok);
        assert.equals(100000, h.silver);
        assert.equals(0, h.grants.length);
    });

    suite.test('賣作品：入帳銀兩、從帳本移除、存檔', () => {
        const h = harness(0, [{ uid: 'w_1', recipeId: 'r_tea', quality: 'good', heirloom: false }]);
        const r = h.controller.sell('w_1');
        assert.isTrue(r.ok);
        if (!r.ok) return;
        assert.equals(r.amount, h.silver);
        assert.equals('w_1', h.removed[0]);
        assert.equals(1, h.saves);
    });

    suite.test('賣作品：傳家寶拒絕，銀兩與帳本都不動', () => {
        const h = harness(0, [{ uid: 'w_2', recipeId: 'r_tea', quality: 'heirloom', heirloom: true }]);
        const r = h.controller.sell('w_2');
        assert.isFalse(r.ok);
        if (!r.ok) assert.equals('heirloom', r.reason);
        assert.equals(0, h.silver);
        assert.equals(0, h.removed.length);
    });

    suite.test('賣作品：移除失敗就扣回銀兩，不存檔', () => {
        const h = harness(0, [{ uid: 'w_3', recipeId: 'r_tea', quality: 'fine', heirloom: false }]);
        h.removeOk = false;
        const r = h.controller.sell('w_3');
        assert.isFalse(r.ok);
        assert.equals(0, h.silver);
        assert.equals(0, h.saves);
    });

    suite.test('賣作品：找不到的 uid 回 work-missing', () => {
        const h = harness(0);
        const r = h.controller.sell('w_none');
        assert.isFalse(r.ok);
        if (!r.ok) assert.equals('work-missing', r.reason);
    });

    suite.test('列表：買入列對應每個品項；賣出列傳家寶不可賣', () => {
        const h = harness(0, [
            { uid: 'w_a', recipeId: 'r_tea', quality: 'good', heirloom: false },
            { uid: 'w_b', recipeId: 'r_tea', quality: 'heirloom', heirloom: true },
        ], true);
        // 雜貨鋪每季只上架部分品項：輪替 3～5 樣＋當季限定 1 樣
        const n = h.controller.buyRows().length;
        assert.isTrue(n >= 4 && n <= 6);
        const rows = h.controller.sellRows();
        assert.equals(2, rows.length);
        assert.isTrue(rows[0].sellable);
        assert.isFalse(rows[1].sellable);
    });

    suite.test('錢包 HUD：交易後 walletLines 反映新餘額（買扣銀兩、賣入帳）', async () => {
        const h = harness(100, [{ uid: 'w_hud', recipeId: 'r_tea', quality: 'good', heirloom: false }]);
        const port: GroceryWalletPort = {
            balance: (c) => (c === 'silver' ? h.silver : 0),
            spend: (c, a) => (c === 'silver' && h.silver >= a ? ((h.silver -= a), true) : false),
            credit: (c, a) => { if (c === 'silver') h.silver += a; },
        };
        assert.equals(100, walletLines(port)[0].amount);
        const bought = await h.controller.buy('salt', 2);
        assert.isTrue(bought.ok);
        assert.equals(100 - (bought.ok ? bought.amount : 0), walletLines(port)[0].amount);
        const sold = h.controller.sell('w_hud');
        assert.isTrue(sold.ok);
        assert.equals(h.silver, walletLines(port)[0].amount);
        assert.equals(1, walletLines(port).length);
    });

    suite.test('雜貨鋪入口：tofu 熱區掛在 mkt_grocery（點它開面板、練手藝分頁才進豆腐）', () => {
        const spots = (readJson('life-practice-hotspots.json') as { hotspots: Array<{ skillId: string; sceneId: string }> }).hotspots;
        const tofu = spots.filter((sp) => sp.skillId === 'tofu');
        assert.equals(1, tofu.length);
        assert.equals('mkt_grocery', tofu[0].sceneId);
    });

    suite.test('買入：入庫拋錯就退回銀兩，不寫市場紀錄', async () => {
        const h = harness(100);
        const throwing = new GroceryShopController({
            cfg: { ...cfg, rotation: undefined }, seasonCfg, wallet: { balance: () => h.silver, spend: (_c, a) => { h.silver -= a; return true; }, credit: (_c, a) => { h.silver += a; } },
            season: () => 8, getSave: () => h.save, setSave: (s) => { h.save = s; h.saves++; },
            grantItem: async () => { throw new Error('bag'); }, removeWork: () => true, works: () => [],
        });
        const r = await throwing.buy('salt', 2);
        assert.isFalse(r.ok);
        if (!r.ok) assert.equals('grant-failed', r.reason);
        assert.equals(100, h.silver);
        assert.equals(0, h.saves);
    });

    suite.test('存檔：舊檔缺欄位讀回空市場；市場狀態 JSON 往返不變', async () => {
        const empty = normalizeGroceryMarket(undefined);
        assert.equals(0, Object.keys(empty.prevPrice).length);
        assert.equals(0, empty.log.length);
        assert.equals(1, empty.nextSeq);
        const h = harness(100000);
        const r = await h.controller.buy('oil', 2);
        assert.isTrue(r.ok);
        const back = normalizeGroceryMarket(JSON.parse(JSON.stringify(h.save)));
        assert.equals(h.save.nextSeq, back.nextSeq);
        assert.equals(h.save.log.length, back.log.length);
        assert.equals(h.save.prevPrice['oil'], back.prevPrice['oil']);
        const junk = normalizeGroceryMarket({ prevPrice: { a: 'x', b: 3 }, log: 'no', nextSeq: -4 });
        assert.equals(undefined, junk.prevPrice['a']);
        assert.equals(3, junk.prevPrice['b']);
        assert.equals(0, junk.log.length);
        assert.equals(1, junk.nextSeq);
    });

    return suite;
}
