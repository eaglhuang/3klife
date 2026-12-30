/**
 * AcademyJaLocalize1211.test.ts — 學府日文欄位不再是中文（i18n 盤點 ③ 類，PROG-2-11689）
 *
 * 鎖住：盤點出的日文中文欄位已改成日文寫法；日漢同形、專有名詞的 78 條保留原樣（人工判斷）。
 */
import { assert, TestSuite } from './TestRunner';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const I18N_DIR = path.join(ROOT, 'assets/resources/i18n');

const readJson = (file: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;

/** 合併 ja 主檔與指定分檔（主檔優先） */
const jaMerged = (): Record<string, string> => {
    const merged: Record<string, string> = {};
    for (const f of ['parts/GRADSCR.ja.json', 'parts/ACADSUPPORT.ja.json']) {
        Object.assign(merged, readJson(path.join(I18N_DIR, f)));
    }
    return { ...merged, ...readJson(path.join(I18N_DIR, 'ja.json')) };
};

const EXPECTED_JA: Readonly<Record<string, string>> = {
    'battle.support.card.stats': '武 {0}　統 {1}　知 {2}　政 {3}',
    'life.skillfactor.life_woodcutting': '木こり',
    'life.skillfactor.life_beekeeping': '養蜂',
    'life.skillfactor.life_stargazing': '星見',
    'life.skillfactor.life_calligraphy': '書道',
    'life.skillfactor.life_painting': '絵画',
    'life.skillfactor.life_seal': '篆刻',
    'life.skillfactor.life_flute': '笛',
    'life.skillfactor.life_singing': '歌唱',
    'life.skillfactor.life_dagger': '刀術',
    'life.skillfactor.life_ferrying': '水練',
    'life.skillfactor.life_serenity': '明鏡止水',
    'life.skillfactor.life_feast': '大酒',
    'life.skillfactor.life_tea_roast': '茶の香',
    'life.skillfactor.life_jade_carving': '玉細工',
    'life.skillfactor.life_paper_making': '紙すき',
    'life.skillfactor.life_bonesetting': '接骨',
    'ui.academy.gradscr.lineage.kaimeng_btn': '手ほどき',
    'ui.academy.supportform.slotBorrowEmpty': '借用なし',
};

export function createAcademyJaLocalize1211Suite(): TestSuite {
    const suite = new TestSuite('AcademyJaLocalize1211 (學府日文欄位改寫 PROG-2-11689)');

    suite.test('盤點的日文中文欄位已改成日文寫法', () => {
        const ja = jaMerged();
        for (const [key, value] of Object.entries(EXPECTED_JA)) {
            assert.equals(value, ja[key], `日文欄位 ${key}`);
        }
    });

    suite.test('日文欄位不含簡體專用字（智、韻、勢、紙工等舊譯）', () => {
        const ja = jaMerged();
        for (const key of Object.keys(EXPECTED_JA)) {
            assert.isTrue(!/[智韻勢]/.test(ja[key] ?? ''), `不得含中文專用字：${key}`);
        }
    });

    return suite;
}
