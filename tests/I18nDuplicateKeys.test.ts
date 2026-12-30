/**
 * I18nDuplicateKeys.test.ts — 四語系字串 JSON 不得有重複鍵（PROG-2-10986）
 */
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { findDuplicateKeys } = require('../tools_node/check-i18n-duplicate-keys') as {
    findDuplicateKeys: (text: string) => Array<{ key: string; lines: number[] }>;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const I18N_DIR = path.join(__dirname, '..', 'assets/resources/i18n');

export function createI18nDuplicateKeysSuite(): TestSuite {
    const suite = new TestSuite('I18nDuplicateKeys (字串鍵不重複 PROG-2-10986)');

    suite.test('偵測器能抓出重複鍵', () => {
        const dups = findDuplicateKeys('{\n  "a.b": "x",\n  "c": "y",\n  "a.b": "x"\n}\n');
        assert.lengthEquals(1, dups, `dups=${JSON.stringify(dups)}`);
        assert.isTrue(dups[0].key === 'a.b' && dups[0].lines.join(',') === '2,4', JSON.stringify(dups));
    });

    suite.test('四語系 i18n JSON 無重複鍵', () => {
        for (const file of fs.readdirSync(I18N_DIR).filter((f) => f.endsWith('.json'))) {
            const dups = findDuplicateKeys(fs.readFileSync(path.join(I18N_DIR, file), 'utf8'));
            assert.lengthEquals(0, dups, `${file} 重複鍵：${dups.map((d) => d.key).join(', ')}`);
        }
    });

    suite.test('分檔 i18n/parts 無重複鍵、無 BOM', () => {
        const partsDir = path.join(I18N_DIR, 'parts');
        if (!fs.existsSync(partsDir)) return;
        for (const file of fs.readdirSync(partsDir).filter((f) => f.endsWith('.json'))) {
            const text = fs.readFileSync(path.join(partsDir, file), 'utf8');
            assert.isTrue(text.charCodeAt(0) !== 0xfeff, `${file} 不得有 BOM`);
            const dups = findDuplicateKeys(text);
            assert.lengthEquals(0, dups, `parts/${file} 重複鍵：${dups.map((d) => d.key).join(', ')}`);
        }
    });

    return suite;
}
