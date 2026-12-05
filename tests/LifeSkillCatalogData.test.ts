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

    suite.test('50 項技能全部可由目錄讀出，且資料檔確為 50 項', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(DATA, 'life-skill-catalog.json'), 'utf8'));
        assert.equals(50, raw.skills.length, '資料檔技能數');
        const catalog = new LifeSkillCatalog();
        assert.equals(50, catalog.skills.length, '目錄技能數');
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

    return suite;
}
