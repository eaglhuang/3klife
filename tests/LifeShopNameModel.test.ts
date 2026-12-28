/**
 * LifeShopNameModel.test.ts — 市井大街店名與季節促銷語的純邏輯測試（PROG-2-12130）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    parseShopNames, pickLocalized, SHOP_PROMO_ENABLED, seasonPromoFor, shopNameFor,
} from '../assets/scripts/ui/life/LifeShopNameModel';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const rawShopNames = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-shop-names.json'), 'utf8'));
const streetCfg = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-proto-street.json'), 'utf8'));

const eq = <T>(actual: T, expected: T): void => assert.equals(expected, actual);

export function createLifeShopNameModelSuite(): TestSuite {
    const suite = new TestSuite('LifeShopNameModel (PROG-2-12130)');

    suite.test('資料：解析成功，且每棟街上建築都有店名候選', () => {
        const cfg = parseShopNames(rawShopNames);
        assert.isTrue(cfg !== null, '正式資料應可解析');
        for (const v of streetCfg.venues as string[]) {
            assert.isTrue(shopNameFor(cfg, v, 'zh-TW') !== null, `缺店名 ${v}`);
        }
    });

    suite.test('店名：依語系取字，缺語系退回 zh-TW，未知語系也退回 zh-TW', () => {
        const cfg = parseShopNames(rawShopNames);
        eq(shopNameFor(cfg, 'mkt_inn', 'zh-TW'), '悅來客棧');
        eq(shopNameFor(cfg, 'mkt_inn', 'en'), 'Yuelai Inn');
        eq(shopNameFor(cfg, 'mkt_inn', 'fr'), '悅來客棧');
    });

    suite.test('店名：pick 取模，超出範圍不爆', () => {
        const cfg = parseShopNames(rawShopNames);
        eq(shopNameFor(cfg, 'mkt_inn', 'zh-TW', 0), '悅來客棧');
        eq(shopNameFor(cfg, 'mkt_inn', 'zh-TW', 3), '悅來客棧');
        eq(shopNameFor(cfg, 'mkt_inn', 'zh-TW', -1), '歸雁客棧');
    });

    suite.test('季節促銷語：預設關，開關關閉時一律回 null', () => {
        const cfg = parseShopNames(rawShopNames);
        assert.isTrue(SHOP_PROMO_ENABLED === false, '促銷語預設必須關');
        for (let s = 1; s <= 4; s++) assert.isTrue(seasonPromoFor(cfg, s, 'zh-TW') === null, `春夏秋冬 ${s} 應關`);
    });

    suite.test('季節促銷語：開關打開時春夏秋冬對應 1..4，超出範圍回 null', () => {
        const cfg = parseShopNames(rawShopNames);
        eq(seasonPromoFor(cfg, 1, 'en', true), 'Spring sprouts: fresh stock all week');
        assert.isTrue(seasonPromoFor(cfg, 2, 'zh-TW', true)!.indexOf('盛夏') === 0);
        assert.isTrue(seasonPromoFor(cfg, 4, 'zh-TW', true)!.indexOf('寒冬') === 0);
        assert.isTrue(seasonPromoFor(cfg, 0, 'zh-TW', true) === null);
        assert.isTrue(seasonPromoFor(cfg, 5, 'zh-TW', true) === null);
    });

    suite.test('讀不到資料：null 或格式錯誤時一律回 null（呼叫端沿用舊文字）', () => {
        assert.isTrue(parseShopNames(null) === null);
        assert.isTrue(parseShopNames({ shops: 'x' }) === null);
        assert.isTrue(parseShopNames({ shops: [] }) === null);
        assert.isTrue(shopNameFor(null, 'mkt_inn', 'zh-TW') === null);
        assert.isTrue(seasonPromoFor(null, 1, 'zh-TW', true) === null);
        const cfg = parseShopNames(rawShopNames);
        assert.isTrue(shopNameFor(cfg, 'no_such_venue', 'zh-TW') === null);
    });

    suite.test('pickLocalized：空字串視為缺', () => {
        assert.isTrue(pickLocalized({ 'zh-TW': '' }, 'zh-TW') === null);
        assert.isTrue(pickLocalized(undefined, 'zh-TW') === null);
    });

    return suite;
}
