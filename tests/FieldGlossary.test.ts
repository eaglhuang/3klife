/**
 * FieldGlossary.test.ts — 名冊欄位白話說明（FieldGlossary）headless 測試
 *
 * 鎖住：每個說明在四個語系表都有 title／body 鍵與關閉鍵；zh-TW 值與內建退回文字一致；
 * 說明內文為單行、不超過 60 字；欄頭節點名對應正確（無說明的欄位回傳 null）；查不到鍵時退回 zh-TW。
 */
import { assert, TestSuite } from './TestRunner';
import {
    FIELD_GLOSSARY_CLOSE_KEY,
    FIELD_GLOSSARY_FALLBACK_ZH_TW,
    FIELD_GLOSSARY_IDS,
    fieldGlossaryKeys,
    fieldGlossaryText,
    glossaryInfoCenterX,
    headerTextWidth,
    rosterColumnToGlossaryId,
} from '../assets/scripts/ui/core/FieldGlossary';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;

function localeTable(locale: string): Record<string, string> {
    const file = path.join(process.cwd(), 'assets/resources/i18n', `${locale}.json`);
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
}

export function createFieldGlossarySuite(): TestSuite {
    const suite = new TestSuite('FieldGlossary (名冊欄位白話說明)');

    suite.test('四個語系都有每個說明的 title／body 鍵與關閉鍵，且有值', () => {
        for (const locale of LOCALES) {
            const table = localeTable(locale);
            for (const id of FIELD_GLOSSARY_IDS) {
                const keys = fieldGlossaryKeys(id);
                assert.isTrue(typeof table[keys.title] === 'string' && table[keys.title].length > 0, `${locale} 缺少 ${keys.title}`);
                assert.isTrue(typeof table[keys.body] === 'string' && table[keys.body].length > 0, `${locale} 缺少 ${keys.body}`);
            }
            assert.isTrue(typeof table[FIELD_GLOSSARY_CLOSE_KEY] === 'string' && table[FIELD_GLOSSARY_CLOSE_KEY].length > 0, `${locale} 缺少關閉鍵`);
        }
    });

    suite.test('zh-TW 的標題與內文與內建退回文字一致', () => {
        const table = localeTable('zh-TW');
        for (const id of FIELD_GLOSSARY_IDS) {
            const keys = fieldGlossaryKeys(id);
            const fallback = FIELD_GLOSSARY_FALLBACK_ZH_TW[id];
            assert.equals(fallback.title, table[keys.title], `zh-TW ${keys.title}`);
            assert.equals(fallback.body, table[keys.body], `zh-TW ${keys.body}`);
        }
        assert.equals(FIELD_GLOSSARY_FALLBACK_ZH_TW.close.body, table[FIELD_GLOSSARY_CLOSE_KEY], 'zh-TW 關閉鍵');
    });

    suite.test('說明內文為單行、不超過 60 字（白話一句話）', () => {
        for (const locale of LOCALES) {
            const table = localeTable(locale);
            for (const id of FIELD_GLOSSARY_IDS) {
                const body = table[fieldGlossaryKeys(id).body];
                assert.isTrue(!body.includes('\n'), `${locale} ${id} 內文不可換行`);
                if (locale === 'zh-TW') {
                    assert.isTrue(body.length <= 60, `zh-TW ${id} 內文過長：${body.length} 字`);
                }
            }
        }
    });

    suite.test('名冊欄頭節點名對應說明 id；無說明的欄位回傳 null', () => {
        assert.equals('str', rosterColumnToGlossaryId('ColStr'));
        assert.equals('int', rosterColumnToGlossaryId('ColInt'));
        assert.equals('lea', rosterColumnToGlossaryId('ColLea'));
        assert.equals('pol', rosterColumnToGlossaryId('ColPol'));
        assert.equals('cha', rosterColumnToGlossaryId('ColCha'));
        assert.equals('luk', rosterColumnToGlossaryId('ColLuk'));
        assert.equals('troop', rosterColumnToGlossaryId('ColTroop'));
        assert.equals(null, rosterColumnToGlossaryId('ColName'));
        assert.equals('age', rosterColumnToGlossaryId('ColAge'));
        assert.equals('faction', rosterColumnToGlossaryId('ColFaction'));
    });

    suite.test('查不到鍵時退回 zh-TW 文字；查到時用查到的文字', () => {
        const missing = fieldGlossaryText('str', key => key);
        assert.equals('武力', missing.title);
        assert.equals(FIELD_GLOSSARY_FALLBACK_ZH_TW.str.body, missing.body);
        assert.equals('知道了', missing.closeLabel);

        const translated = fieldGlossaryText('luk', key => (key.endsWith('.title') ? 'Luck' : key.endsWith('.body') ? 'Crit chance.' : 'Got it'));
        assert.equals('Luck', translated.title);
        assert.equals('Crit chance.', translated.body);
        assert.equals('Got it', translated.closeLabel);
    });

    suite.test('ⓘ 鈕排在欄頭文字之後：左對齊寬欄（最強兵種）緊貼文字、不落到欄右緣；窄欄置中也不壓字', () => {
        const fs = 26;
        const gap = 8;
        const icon = 30;
        // 最強兵種 4 字，左對齊，欄寬 420：鈕應在文字右側（4*26+8+15=127）
        const troopW = headerTextWidth('最強兵種', fs);
        assert.equals(4 * fs, troopW);
        assert.equals(4 * fs + gap + icon / 2, glossaryInfoCenterX('left', 420, troopW, gap, icon));
        // 窄欄 武力（2 字）置中、欄寬 90：文字中心在 45，文字半寬 26，鈕中心應在 45+26+8+15=94，夾回欄寬內 75
        const strW = headerTextWidth('武力', fs);
        const x = glossaryInfoCenterX('center', 90, strW, gap, icon);
        assert.isTrue(x <= 90 - icon / 2 + 1e-9 && x >= icon / 2 - 1e-9, '鈕要留在欄內');
        // 右對齊：鈕在文字左側
        assert.equals(420 - 4 * fs - gap - icon / 2, glossaryInfoCenterX('right', 420, troopW, gap, icon));
        // 文字比欄還寬時仍夾在欄內
        assert.isTrue(glossaryInfoCenterX('left', 40, 200, gap, icon) <= 40 - icon / 2 + 1e-9);
        assert.equals(0, headerTextWidth('', fs));
    });

    return suite;
}
