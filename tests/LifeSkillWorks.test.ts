/**
 * LifeSkillWorks.test.ts — 生活技能升級作品（QLIFE-03 §13，doc_spec_1499）
 * 驗收：TC-LIFE-08～12（資料驅動：技能數量不寫死）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const BANNED = /AI|系統|血統|遺傳/;

export function createLifeSkillWorksSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillWorks (QLIFE-03 §13)');
    const works = readJson('life-skill-works.json');
    const cfg = readJson('life-skills-config.json');
    const profile = readJson('life-skills-profile.json');
    const catalog = readJson('life-skill-catalog.json');

    suite.test('TC-LIFE-08 資料驅動：config 每項技能都有 4 階作品，category 存在，id 全域唯一', () => {
        const ids = new Set<string>();
        for (const s of cfg.skills) {
            const e = works.skills[s.id];
            assert.isTrue(!!e, `缺作品表：${s.id}`);
            assert.isTrue(!!works.categories[e.category], `category 不存在：${s.id}`);
            assert.equals(4, e.works.length);
            e.works.forEach((w: { tier: number; id: string }, i: number) => {
                assert.equals(i + 1, w.tier);
                assert.isTrue(!ids.has(w.id), `作品 id 重複：${w.id}`);
                ids.add(w.id);
            });
        }
        for (const k of Object.keys(works.skills)) assert.isTrue(catalog.skills.some((s: { id: string }) => s.id === k), `多餘作品技能：${k}`);
    });

    suite.test('TC-LIFE-09 Lv2～Lv5 對應 tier1～4，品質名與送禮友誼隨階遞增', () => {
        assert.equals(JSON.stringify({ 2: 1, 3: 2, 4: 3, 5: 4 }), JSON.stringify(works.tierByLevel));
        assert.equals(4, works.qualityNames.length);
        for (let i = 1; i < 4; i++) assert.isTrue(works.giftFriendship[i] > works.giftFriendship[i - 1], '友誼須遞增');
        assert.equals(2, works.giftHobbyMul);
        assert.equals(2, works.giftLikeTagMul);
    });

    suite.test('TC-LIFE-10 名將專屬作品名：武將、技能存在，同階不重複，名稱非空', () => {
        const seen = new Set<string>();
        for (const sg of works.signature) {
            assert.isTrue(!!profile.generals[sg.general], `武將不在 profile：${sg.general}`);
            assert.isTrue(!!works.skills[sg.skill], `技能不存在：${sg.skill}`);
            assert.isTrue(sg.tier >= 1 && sg.tier <= 4 && sg.name.length > 0);
            const k = `${sg.general}/${sg.skill}/${sg.tier}`;
            assert.isTrue(!seen.has(k), `重複專屬：${k}`);
            seen.add(k);
        }
    });

    suite.test('TC-LIFE-11 進庫存／收藏契約：itemTemplate 為 unique 單件、collectionId 設定', () => {
        assert.equals('unique', works.itemTemplate.stack.mode);
        assert.equals(1, works.itemTemplate.stack.max);
        assert.equals('life_works', works.collectionId);
    });

    suite.test('TC-LIFE-12 作品文案不含「AI」「系統」「血統」「遺傳」', () => {
        assert.isFalse(BANNED.test(JSON.stringify(works)), '作品資料不得出現禁用詞');
    });

    suite.test('TC-LIFE-13 作品價格落在階區間、技能存在於 catalog、四語名稱齊全', () => {
        const band: Record<number, [number, number]> = { 1: [15, 60], 2: [60, 150], 3: [150, 350], 4: [350, 800] };
        const catIds = new Set(catalog.skills.map((s: { id: string }) => s.id));
        const parts = ['zh-TW', 'zh-CN', 'en', 'ja'].map(l =>
            JSON.parse(fs.readFileSync(path.join(DATA, '..', 'i18n', 'parts', `T12.${l}.json`), 'utf8')));
        for (const sk of Object.keys(works.skills)) {
            assert.isTrue(catIds.has(sk), `技能不在 catalog：${sk}`);
            for (const w of works.skills[sk].works) {
                const [lo, hi] = band[w.tier];
                assert.isTrue(typeof w.basePrice === 'number' && w.basePrice >= lo && w.basePrice <= hi, `價格超出階區間：${w.id}`);
                assert.equals(`life.work.${w.id}`, w.nameKey);
                for (const p of parts) assert.isTrue(typeof p[w.nameKey] === 'string' && p[w.nameKey].length > 0, `缺四語名稱：${w.nameKey}`);
            }
        }
    });

    suite.test('TC-LIFE-14 目錄每項技能都有 1～4 階作品、作品 id 存在，解鎖等級對應 tierByLevel，四語名稱與說明齊全', () => {
        const tierToLv: Record<number, number> = {};
        for (const [lv, tier] of Object.entries(works.tierByLevel)) tierToLv[tier as number] = Number(lv);
        const langs = ['zh-TW', 'zh-CN', 'en', 'ja'];
        const parts = langs.map(l => JSON.parse(fs.readFileSync(path.join(DATA, '..', 'i18n', 'parts', `T12.${l}.json`), 'utf8')));
        const main = langs.map(l => JSON.parse(fs.readFileSync(path.join(DATA, '..', 'i18n', `${l}.json`), 'utf8')));
        const ids = new Set<string>();
        for (const sk of catalog.skills) {
            const e = works.skills[sk.id];
            assert.isTrue(!!e, `目錄技能缺作品：${sk.id}`);
            assert.equals(4, e.works.length);
            e.works.forEach((w: { tier: number; id: string; nameKey: string; descKey?: string; unlockLv?: number }, i: number) => {
                assert.equals(i + 1, w.tier);
                assert.isTrue(!ids.has(w.id), `作品 id 重複：${w.id}`);
                ids.add(w.id);
                if (w.unlockLv !== undefined) assert.equals(tierToLv[w.tier], w.unlockLv, `解鎖等級與 tierByLevel 不符：${w.id}`);
                parts.forEach(p => assert.isTrue(typeof p[w.nameKey] === 'string' && p[w.nameKey].length > 0, `缺四語名稱：${w.nameKey}`));
                if (w.descKey !== undefined) {
                    parts.forEach(p => assert.isTrue(typeof p[w.descKey as string] === 'string' && p[w.descKey as string].length > 0, `缺四語說明：${w.descKey}`));
                }
            });
        }
        for (const sk of ['trading', 'archery', 'horse_care', 'divination', 'hunting']) {
            main.forEach(m => assert.isTrue(typeof m[`life.skill.${sk}`] === 'string', `缺技能名：${sk}`));
            main.forEach(m => assert.isTrue(typeof m[`life.skillfactor.life_${sk}`] === 'string', `缺技能因子名：${sk}`));
        }
    });

    suite.test('TC-LIFE-15 JSON 驗證：50 項技能各 4 階、作品 id 不重複、每件都有說明鍵、四語名稱與說明鍵齊全且不含禁用詞', () => {
        const langs = ['zh-TW', 'zh-CN', 'en', 'ja'];
        const parts = langs.map(l => JSON.parse(fs.readFileSync(path.join(DATA, '..', 'i18n', 'parts', `T12.${l}.json`), 'utf8')));
        const ids = new Set<string>();
        assert.equals(52, catalog.skills.length, '技能數應為 52');
        for (const sk of catalog.skills) {
            const e = works.skills[sk.id];
            assert.isTrue(!!e, `缺作品表：${sk.id}`);
            assert.equals(4, e.works.length, `作品須為 4 階：${sk.id}`);
            e.works.forEach((w: { tier: number; id: string; nameKey: string; descKey?: string; basePrice: number }, i: number) => {
                assert.equals(i + 1, w.tier);
                assert.isTrue(!ids.has(w.id), `作品 id 重複：${w.id}`);
                ids.add(w.id);
                assert.equals(`${w.nameKey}.desc`, w.descKey, `說明鍵缺漏：${w.id}`);
                parts.forEach(p => {
                    assert.isTrue(typeof p[w.nameKey] === 'string' && p[w.nameKey].length > 0, `缺四語名稱：${w.nameKey}`);
                    assert.isTrue(typeof p[w.descKey as string] === 'string' && p[w.descKey as string].length > 0, `缺四語說明：${w.descKey}`);
                });
                for (const p of parts) assert.isFalse(BANNED.test(p[w.descKey as string]), `說明含禁用詞：${w.descKey}`);
                if (i > 0) assert.isTrue(w.basePrice > e.works[i - 1].basePrice, `價格須遞增：${w.id}`);
            });
        }
        assert.equals(208, ids.size, '作品總數應為 208');
    });

    suite.test('TC-LIFE-16 送禮 tag：只能是 14 類之一（原 8 類＋新增 6 類），每件作品最多 2 個', () => {
        const allowed = new Set([
            'tag_weapon', 'tag_document', 'tag_meat', 'tag_wine', 'tag_tea', 'tag_book', 'tag_music', 'tag_horse',
            'tag_food', 'tag_cloth', 'tag_craft', 'tag_toy', 'tag_material', 'tag_boat',
        ]);
        for (const sk of Object.keys(works.skills)) {
            for (const w of works.skills[sk].works) {
                const tags: string[] = w.tags || [];
                assert.isTrue(tags.length <= 2, `作品 tag 超過 2 個：${w.id}`);
                for (const t of tags) assert.isTrue(allowed.has(t), `非法送禮 tag：${w.id} → ${t}`);
                assert.equals(new Set(tags).size, tags.length, `送禮 tag 重複：${w.id}`);
            }
        }
    });

    suite.test('TC-LIFE-16 送禮 tag 全覆蓋：每件作品至少一個送禮 tag', () => {
        const untagged: string[] = [];
        let total = 0;
        for (const sk of Object.keys(works.skills)) {
            for (const w of works.skills[sk].works) {
                total++;
                if ((w.tags || []).length === 0) untagged.push(w.id);
            }
        }
        assert.equals(0, untagged.length, `缺送禮 tag（共 ${untagged.length}／${total}）：${untagged.slice(0, 5).join('、')}`);
    });

    return suite;
}
