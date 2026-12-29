/**
 * 第一年春季／夏季目標文案：「免費練習」寫明店名（只點名鐵匠鋪）。
 * 新鍵 year1.first.learn.errand_guild_v3 / year1.first.work.summer_guild_v3；FirstYearGoals 須引用新鍵。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';

const read = (path: string): string => readFileSync(join(process.cwd(), path), 'utf-8');

const NEW_ERRAND = 'year1.first.learn.errand_guild_v3';
const NEW_SUMMER = 'year1.first.work.summer_guild_v3';
const OLD_ERRAND = 'year1.first.learn.errand_guild_v2';
const OLD_SUMMER = 'year1.first.work.summer_guild_v2';
const SHOP = '鐵匠鋪';
const OTHER_SHOPS = ['論道茶館', '雜貨鋪'];

export function createFirstYearFreePracticeShopsSuite(): TestSuite {
    const suite = new TestSuite('FirstYearFreePracticeShops');

    const zhOf = (key: string): string => {
        const req = JSON.parse(read('i18n-requests/PROG-r57-first-year-free-practice.json'));
        const hit = req.requests.find((r: { key: string }) => r.key === key);
        return hit ? hit.zhTW : '';
    };

    suite.test('春季 errand 新鍵 zh-TW 寫明鐵匠鋪（只點名一家）', () => {
        const zh = zhOf(NEW_ERRAND);
        assert.isTrue(zh.includes(SHOP), `${NEW_ERRAND} 缺「${SHOP}」：${zh}`);
        for (const shop of OTHER_SHOPS) assert.isFalse(zh.includes(shop), `${NEW_ERRAND} 不應含「${shop}」`);
    });

    suite.test('夏季 summer 新鍵 zh-TW 寫明鐵匠鋪（只點名一家）', () => {
        const zh = zhOf(NEW_SUMMER);
        assert.isTrue(zh.includes(SHOP), `${NEW_SUMMER} 缺「${SHOP}」：${zh}`);
        for (const shop of OTHER_SHOPS) assert.isFalse(zh.includes(shop), `${NEW_SUMMER} 不應含「${shop}」`);
    });

    suite.test('FIRST_YEAR_ZH 有 v3 兩鍵的中文後備，且不露鍵名', () => {
        const { FIRST_YEAR_ZH } = require('../assets/scripts/core/systems/FirstYearGoals') as typeof import('../assets/scripts/core/systems/FirstYearGoals');
        for (const key of [NEW_ERRAND, NEW_SUMMER]) {
            const zh = FIRST_YEAR_ZH[key];
            assert.isTrue(typeof zh === 'string' && zh.length > 0, `FIRST_YEAR_ZH 缺 ${key}`);
            assert.isTrue(zh !== key, `${key} 後備等於鍵名`);
            assert.equals(zhOf(key), zh, `${key} 後備與 PROG zh-TW 不一致`);
        }
    });

    suite.test('FirstYearGoals 引用新鍵，不再引用舊鍵', () => {
        const src = read('assets/scripts/core/systems/FirstYearGoals.ts');
        assert.isTrue(src.includes(`'${NEW_ERRAND}'`), `缺 ${NEW_ERRAND}`);
        assert.isTrue(src.includes(`'${NEW_SUMMER}'`), `缺 ${NEW_SUMMER}`);
        assert.isFalse(src.includes(`actionKey: '${OLD_ERRAND}'`), `仍引用舊鍵 ${OLD_ERRAND}`);
        assert.isFalse(src.includes(`actionKey: '${OLD_SUMMER}'`), `仍引用舊鍵 ${OLD_SUMMER}`);
    });

    return suite;
}
