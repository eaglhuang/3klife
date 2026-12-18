/**
 * LifeMarketTrade — 市場買賣入口的資料：開關預設關、商鋪存在於店面表、商品來源（grocery-shop）有茶葉
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { matchesBuyFilter, GroceryItemDef } from '../assets/scripts/core/economy/GroceryShopModel';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');

export function createLifeMarketTradeSuite(): TestSuite {
    const suite = new TestSuite('LifeMarketTrade（市場買賣入口）');

    suite.test('開關預設關，且列出的商鋪是清風茶館', () => {
        const file = JSON.parse(fs.readFileSync(path.join(DATA, 'life-market-trade.json'), 'utf8')) as { enabled: boolean; venues: Record<string, unknown> };
        assert.equals(file.enabled, false);
        assert.isTrue(!!file.venues.mkt_teahouse, '缺 mkt_teahouse');
    });

    suite.test('商鋪存在於店面表，商品來源 grocery-shop 含茶葉', () => {
        const shops = (JSON.parse(fs.readFileSync(path.join(DATA, 'life-shop-entry.json'), 'utf8')) as { shops: Record<string, unknown> }).shops;
        assert.isTrue(!!shops.mkt_teahouse, 'life-shop-entry 缺 mkt_teahouse');
        const goods = fs.readFileSync(path.join(DATA, 'grocery-shop.json'), 'utf8');
        assert.isTrue(goods.includes('"itemId": "tea_leaf"'), 'grocery-shop 缺 tea_leaf');
        assert.isTrue(goods.includes('"tags": ["tea"]'), 'tea_leaf 缺 tea 標籤');
    });

    suite.test('買賣篩選：茶館 tag tea 只留茶葉，未給篩選全留，預設店 mkt_grocery', () => {
        const tea: GroceryItemDef = { itemId: 'tea_leaf', nameKey: 'k', kind: 'grocery', basePrice: 9, tags: ['tea'] };
        const salt: GroceryItemDef = { itemId: 'salt', nameKey: 'k', kind: 'grocery', basePrice: 8 };
        assert.isTrue(matchesBuyFilter(tea, { tag: 'tea' }));
        assert.isTrue(!matchesBuyFilter(salt, { tag: 'tea' }));
        assert.isTrue(matchesBuyFilter(salt, undefined));
        assert.isTrue(matchesBuyFilter(salt, { shopId: 'mkt_grocery' }), '預設店為 mkt_grocery');
        assert.isTrue(!matchesBuyFilter(tea, { shopId: 'mkt_teahouse' }));
    });

    return suite;
}
