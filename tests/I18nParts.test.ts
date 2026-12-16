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

    // 執行期 loadDir 會載入全部分檔，不看 index.json；但工具（validate-i18n-coverage、i18n-parts-util）只認 index.json。
    // 分檔存在且被程式／資料引用、卻沒登記，工具會誤報缺鍵，所以必須登記（PROG-2-12324）。已廢棄（無人引用）的分檔不強制。
    suite.test('被程式或資料引用的分檔必須登記進 parts/index.json', () => {
        const registered = new Set<string>((readJson(path.join(PART_DIR, 'index.json')) as unknown as { parts: string[] }).parts);
        const mainZh = readJson(path.join(I18N_DIR, 'zh-TW.json')); // 鍵已在總檔的分檔（如 Y1）是多餘副本，不強制登記（登記反而撞鍵）
        const groups = fs.readdirSync(PART_DIR)
            .map((f: string) => /^(.+)\.zh-TW\.json$/.exec(f))
            .filter((m: RegExpExecArray | null): m is RegExpExecArray => !!m)
            .map((m: RegExpExecArray) => m[1])
            .filter((g: string) => !registered.has(g));
        if (groups.length === 0) return;
        const texts: string[] = [];
        const walk = (dir: string, accept: RegExp, skip: RegExp): void => {
            for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, e.name);
                if (e.isDirectory()) { if (!skip.test(full)) walk(full, accept, skip); }
                else if (accept.test(e.name) && fs.statSync(full).size < 3e6) texts.push(fs.readFileSync(full, 'utf8'));
            }
        };
        walk(path.join(ROOT, 'assets/scripts'), /\.ts$/, /[\\/]i18n$/);
        walk(path.join(ROOT, 'assets/resources'), /\.json$/, /[\\/](i18n|textures|spine|scenes)([\\/]|$)/);
        const all = texts.join('\n');
        const bad: string[] = [];
        for (const g of groups) {
            const keys = Object.keys(readJson(path.join(PART_DIR, `${g}.zh-TW.json`))).filter(k => !k.startsWith('_') && !(k in mainZh));
            const referenced = keys.some(k => all.includes(k) || (k.split('.').length > 3 && all.includes(k.split('.').slice(0, 3).join('.'))));
            if (referenced) bad.push(g);
        }
        assert.equals(0, bad.length, `分檔已被引用但未登記進 parts/index.json：${bad.join(', ')}`);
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
