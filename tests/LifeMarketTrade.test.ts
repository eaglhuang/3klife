/**
 * LifeMarketTrade — 市場買賣入口的資料：開關預設關、商鋪存在於店面表、商品來源（grocery-shop）有茶葉
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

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
    });

    return suite;
}
