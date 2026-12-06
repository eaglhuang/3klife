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
        for (const k of Object.keys(works.skills)) assert.isTrue(cfg.skills.some((s: { id: string }) => s.id === k), `多餘作品技能：${k}`);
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

    return suite;
}
