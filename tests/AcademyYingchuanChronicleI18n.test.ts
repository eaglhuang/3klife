/**
 * AcademyYingchuanChronicleI18n.test.ts — 潁水清談系編年內文走 i18n 鍵（PROG-2-11642，review7 中項 1）
 *
 * 1. YingchuanAcademy.ts 的 description 不寫中文字面量（改為 academyChronicleDescKey）。
 * 2. 潁水系全部 yc_ 內文鍵在四語系都有值，en 值不含中文。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_CHRONICLE_DESC_NAMES, academyChronicleDescKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const CJK = /[㐀-鿿豈-﫿]/;

function loadLocale(name: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'i18n', `${name}.json`), 'utf8')) as Record<string, string>;
}

export function createAcademyYingchuanChronicleI18nSuite(): TestSuite {
    const suite = new TestSuite('AcademyYingchuanChronicleI18n');

    suite.test('潁水系引擎 description 不含中文字面量', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'core', 'systems', 'nurture', 'YingchuanAcademy.ts'), 'utf8') as string;
        const bad = src.split('\n').filter((l) => /description[:,]/.test(l) && CJK.test(l) && !/^\s*\/\//.test(l));
        assert.equals(0, bad.length, `仍有中文 description：${bad.map((l) => l.trim()).join(' | ')}`);
    });

    suite.test('潁水系 yc_ 內文鍵四語系齊全，en 不含中文', () => {
        const ycNames = ACADEMY_CHRONICLE_DESC_NAMES.filter((n) => n.startsWith('yc_'));
        assert.isTrue(ycNames.length >= 19, '潁水系內文鍵數量不足');
        for (const name of ycNames) {
            const key = academyChronicleDescKey(name);
            for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
                const table = loadLocale(locale);
                assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${locale} 缺 ${key}`);
            }
            assert.isFalse(CJK.test(loadLocale('en')[key]), `en ${key} 含中文`);
        }
    });

    return suite;
}
