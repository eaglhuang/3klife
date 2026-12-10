/**
 * I18nParts.test.ts — 語系分檔 resources/i18n/parts/{群}.{locale}.json 併入主檔（PROG-2-11270）
 *
 * 鎖住：分檔鍵可查到、四語系都會併入、缺語系回退 zh-TW、主檔優先且衝突記警告。
 */
import { assert, TestSuite } from './TestRunner';
import { mergeLocalePartStrings, parsePartName, PartFile } from '../assets/scripts/core/systems/I18nPartsMerge';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const I18N_DIR = path.join(ROOT, 'assets/resources/i18n');
const PART_DIR = path.join(I18N_DIR, 'parts');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];

const readJson = (file: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;

/** 模擬 resources.loadDir 的結果：每個分檔一個 PartFile */
const loadAllParts = (): PartFile[] =>
    fs.readdirSync(PART_DIR)
        .filter((f: string) => f.endsWith('.json'))
        .map((f: string) => ({ name: f.replace(/\.json$/, ''), strings: readJson(path.join(PART_DIR, f)) }));

export function createI18nPartsSuite(): TestSuite {
    const suite = new TestSuite('I18nParts (語系分檔併入主檔 PROG-2-11270)');

    suite.test('命名解析：群與語系正確拆出，不合規回傳 null', () => {
        assert.equals('T13', parsePartName('T13.en')!.group);
        assert.equals('zh-TW', parsePartName('T13.zh-TW')!.locale);
        assert.isTrue(parsePartName('T13.fr') === null, 'fr 不是支援語系');
        assert.isTrue(parsePartName('parts') === null, '無語系後綴');
    });

    suite.test('分檔的鍵可以查到（T13 的 ui.general.overview.origin，en 應為 en 分檔的值）', () => {
        const key = 'ui.general.overview.origin';
        const expected = readJson(path.join(PART_DIR, 'T13.en.json'))[key];
        assert.isTrue(typeof expected === 'string' && expected.length > 0, 'en 分檔應含該鍵');
        const merged = mergeLocalePartStrings('en', loadAllParts(), readJson(path.join(I18N_DIR, 'en.json')));
        assert.equals(expected, merged.strings[key]);
    });

    suite.test('四語系都會併入所有分檔的鍵', () => {
        const parts = loadAllParts();
        for (const lang of LANGS) {
            const merged = mergeLocalePartStrings(lang, parts, readJson(path.join(I18N_DIR, `${lang}.json`)));
            for (const part of parts.filter(p => p.name.endsWith(`.${lang}`))) {
                for (const key of Object.keys(part.strings)) {
                    assert.isTrue(key in merged.strings, `${lang} 缺分檔鍵 ${key}（${part.name}）`);
                }
            }
        }
    });

    suite.test('缺語系分檔時回退 zh-TW 同群分檔', () => {
        const parts: PartFile[] = [
            { name: 'X1.zh-TW', strings: { 'ui.x.a': '甲' } },
            { name: 'X1.en', strings: { 'ui.x.a': 'A' } },
        ];
        const merged = mergeLocalePartStrings('ja', parts, {});
        assert.equals('甲', merged.strings['ui.x.a']);
        assert.isTrue(merged.warnings.some(w => w.includes('回退 zh-TW')), '應記回退警告');
    });

    suite.test('主檔優先：同鍵以主檔為準並記警告', () => {
        const parts: PartFile[] = [{ name: 'X2.en', strings: { 'ui.dup': 'from part', 'ui.only.part': 'p' } }];
        const merged = mergeLocalePartStrings('en', parts, { 'ui.dup': 'from main' });
        assert.equals('from main', merged.strings['ui.dup']);
        assert.equals('p', merged.strings['ui.only.part']);
        assert.isTrue(merged.warnings.some(w => w.includes('以主檔為準') && w.includes('ui.dup')), '應記衝突警告');
    });

    return suite;
}
