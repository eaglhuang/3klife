/**
 * LifeGeneralPrefs.test.ts — 武將喜好表（general-prefs.json）資料完整性與讀取函式
 * 1. 表內武將與 life-profile.json 的武將一一對應（每位有生活圈資料的武將都有喜好）。
 * 2. 全表通過 parseGeneralPrefs 驗證（喜好 2～3、討厭 1、場所 1～2、作息合法、標籤與場景 id 存在）。
 * 3. getGeneralPrefs 讀取：命中回傳、查無回 null、不吃原型鏈鍵。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    getGeneralPrefs,
    parseGeneralPrefs,
    type GeneralPrefsRefs,
    type GeneralPrefsTable,
} from '../assets/scripts/core/life/GeneralPrefs';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));

// 送禮標籤清單（同 LifeGiftPreferenceCoverage.test.ts 的 GIFT_CATALOG）
const GIFT_TAGS = [
    'tag_weapon', 'tag_document', 'tag_meat', 'tag_wine', 'tag_tea', 'tag_book', 'tag_music', 'tag_horse',
    'tag_food', 'tag_cloth', 'tag_craft', 'tag_toy', 'tag_material', 'tag_boat',
    'tag_feather_fan', 'tag_gambling', 'tag_poetry',
];

function refs(): GeneralPrefsRefs {
    const areaMaps = readJson('life-area-maps.json') as { areas: { scenes: { id: string }[] }[] };
    const sceneIds = new Set<string>([
        ...(readJson('life-scenes.json').scenes as { id: string }[]).map((s) => s.id),
        ...areaMaps.areas.flatMap((a) => a.scenes.map((s) => s.id)),
    ]);
    return { giftTags: new Set(GIFT_TAGS), sceneIds };
}

function loadTable(): GeneralPrefsTable {
    return parseGeneralPrefs(readJson('general-prefs.json'), refs());
}

export function createLifeGeneralPrefsSuite(): TestSuite {
    const suite = new TestSuite('LifeGeneralPrefs (武將喜好表)');

    suite.test('TC-PREF-01 表內武將與 life-profile 武將一一對應', () => {
        const prefIds = Object.keys(readJson('general-prefs.json').generals).sort();
        const profileIds = Object.keys(readJson('life-profile.json').generals).sort();
        const missing = profileIds.filter((id) => !prefIds.includes(id));
        const extra = prefIds.filter((id) => !profileIds.includes(id));
        assert.isTrue(missing.length === 0, `缺喜好的武將：${missing.join(', ')}`);
        assert.isTrue(extra.length === 0, `多出的喜好武將：${extra.join(', ')}`);
    });

    suite.test('TC-PREF-02 全表通過格式驗證（喜好 2～3、討厭 1、場所 1～2、作息合法、標籤與場景存在）', () => {
        const table = loadTable();
        assert.isTrue(Object.keys(table).length > 0, '喜好表不可為空');
    });

    suite.test('TC-PREF-03 人設抽樣：張飛愛酒、諸葛亮愛琴棋書畫、關羽愛讀春秋', () => {
        const table = loadTable();
        assert.isTrue(getGeneralPrefs(table, 'zhang_fei')?.likes.includes('tag_wine') === true, '張飛應愛酒');
        assert.isTrue(getGeneralPrefs(table, 'zhuge_liang')?.likes.includes('tag_book') === true, '諸葛亮應愛書');
        assert.isTrue(getGeneralPrefs(table, 'zhuge_liang')?.likes.includes('tag_tea') === true, '諸葛亮應愛茶');
        assert.isTrue(getGeneralPrefs(table, 'guan_yu')?.likes.includes('tag_book') === true, '關羽應愛讀書（春秋）');
        assert.isTrue(getGeneralPrefs(table, 'zhang_fei')?.chronotype === 'night', '張飛應為夜貓');
    });

    suite.test('TC-PREF-04 getGeneralPrefs 查無資料回傳 null，不吃原型鏈鍵', () => {
        const table = loadTable();
        assert.isTrue(getGeneralPrefs(table, 'no_such_general') === null, '未知武將應為 null');
        assert.isTrue(getGeneralPrefs(table, 'constructor') === null, '原型鏈鍵不可命中');
        assert.isTrue(getGeneralPrefs(table, '__proto__') === null, '__proto__ 不可命中');
    });

    suite.test('TC-PREF-05 格式錯誤會丟錯（作息、數量、未知標籤、喜討重複）', () => {
        const r = refs();
        const base = { likes: ['tag_wine', 'tag_meat'], dislikes: ['tag_tea'], places: ['mkt_tavern'], chronotype: 'early' };
        const wrap = (g: unknown) => ({ generals: { x: g } });
        assert.doesNotThrow(() => parseGeneralPrefs(wrap(base), r), '合法資料不應丟錯');
        assert.throws(() => parseGeneralPrefs(wrap({ ...base, chronotype: 'late' }), r), '作息不合法應丟錯');
        assert.throws(() => parseGeneralPrefs(wrap({ ...base, likes: ['tag_wine'] }), r), '喜好少於 2 應丟錯');
        assert.throws(() => parseGeneralPrefs(wrap({ ...base, dislikes: [] }), r), '討厭為 0 應丟錯');
        assert.throws(() => parseGeneralPrefs(wrap({ ...base, dislikes: ['tag_nope'] }), r), '未知標籤應丟錯');
        assert.throws(() => parseGeneralPrefs(wrap({ ...base, dislikes: ['tag_wine'] }), r), '喜討重複應丟錯');
        assert.throws(() => parseGeneralPrefs(wrap({ ...base, places: ['no_scene'] }), r), '未知場景應丟錯');
    });

    return suite;
}
