/**
 * GroceryStock 測試（雜貨鋪每季進貨、節慶特價）
 *
 * 驗證：每季上架數落在輪替範圍內、季節限定只在該季出現、跨季會換貨、同季同結果；
 * 節慶特價 1～2 樣且取自當季上架貨；節慶日判斷；買入會檢查上架並套用特價；設定檔驗證。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/GroceryStock.test.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    buyGrocery, EMPTY_GROCERY_MARKET, GroceryWalletPort, parseGroceryShopConfig, quoteSeasonal,
} from '../assets/scripts/core/economy/GroceryShopModel';
import { festivalOn, festivalSpecials, stockForSeason } from '../assets/scripts/core/economy/GroceryStock';
import { parseSeasonalPriceConfig } from '../assets/scripts/core/economy/SeasonalPriceDrift';
import { itemDefOf } from '../assets/scripts/core/systems/ItemDef';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const readJson = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));
const cfg = parseGroceryShopConfig(readJson('grocery-shop.json'));
const seasonCfg = parseSeasonalPriceConfig(readJson('seasonal-price-drift.provisional.json'));

function makeWallet(silver: number): GroceryWalletPort & { silver: number } {
    const w = {
        silver,
        balance(c: string) { return c === 'silver' ? w.silver : 0; },
        spend(c: string, amount: number) {
            if (c !== 'silver' || w.silver < amount) return false;
            w.silver -= amount; return true;
        },
        credit(c: string, amount: number) { if (c === 'silver') w.silver += amount; },
    };
    return w;
}

/** 季序 0～15（四年）：涵蓋四季各四次。 */
const SEASONS = Array.from({ length: 16 }, (_, i) => i);

export function createGroceryStockSuite(): TestSuite {
    const suite = new TestSuite('GroceryStock (每季進貨與節慶特價)');

    suite.test('每季上架數 = 輪替 3～5 樣＋當季限定，同季同結果', () => {
        for (const s of SEASONS) {
            const a = stockForSeason(cfg, s);
            const b = stockForSeason(cfg, s);
            assert.equals(a.join(','), b.join(','));
            const general = a.filter((id) => !cfg.items.find((i) => i.itemId === id)?.seasons).length;
            assert.isTrue(general >= 3 && general <= 5);
        }
    });

    suite.test('季節限定品項只在該季上架', () => {
        for (const s of SEASONS) {
            const stock = stockForSeason(cfg, s);
            for (const item of cfg.items) {
                if (!item.seasons) continue;
                assert.equals(item.seasons.includes(((s % 4) + 4) % 4), stock.includes(item.itemId));
            }
        }
    });

    suite.test('grocery-shop.json 每個 itemId 都在品項表（ITEM_DEFS）裡', () => {
        for (const item of cfg.items) {
            assert.isTrue(itemDefOf(item.itemId) !== null, `品項表缺少 ${item.itemId}`);
        }
    });

    suite.test('跨季會換貨（不是每季都一模一樣）', () => {
        const keys = new Set(SEASONS.map((s) => stockForSeason(cfg, s).join(',')));
        assert.isTrue(keys.size > 4);
    });

    suite.test('沒有 rotation 設定時全部品項常駐（舊行為）', () => {
        const plain = parseGroceryShopConfig({ ...readJson('grocery-shop.json') as object, rotation: undefined });
        assert.equals(plain.items.length, stockForSeason(plain, 3).length);
    });

    suite.test('節慶特價 1～2 樣，取自當季上架貨，同節慶同年結果相同', () => {
        for (const s of [0, 1, 2, 3]) {
            const stock = stockForSeason(cfg, s);
            const sp = festivalSpecials(cfg, stock, { key: 'lantern', year: 2026 });
            assert.isTrue(sp.itemIds.length >= 1 && sp.itemIds.length <= 2);
            for (const id of sp.itemIds) assert.isTrue(stock.includes(id));
            assert.equals(sp.itemIds.join(','), festivalSpecials(cfg, stock, { key: 'lantern', year: 2026 }).itemIds.join(','));
            assert.equals(cfg.festivalSale!.rate, sp.rate);
        }
    });

    suite.test('非節慶日沒有特價', () => {
        const sp = festivalSpecials(cfg, stockForSeason(cfg, 0), null);
        assert.equals(0, sp.itemIds.length);
        assert.equals(1, sp.rate);
    });

    suite.test('節慶日判斷：節慶回 key，換季日與平日回 null', () => {
        assert.equals('new_year', festivalOn({ year: 2026, month: 2, day: 17 })!.key);
        assert.equals(null, festivalOn({ year: 2026, month: 2, day: 4 }));
        assert.equals(null, festivalOn({ year: 2026, month: 3, day: 15 }));
    });

    suite.test('買入：未上架品項拒絕，錢包與紀錄不變', () => {
        const stock = stockForSeason(cfg, 0);
        const missing = cfg.items.find((i) => !stock.includes(i.itemId) && !i.seasons);
        assert.isTrue(!!missing);
        const wallet = makeWallet(1000);
        const r = buyGrocery({ cfg, seasonCfg, wallet, save: EMPTY_GROCERY_MARKET, itemId: missing!.itemId, count: 1, season: 0, inStock: stock });
        assert.isFalse(r.ok);
        if (!r.ok) assert.equals('out-of-stock', r.reason);
        assert.equals(1000, wallet.silver);
    });

    suite.test('買入：特價品項按折扣計價（最低 1），非特價品項照季價', () => {
        const stock = stockForSeason(cfg, 0);
        const item = cfg.items.find((i) => stock.includes(i.itemId))!;
        const base = quoteSeasonal(item.itemId, item.basePrice, 0, EMPTY_GROCERY_MARKET, seasonCfg, cfg).price;
        const onSale = buyGrocery({ cfg, seasonCfg, wallet: makeWallet(1000), save: EMPTY_GROCERY_MARKET, itemId: item.itemId, count: 2, season: 0, inStock: stock, specialItemIds: [item.itemId], specialRate: 0.8 });
        const normal = buyGrocery({ cfg, seasonCfg, wallet: makeWallet(1000), save: EMPTY_GROCERY_MARKET, itemId: item.itemId, count: 2, season: 0, inStock: stock });
        assert.isTrue(onSale.ok && normal.ok);
        if (onSale.ok && normal.ok) {
            assert.equals(Math.max(1, Math.round(base * 0.8)) * 2, onSale.amount);
            assert.equals(base * 2, normal.amount);
        }
    });

    suite.test('設定檔驗證：rotation、festivalSale、seasons 不合法就丟錯', () => {
        const raw = readJson('grocery-shop.json') as Record<string, any>;
        const bad = (patch: Record<string, unknown>) => {
            let threw = false;
            try { parseGroceryShopConfig({ ...raw, ...patch }); } catch { threw = true; }
            return threw;
        };
        assert.isTrue(bad({ rotation: { min: 5, max: 3 } }));
        assert.isTrue(bad({ festivalSale: { rate: 1.5, min: 1, max: 2 } }));
        const items = raw.items.map((it: any, i: number) => (i === 0 ? { ...it, seasons: [4] } : it));
        assert.isTrue(bad({ items }));
    });

    return suite;
}

if (require.main === module) {
    createGroceryStockSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                console.log(`[${r.passed ? 'PASS' : 'FAIL'}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}
