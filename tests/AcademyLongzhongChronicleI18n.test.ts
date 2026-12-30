/**
 * AcademyLongzhongChronicleI18n.test.ts — 隆中草廬八門說明／機巧工造編年走 i18n 鍵（PROG-2-11755）
 *
 * 1. LongzhongAcademy.ts／LongzhongGimmick.ts 不寫中文字面量給玩家看的紀錄文字。
 * 2. lz_ 內文鍵與 LONGZHONG_CRAFT 標題鍵四語系齊全，en 不含中文。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_CHRONICLE_DESC_NAMES,
    academyChronicleDescKey,
    academyChronicleTitleKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { EightGate, evaluateLongzhongGate } from '../assets/scripts/core/systems/nurture/LongzhongAcademy';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const CJK = /[㐀-鿿豈-﫿]/;

function loadLocale(name: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'i18n', `${name}.json`), 'utf8')) as Record<string, string>;
}

export function createAcademyLongzhongChronicleI18nSuite(): TestSuite {
    const suite = new TestSuite('AcademyLongzhongChronicleI18n');

    suite.test('隆中引擎不含中文字面量的 description／title', () => {
        for (const f of ['LongzhongAcademy.ts', 'LongzhongGimmick.ts']) {
            const src = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'core', 'systems', 'nurture', f), 'utf8') as string;
            const bad = src.split('\n').filter((l) => /(description|title)[:,]/.test(l) && CJK.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l));
            assert.equals(0, bad.length, `${f} 仍有中文：${bad.map((l) => l.trim()).join(' | ')}`);
        }
    });

    suite.test('八門說明回傳 i18n 鍵', () => {
        assert.equals(academyChronicleDescKey('lz_gate_open'), evaluateLongzhongGate(EightGate.OPEN).description);
        assert.equals(academyChronicleDescKey('lz_gate_life'), evaluateLongzhongGate(EightGate.LIFE).description);
        assert.equals(academyChronicleDescKey('lz_gate_shift'), evaluateLongzhongGate(EightGate.DEATH).description);
    });

    suite.test('lz_ 內文鍵與機巧工造標題鍵四語系齊全，en 不含中文', () => {
        const names = ACADEMY_CHRONICLE_DESC_NAMES.filter((n) => n.startsWith('lz_'));
        assert.equals(10, names.length);
        const keys = [...names.map((n) => academyChronicleDescKey(n)), academyChronicleTitleKey('LONGZHONG_CRAFT')];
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
