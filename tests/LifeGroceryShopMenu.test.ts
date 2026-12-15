/**
 * LifeGroceryShopMenu.test.ts — 雜貨鋪街上選單的資料前提（12/06 整合實測回歸）
 * 雜貨鋪同時有「進店玩一次」小玩法與「出售成品」入口；舊版小玩法分支先 return，導致出售入口永遠不出現。
 * 這裡鎖住資料前提：mkt_grocery 有小玩法定義與店家一句話、出售入口文字鍵存在於四語系。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..');

function readJson<T>(rel: string): T {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as T;
}

export function createLifeGroceryShopMenuSuite(): TestSuite {
    const suite = new TestSuite('LifeGroceryShopMenu (12/06 整合回歸)');

    suite.test('雜貨鋪有店面小玩法定義（選單會同時給「進店玩一次」與「出售成品」）', () => {
        const games = readJson<{ shops: Record<string, { game?: string; lineKey?: string }> }>('assets/resources/data/life-shop-games.json');
        const grocery = games.shops['mkt_grocery'];
        assert.isTrue(!!grocery, '缺 mkt_grocery 小玩法定義');
        assert.isTrue(!!grocery.lineKey, 'mkt_grocery 缺 lineKey');
    });

    suite.test('出售入口文字鍵（life.market_sell.title）四語系齊全', () => {
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = readJson<Record<string, string>>(`assets/resources/i18n/${lang}.json`);
            assert.isTrue(typeof dict['life.market_sell.title'] === 'string' && dict['life.market_sell.title'].length > 0, `${lang} 缺 life.market_sell.title`);
        }
    });

    return suite;
}
