/**
 * AcademyLuoyangChronicleI18n.test.ts — 洛陽太學官聲晉升／士林清議編年走 i18n 鍵（PROG-2-11757）
 *
 * 1. LuoyangGimmick.ts 不寫中文字面量給玩家看的紀錄文字。
 * 2. ly_ 內文鍵與 LUOYANG_PROMOTE／LUOYANG_IMPEACH 標題鍵四語系齊全，en 不含中文。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_CHRONICLE_DESC_NAMES,
    academyChronicleDescKey,
    academyChronicleTitleKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const CJK = /[㐀-鿿豈-﫿]/;

function loadLocale(name: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'i18n', `${name}.json`), 'utf8')) as Record<string, string>;
}

export function createAcademyLuoyangChronicleI18nSuite(): TestSuite {
    const suite = new TestSuite('AcademyLuoyangChronicleI18n');

    suite.test('洛陽引擎不含中文字面量的 description／title', () => {
        for (const f of ['LuoyangAcademy.ts', 'LuoyangGimmick.ts']) {
            const src = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'core', 'systems', 'nurture', f), 'utf8') as string;
            const bad = src.split('\n').filter((l) => /(description|title)[:,]/.test(l) && CJK.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l));
            assert.equals(0, bad.length, `${f} 仍有中文：${bad.map((l) => l.trim()).join(' | ')}`);
        }
    });

    suite.test('ly_ 內文鍵與晉升／彈劾標題鍵四語系齊全，en 不含中文', () => {
        const names = ACADEMY_CHRONICLE_DESC_NAMES.filter((n) => n.startsWith('ly_'));
        assert.equals(2, names.length);
        const keys = [...names.map((n) => academyChronicleDescKey(n)), academyChronicleTitleKey('LUOYANG_PROMOTE'), academyChronicleTitleKey('LUOYANG_IMPEACH')];
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = loadLocale(locale);
            for (const key of keys) {
                assert.isTrue(typeof table[key] === 'string' && table[key].length > 0, `${locale} 缺 ${key}`);
                if (locale === 'en') assert.isFalse(CJK.test(table[key]), `en ${key} 含中文`);
            }
        }
    });

    return suite;
}
