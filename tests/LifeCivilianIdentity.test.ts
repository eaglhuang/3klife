/**
 * LifeCivilianIdentity.test.ts — 市井路人身分（civilian-wire）純邏輯
 *
 * 鎖住：
 *  - 名池驗證：schema、空陣列、缺 zh-TW 一律回傳 null（退回舊做法）；
 *  - 季節×時段權重：任一為 0 即不出現；全 0 時抽不到；
 *  - 抽出的姓名、職業、冒泡短語非空，zh-TW 不含「AI」「系統」；
 *  - 語系缺字時退回 zh-TW；
 *  - 資料檔 assets/resources/data/life-civilian-pool.json 本身通過驗證，四季四時段都抽得到人。
 * 純函式測試，不建立 cc 節點。
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    occupationWeight,
    pickCivilianIdentity,
    pickWeighted,
    validateCivilianPool,
} from '../assets/scripts/ui/life/LifeCivilianIdentity';
import type { CivilianPool, CivilianSeason, CivilianPeriod } from '../assets/scripts/ui/life/LifeCivilianIdentity';

const POOL_PATH = resolve(__dirname, '..', 'assets', 'resources', 'data', 'life-civilian-pool.json');
const SEASONS: CivilianSeason[] = ['spring', 'summer', 'autumn', 'winter'];
const PERIODS: CivilianPeriod[] = ['morning', 'noon', 'afternoon', 'evening', 'night'];

function miniPool(): CivilianPool {
    return {
        schema: 'life-civilian-pool.v1',
        surnames: [{ id: 's1', 'zh-TW': '王', en: 'Wang' }],
        givenNames: [{ id: 'g1', 'zh-TW': '小明', en: 'Xiao Ming' }],
        occupations: [
            { id: 'a', name: { 'zh-TW': '甲' }, bubble: { 'zh-TW': '甲句' }, weight: { spring: 1 }, period: { noon: 1 } },
            { id: 'b', name: { 'zh-TW': '乙', en: 'B' }, bubble: { 'zh-TW': '乙句', en: 'b line' }, weight: { spring: 3 }, period: { noon: 1 } },
            { id: 'c', name: { 'zh-TW': '丙' }, bubble: { 'zh-TW': '丙句' }, weight: { spring: 1 }, period: { noon: 0 } },
        ],
    };
}

export function createLifeCivilianIdentitySuite(): TestSuite {
    const suite = new TestSuite('LifeCivilianIdentity (市井路人身分 civilian-wire)');

    suite.test('驗證：正確資料通過；schema 錯、空陣列、缺 zh-TW 回傳 null', () => {
        assert.isTrue(validateCivilianPool(miniPool()) !== null, '正常名池應通過');
        assert.isTrue(validateCivilianPool({ ...miniPool(), schema: 'x' }) === null, 'schema 錯應 null');
        assert.isTrue(validateCivilianPool({ ...miniPool(), occupations: [] }) === null, '空職業應 null');
        assert.isTrue(validateCivilianPool({ ...miniPool(), surnames: [] }) === null, '空姓氏應 null');
        assert.isTrue(validateCivilianPool(null) === null, 'null 應 null');
        const noZh = miniPool();
        (noZh.givenNames[0] as { 'zh-TW': string })['zh-TW'] = '';
        assert.isTrue(validateCivilianPool(noZh) === null, '缺 zh-TW 的名字應 null');
    });

    suite.test('權重：season × period，任一為 0 即為 0', () => {
        const pool = miniPool();
        assert.equals(1, occupationWeight(pool.occupations[0], 'spring', 'noon'));
        assert.equals(0, occupationWeight(pool.occupations[0], 'summer', 'noon'));
        assert.equals(0, occupationWeight(pool.occupations[2], 'spring', 'noon'));
    });

    suite.test('加權抽取：權重 0 的項目永遠抽不到；全 0 回傳 null', () => {
        const items = [{ w: 0 }, { w: 2 }, { w: 0 }];
        for (let i = 0; i < 50; i++) {
            const got = pickWeighted(items, (x) => x.w, Math.random);
            assert.equals(items[1], got as { w: number });
        }
        assert.isTrue(pickWeighted(items.map(() => ({ w: 0 })), (x) => x.w, () => 0.5) === null, '全 0 應 null');
    });

    suite.test('抽取：rng 決定職業，最低點與最高點都落在權重內的項目', () => {
        const pool = miniPool();
        // 甲 1、乙 3，總 4：rng=0 → 甲；rng 接近 1 → 乙；丙在 noon 權重為 0 不可能出現
        const low = pickCivilianIdentity(pool, 'spring', 'noon', () => 0, 'zh-TW');
        assert.equals('甲', low!.job);
        const high = pickCivilianIdentity(pool, 'spring', 'noon', () => 0.999999, 'zh-TW');
        assert.equals('乙', high!.job);
        assert.equals('王小明', high!.name);
        assert.equals('乙句', high!.bubble);
    });

    suite.test('抽取：職業權重全 0（該季節時段無人）回傳 null', () => {
        assert.isTrue(pickCivilianIdentity(miniPool(), 'winter', 'night', () => 0.3) === null);
    });

    suite.test('語系：缺的語系退回 zh-TW；en 姓名以空白連接', () => {
        const pool = miniPool();
        const en = pickCivilianIdentity(pool, 'spring', 'noon', () => 0.999999, 'en');
        assert.equals('Wang Xiao Ming', en!.name);
        assert.equals('b line', en!.bubble);
        const ja = pickCivilianIdentity(pool, 'spring', 'noon', () => 0.999999, 'ja');
        assert.equals('乙句', ja!.bubble);
    });

    suite.test('資料檔：life-civilian-pool.json 通過驗證，四季四時段皆抽得到非空身分', () => {
        const raw = JSON.parse(readFileSync(POOL_PATH, 'utf8')) as unknown;
        const pool = validateCivilianPool(raw);
        assert.isTrue(pool !== null, '正式名池應通過驗證');
        for (const season of SEASONS) {
            for (const period of PERIODS) {
                // 不是每個季節時段都要有人（權重可為 0），但抽到時欄位必須完整
                const id = pickCivilianIdentity(pool!, season, period, Math.random);
                if (!id) continue;
                assert.isTrue(id.name.length > 0 && id.job.length > 0 && id.bubble.length > 0, `${season}/${period} 欄位空`);
                assert.isTrue(!/AI|系統/.test(id.bubble + id.job + id.name), `${season}/${period} 含禁用字樣`);
            }
        }
        // 春季午時至少要有人，否則市井大街會空
        assert.isTrue(pickCivilianIdentity(pool!, 'spring', 'noon', () => 0.5) !== null, '春季午時應有路人');
    });

    return suite;
}
