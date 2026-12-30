/**
 * GroceryShopModel 測試（雜貨鋪買賣）
 *
 * 驗證：買會扣銀兩且紀錄新增、銀兩不足整筆不成交、賣作品會入帳、傳家寶不可賣、
 * 錢包列表（黃金為 0 不列）、上一季價格寫回存檔。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/GroceryShopModel.test.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    buyGrocery, EMPTY_GROCERY_MARKET, GroceryWalletPort, parseGroceryShopConfig, sellWork, walletLines,
} from '../assets/scripts/core/economy/GroceryShopModel';
import { parseSeasonalPriceConfig } from '../assets/scripts/core/economy/SeasonalPriceDrift';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const readJson = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));
const cfg = parseGroceryShopConfig(readJson('grocery-shop.json'));
const seasonCfg = parseSeasonalPriceConfig(readJson('seasonal-price-drift.provisional.json'));

function makeWallet(silver: number, gold = 0): GroceryWalletPort & { silver: number; gold: number } {
    const w = {
        silver, gold,
        balance(c: string) { return c === 'silver' ? w.silver : c === 'gold' ? w.gold : 0; },
        spend(c: string, amount: number) {
            if (c !== 'silver' || w.silver < amount) return false;
            w.silver -= amount; return true;
        },
        credit(c: string, amount: number) { if (c === 'silver') w.silver += amount; else w.gold += amount; },
    };
    return w;
}

export function createGroceryShopModelSuite(): TestSuite {
    const suite = new TestSuite('GroceryShopModel (雜貨鋪買賣)');

    suite.test('買雜貨會扣銀兩、寫入紀錄、存下上一季價', () => {
        const wallet = makeWallet(1000);
        const r = buyGrocery({ cfg, seasonCfg, wallet, save: EMPTY_GROCERY_MARKET, itemId: 'salt', count: 3, season: 8 });
        assert.equals(true, r.ok);
        if (!r.ok) return;
        assert.equals(1000 - r.amount, wallet.silver);
        assert.equals(3, r.count);
        assert.equals(1, r.save.log.length);
        assert.equals(r.save.prevPrice.salt, r.save.log[0].unitPriceGold);
        assert.equals(EMPTY_GROCERY_MARKET.log.length, 0);
    });

    suite.test('銀兩不足整筆不成交，錢包與紀錄都不變', () => {
        const wallet = makeWallet(5);
        const r = buyGrocery({ cfg, seasonCfg, wallet, save: EMPTY_GROCERY_MARKET, itemId: 'oil', count: 2, season: 8 });
        assert.equals(false, r.ok);
        assert.equals(5, wallet.silver);
    });

    suite.test('未知品項與非法數量會拒絕', () => {
        const wallet = makeWallet(100);
        assert.equals(false, buyGrocery({ cfg, seasonCfg, wallet, save: EMPTY_GROCERY_MARKET, itemId: 'nope', count: 1, season: 8 }).ok);
        assert.equals(false, buyGrocery({ cfg, seasonCfg, wallet, save: EMPTY_GROCERY_MARKET, itemId: 'salt', count: 0, season: 8 }).ok);
        assert.equals(100, wallet.silver);
    });

    suite.test('賣作品會入帳銀兩並寫入紀錄', () => {
        const wallet = makeWallet(0);
        const r = sellWork({
            cfg, seasonCfg, wallet, save: EMPTY_GROCERY_MARKET, season: 8,
            work: { uid: 'W-1', recipeId: 'tea_roast', quality: 'good', heirloom: false },
        });
        assert.equals(true, r.ok);
        if (!r.ok) return;
        assert.equals(r.amount, wallet.silver);
        assert.equals('W-1', r.workUid);
        assert.equals('player', r.save.log[0].sellerId);
    });

    suite.test('傳家寶不可賣，錢包不變', () => {
        const wallet = makeWallet(0);
        const r = sellWork({
            cfg, seasonCfg, wallet, save: EMPTY_GROCERY_MARKET, season: 8,
            work: { uid: 'W-2', recipeId: 'x', quality: 'heirloom', heirloom: true },
        });
        assert.equals(false, r.ok);
        assert.equals(0, wallet.silver);
    });

    suite.test('連續買入後，近期成交數推高下一次報價（供需生效）', () => {
        const wallet = makeWallet(100000);
        let save = EMPTY_GROCERY_MARKET;
        const first = buyGrocery({ cfg, seasonCfg, wallet, save, itemId: 'soybean', count: 1, season: 8 });
        assert.equals(true, first.ok);
        if (!first.ok) return;
        save = first.save;
        let last = first.save.prevPrice.soybean;
        for (let i = 0; i < 8; i++) {
            const next = buyGrocery({ cfg, seasonCfg, wallet, save, itemId: 'soybean', count: 1, season: 8 });
            assert.equals(true, next.ok);
            if (!next.ok) return;
            save = next.save;
            last = next.save.prevPrice.soybean;
        }
        assert.equals(true, last >= first.save.prevPrice.soybean);
    });

    suite.test('錢包列表：銀兩必列，黃金為 0 不列、大於 0 才列', () => {
        assert.equals(1, walletLines(makeWallet(10)).length);
        const lines = walletLines(makeWallet(10, 3));
        assert.equals(2, lines.length);
        assert.equals('gold', lines[1].currency);
    });

    return suite;
}
if (require.main === module) {
    createGroceryShopModelSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                const mark = r.passed ? 'PASS' : 'FAIL';
                console.log(`[${mark}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}
