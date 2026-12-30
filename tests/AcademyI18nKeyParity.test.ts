/**
 * AcademyI18nKeyParity.test.ts — 學府相關 i18n 鍵四語系對齊（PROG-2-11771）
 *
 * 鎖住：
 *   1. zh-TW 有的學府相關鍵（academy／dojo／summer／kid／mentor 等前綴段），zh-CN、en、ja 都必須有。
 *   2. 同一鍵在四語系的 {變數} 佔位符集合一致（避免譯文漏掉或改名變數導致畫面出現原始 {x}）。
 *
 * 每個語系的字串表 = 該語系主檔 + 該語系分檔（parts/{群}.{locale}.json），主檔優先。
 */
import { assert, TestSuite } from './TestRunner';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const I18N_DIR = path.join(ROOT, 'assets/resources/i18n');
const PARTS_DIR = path.join(I18N_DIR, 'parts');

const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const BASE_LOCALE = 'zh-TW';

/** 學府相關鍵：任一點分段以這些前綴開頭即納入（例如 academy.guide.*、ui.academy.*、summer.*） */
const ACADEMY_KEY_RE = /(^|\.)(academy|dojo|summer|kid|mentor)/i;

type StringTable = Record<string, string>;

const readJson = (file: string): StringTable =>
    JSON.parse(fs.readFileSync(file, 'utf8')) as StringTable;

/** 某語系的分檔（檔名 {群}.{locale}.json），依檔名排序後併入 */
const partsFor = (locale: string): StringTable => {
    const merged: StringTable = {};
    const suffix = `.${locale}.json`;
    for (const file of fs.readdirSync(PARTS_DIR).sort()) {
        if (!file.endsWith(suffix)) continue;
        Object.assign(merged, readJson(path.join(PARTS_DIR, file)));
    }
    return merged;
};

/** 某語系最終字串表：分檔為底，主檔覆蓋 */
const tableFor = (locale: string): StringTable => ({
    ...partsFor(locale),
    ...readJson(path.join(I18N_DIR, `${locale}.json`)),
});

/** 取出字串中的佔位符集合，例如 "{0} 與 {name}" → ["{0}", "{name}"]（排序去重） */
const placeholdersOf = (text: string): string => {
    const found = text.match(/\{[^{}]*\}/g) ?? [];
    return [...new Set(found)].sort().join(',');
};

const tables: Record<string, StringTable> = {};
for (const locale of LOCALES) tables[locale] = tableFor(locale);

const academyKeys = (): string[] =>
    Object.keys(tables[BASE_LOCALE]).filter((key) => ACADEMY_KEY_RE.test(key)).sort();

export function createAcademyI18nKeyParitySuite(): TestSuite {
    const suite = new TestSuite('AcademyI18nKeyParity (學府 i18n 鍵四語系對齊 PROG-2-11771)');

    suite.test('zh-TW 學府相關鍵清單非空（避免空跑）', () => {
        assert.isTrue(academyKeys().length > 0, '應至少有一個學府相關鍵');
    });

    suite.test('zh-TW 有的學府相關鍵，zh-CN／en／ja 都有', () => {
        const keys = academyKeys();
        for (const locale of LOCALES) {
            if (locale === BASE_LOCALE) continue;
            const missing = keys.filter((key) => !(key in tables[locale]));
            assert.equals(
                0,
                missing.length,
                `${locale} 缺少鍵：${missing.slice(0, 20).join(', ')}`,
            );
        }
    });

    suite.test('學府相關鍵在四語系的 {變數} 佔位符一致', () => {
        const keys = academyKeys();
        for (const locale of LOCALES) {
            if (locale === BASE_LOCALE) continue;
            const mismatched = keys.filter((key) => {
                const value = tables[locale][key];
                if (value === undefined) return false; // 缺鍵由上一條測試回報
                return placeholdersOf(tables[BASE_LOCALE][key]) !== placeholdersOf(value);
            });
            const detail = mismatched
                .slice(0, 10)
                .map((key) => `${key}: zh-TW[${placeholdersOf(tables[BASE_LOCALE][key])}] vs ${locale}[${placeholdersOf(tables[locale][key])}]`)
                .join('; ');
            assert.equals(0, mismatched.length, `${locale} 佔位符不一致：${detail}`);
        }
    });

    return suite;
}
