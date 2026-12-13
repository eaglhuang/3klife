/**
 * LifeSkillCatalogData.test.ts — 包 17 P17-01：生活技能 50 項資料載入與驗證（PROG-2-10594）
 * 驗收：50 項全部可讀；缺欄位或非法 category／tags／factorKey 報錯；provisional 欄位保留。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    DEFAULT_LIFE_CATALOG, LifeSkillCatalog, validateLifeSkillCatalog, buildDefaultCatalogContext, type LifeSkillCatalogFile,
} from '../assets/scripts/core/life/LifeSkillCatalog';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');

function cloneCatalog(): LifeSkillCatalogFile {
    return JSON.parse(JSON.stringify(DEFAULT_LIFE_CATALOG)) as LifeSkillCatalogFile;
}

function validateCopy(c: LifeSkillCatalogFile): void {
    validateLifeSkillCatalog(c, buildDefaultCatalogContext());
}

function firstNonLegacy(c: LifeSkillCatalogFile) {
    const s = c.skills.find(x => !x.legacy);
    assert.isTrue(!!s, '測試前提：需有非 legacy 技能');
    return s!;
}

export function createLifeSkillCatalogDataSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillCatalogData (PROG-2-10594 / P17-01)');

    suite.test('52 項技能全部可由目錄讀出，且資料檔確為 52 項', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(DATA, 'life-skill-catalog.json'), 'utf8'));
        assert.equals(52, raw.skills.length, '資料檔技能數');
        const catalog = new LifeSkillCatalog();
        assert.equals(52, catalog.skills.length, '目錄技能數');
        for (const s of raw.skills) {
            assert.isTrue(catalog.has(s.id), `目錄讀不到 ${s.id}`);
        }
    });

    suite.test('預設目錄通過驗證（缺欄位、非法 tag、factorKey 皆無）', () => {
        assert.isTrue(!!validateLifeSkillCatalog(cloneCatalog(), buildDefaultCatalogContext()), '預設資料應通過');
    });

    suite.test('缺欄位報錯：shortName 缺漏', () => {
        const c = cloneCatalog();
        delete (c.skills[0] as Partial<typeof c.skills[0]>).shortName;
        assert.throws(() => validateCopy(c), '缺 shortName 應報錯');
    });

    suite.test('非法 category 報錯', () => {
        const c = cloneCatalog();
        c.skills[0].category = 'no_such_category';
        assert.throws(() => validateCopy(c), '非法 category 應報錯');
    });

    suite.test('非法 tag（不在標籤表）報錯', () => {
        const c = cloneCatalog();
        c.skills[0].tags = [c.skills[0].tags[0], 'no_such_tag'];
        assert.throws(() => validateCopy(c), '非法 tag 應報錯');
    });

    suite.test('tags 數量超出 tagCountMin～tagCountMax 報錯', () => {
        const c = cloneCatalog();
        c.skills[0].tags = [c.skills[0].tags[0]];
        assert.throws(() => validateCopy(c), 'tag 數量不足應報錯');
    });

    suite.test('非法 factorKey 格式（非 life_ 前綴或含大寫）報錯', () => {
        const c1 = cloneCatalog();
        firstNonLegacy(c1).factorKey = 'weaving_factor';
        assert.throws(() => validateCopy(c1), '缺 life_ 前綴應報錯');
        const c2 = cloneCatalog();
        firstNonLegacy(c2).factorKey = 'life_Bad-Key';
        assert.throws(() => validateCopy(c2), '含大寫與連字號應報錯');
    });

    suite.test('factorKey 重複報錯', () => {
        const c = cloneCatalog();
        const nonLegacy = c.skills.filter(x => !x.legacy);
        assert.isTrue(nonLegacy.length >= 2, '測試前提：至少兩項非 legacy');
        nonLegacy[1].factorKey = nonLegacy[0].factorKey;
        assert.throws(() => validateCopy(c), 'factorKey 重複應報錯');
    });

    suite.test('非 legacy factorKey 與既有 legacy 白因子衝突報錯（life_forged）', () => {
        const c = cloneCatalog();
        firstNonLegacy(c).factorKey = 'life_forged';
        assert.throws(() => validateCopy(c), '與 life_forged 衝突應報錯');
    });

    suite.test('provisional 非布林報錯；布林值原樣保留', () => {
        const c1 = cloneCatalog();
        (c1.skills[0] as unknown as { provisional: unknown }).provisional = 'yes';
        assert.throws(() => validateCopy(c1), 'provisional 非布林應報錯');

        const raw = JSON.parse(fs.readFileSync(path.join(DATA, 'life-skill-catalog.json'), 'utf8'));
        const rawProvisional = raw.skills.filter((s: { provisional?: boolean }) => s.provisional === true).length;
        const c2 = cloneCatalog();
        validateCopy(c2);
        const kept = c2.skills.filter(s => s.provisional === true).length;
        assert.equals(rawProvisional, kept, 'provisional=true 數量應與資料檔一致');
        assert.isTrue(rawProvisional > 0, '資料檔應含 provisional 項');
    });

    suite.test('玉雕、造紙：商品 skillId 與技能雙向可解析，名稱與白因子 i18n 四語系齊全', () => {
        const catalog = new LifeSkillCatalog();
        const goods = JSON.parse(fs.readFileSync(path.join(DATA, 'market-goods-provisional.json'), 'utf8')).goods as { id: string; skillId?: string }[];
        const pairs: [string, string][] = [['good_jade_carving', 'jade_carving'], ['good_paper_making', 'paper_making']];
        const keys = ['life.skill.jade_carving', 'life.skillfactor.life_jade_carving', 'life.quirk.jade_sand',
            'life.skill.paper_making', 'life.skillfactor.life_paper_making', 'life.quirk.paper_pulp'];
        for (const [goodId, skillId] of pairs) {
            const g = goods.find(x => x.id === goodId);
            assert.isTrue(!!g, `商品 ${goodId} 應存在`);
            assert.equals(skillId, g!.skillId, `${goodId} 的 skillId 應指向 ${skillId}`);
            assert.isTrue(catalog.has(skillId), `技能 ${skillId} 應可由目錄讀出`);
        }
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = JSON.parse(fs.readFileSync(path.join(DATA, '..', 'i18n', `${locale}.json`), 'utf8')) as Record<string, string>;
            for (const k of keys) assert.isTrue(typeof dict[k] === 'string' && dict[k].length > 0, `${locale} 缺 ${k}`);
        }
    });

    return suite;
}
