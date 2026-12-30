// @spec-source → 衝刺 12/08 T12：i18n 分檔載入器（PROG-2-11149）
/**
 * I18nPartsLoader.test.ts
 *
 * 鎖住 i18n/parts 分檔合併規則（純函式 I18nPartsMerge）：
 *  1. 總檔優先、撞鍵警告；分檔之間先到者優先；缺檔／壞格式不崩潰。
 *  2. 四語系各一案：分檔補進來的鍵可被 t(key) 查到，缺字回退 zh-TW。
 *  3. 版內實際的 parts/index.json 與分檔：不與總檔撞鍵、四語系檔案成套、鍵集合一致。
 */
import { TestSuite, assert } from './TestRunner';
import { mergeI18nParts, parsePartsIndex } from '../assets/scripts/core/systems/I18nPartsMerge';
import { resolveLocalizedString } from '../assets/scripts/core/systems/LocaleFallback';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const util = require('../tools_node/i18n-parts-util') as {
    readPartNames: (dir: string) => string[];
    readLocaleParts: (dir: string, locale: string, baseKeys: string[]) => {
        parts: Array<{ name: string; strings: Record<string, string> | null }>;
        conflicts: Array<{ key: string; part: string }>;
    };
};

const I18N_DIR = path.join(__dirname, '..', 'assets/resources/i18n');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const readBase = (locale: string): Record<string, string> =>
    JSON.parse(fs.readFileSync(path.join(I18N_DIR, `${locale}.json`), 'utf8'));

export function createI18nPartsLoaderSuite(): TestSuite {
    const suite = new TestSuite('I18nPartsLoader (i18n 分檔載入 PROG-2-11149)');

    suite.test('parsePartsIndex：取出名稱、略過壞項目與重複', () => {
        assert.equals('T03,T04', parsePartsIndex({ parts: ['T03', 5, 'T04', 'T03', '../x', null] }).join(','));
        assert.lengthEquals(0, parsePartsIndex(null));
        assert.lengthEquals(0, parsePartsIndex({ parts: 'T03' }));
        assert.lengthEquals(0, parsePartsIndex(undefined));
    });

    suite.test('合併：分檔補上總檔沒有的鍵，不改動傳入的總表', () => {
        const base = { a: 'A' };
        const r = mergeI18nParts(base, [{ name: 'T03', strings: { b: 'B', c: 'C' } }]);
        assert.equals('A', r.strings.a);
        assert.equals('B', r.strings.b);
        assert.equals(2, r.added);
        assert.lengthEquals(0, r.warnings);
        assert.isTrue(!('b' in base), '總表不得被改動');
    });

    suite.test('合併：鍵衝突總檔優先並留下警告', () => {
        const r = mergeI18nParts({ a: '總檔' }, [{ name: 'T03', strings: { a: '分檔', b: 'B' } }]);
        assert.equals('總檔', r.strings.a);
        assert.equals('B', r.strings.b);
        assert.lengthEquals(1, r.warnings);
        assert.isTrue(r.warnings[0].includes('T03') && r.warnings[0].includes('"a"'), r.warnings[0]);
    });

    suite.test('合併：分檔之間撞鍵，排在前面的優先', () => {
        const r = mergeI18nParts({}, [
            { name: 'T03', strings: { k: '先' } },
            { name: 'T04', strings: { k: '後' } },
        ]);
        assert.equals('先', r.strings.k);
        assert.lengthEquals(1, r.warnings);
    });

    suite.test('合併：缺檔（null）、非字串值不崩潰', () => {
        const r = mergeI18nParts({ a: 'A' }, [
            { name: 'T03', strings: null },
            { name: 'T04', strings: undefined },
            { name: 'T05', strings: { x: 1 as unknown as string, y: 'Y' } },
        ]);
        assert.equals('A', r.strings.a);
        assert.equals('Y', r.strings.y);
        assert.isTrue(!('x' in r.strings));
        assert.equals(1, r.added);
    });

    for (const locale of LOCALES) {
        suite.test(`${locale}：分檔補進來的鍵查得到，缺字回退 zh-TW`, () => {
            const zhTw = mergeI18nParts({ base: '總檔' }, [{ name: 'T99', strings: { 'part.only': '分檔中文', 'part.zh': '只有中文' } }]).strings;
            const own = locale === 'zh-TW'
                ? zhTw
                : mergeI18nParts({ base: `總檔-${locale}` }, [{ name: 'T99', strings: { 'part.only': `分檔-${locale}` } }]).strings;
            const tables: Record<string, Record<string, string>> = { 'zh-TW': zhTw, [locale]: own };
            const lookup = (l: string) => tables[l];
            assert.equals(locale === 'zh-TW' ? '分檔中文' : `分檔-${locale}`, resolveLocalizedString('part.only', locale, lookup));
            // 該語系分檔沒有 part.zh：回退 zh-TW（zh-TW 本身就是它自己）
            assert.equals('只有中文', resolveLocalizedString('part.zh', locale, lookup));
            assert.equals('no.such.key', resolveLocalizedString('no.such.key', locale, lookup));
        });
    }

    suite.test('版內分檔：index.json 可讀；有檔的名稱四語系成套；不與總檔撞鍵', () => {
        const names = util.readPartNames(I18N_DIR);
        assert.isTrue(Array.isArray(names), 'index.json 應可讀');
        for (const name of names) {
            const existing = LOCALES.filter((l) => fs.existsSync(path.join(I18N_DIR, 'parts', `${name}.${l}.json`)));
            assert.isTrue(existing.length === 0 || existing.length === LOCALES.length, `${name} 分檔四語系要成套，目前只有：${existing.join(',')}`);
        }
        for (const locale of LOCALES) {
            const base = readBase(locale);
            const { conflicts } = util.readLocaleParts(I18N_DIR, locale, Object.keys(base));
            assert.lengthEquals(0, conflicts, `${locale} 分檔撞鍵：${conflicts.map((c) => `${c.part}:${c.key}`).join(', ')}`);
        }
    });

    suite.test('版內分檔：各分檔的鍵集合四語系一致', () => {
        for (const name of util.readPartNames(I18N_DIR)) {
            const file = (l: string) => path.join(I18N_DIR, 'parts', `${name}.${l}.json`);
            if (!fs.existsSync(file('zh-TW'))) continue;
            const twKeys = Object.keys(JSON.parse(fs.readFileSync(file('zh-TW'), 'utf8'))).sort().join('|');
            for (const l of LOCALES) {
                const keys = Object.keys(JSON.parse(fs.readFileSync(file(l), 'utf8'))).sort().join('|');
                assert.equals(twKeys, keys, `${name}.${l} 鍵集合與 zh-TW 不同`);
            }
        }
    });

    return suite;
}
