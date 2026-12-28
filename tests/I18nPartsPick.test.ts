import { TestSuite, assert } from './TestRunner';
import { mergeLocalePartStrings, pickPartPaths, PartFile } from '../assets/scripts/core/systems/I18nPartsMerge';

/** 啟動只載目標語系的分檔：併出來的結果必須和「四語全載」逐鍵相同 */
export function createI18nPartsPickSuite(): TestSuite {
    const suite = new TestSuite('I18nPartsPick');
    const fs = require('fs'), path = require('path');
    const dir = path.resolve(__dirname, '..', 'assets', 'resources', 'i18n');
    const names: string[] = fs.readdirSync(path.join(dir, 'parts')).filter((f: string) => f.endsWith('.json')).sort().map((f: string) => f.slice(0, -5));
    const read = (name: string): PartFile => ({ name, strings: JSON.parse(fs.readFileSync(path.join(dir, 'parts', `${name}.json`), 'utf8')) });
    const all = names.map(read);

    suite.test('四語併出來的字串表和全部載入逐鍵相同', () => {
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const main = JSON.parse(fs.readFileSync(path.join(dir, `${locale}.json`), 'utf8'));
            const picked = pickPartPaths(names.map((n) => `i18n/parts/${n}`), locale).map((p) => read(p.slice('i18n/parts/'.length)));
            assert.isTrue(picked.length > 0 && picked.length < all.length / 3, `${locale} 挑了 ${picked.length} 檔`);
            const a = mergeLocalePartStrings(locale, all, main).strings;
            const b = mergeLocalePartStrings(locale, picked, main).strings;
            assert.equals(JSON.stringify(b), JSON.stringify(a), locale);
        }
    });

    suite.test('缺目標語系的群補 zh-TW，群的先後不變', () => {
        const paths = ['p/B.zh-TW', 'p/A.en', 'p/A.zh-TW', 'p/B.ja', 'p/C.zh-TW', 'p/index'];
        assert.equals(pickPartPaths(paths, 'en').join(), 'p/B.zh-TW,p/A.en,p/C.zh-TW');
    });

    return suite;
}
