/**
 * AcademyYouzhouChronicleI18n.test.ts — 幽州演武編年／訓練紀錄走 i18n 鍵（PROG-2-11759）
 *
 * 1. YouzhouAcademy.ts／YouzhouGimmick.ts 不寫中文字面量給玩家看的紀錄文字。
 * 2. 訓練紀錄 logs 回傳 yz_ 內文鍵或 malice:N 參數式。
 * 3. yz_ 內文鍵與兩種胡騎犯邊標題鍵四語系齊全，en 不含中文。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_CHRONICLE_DESC_NAMES,
    academyChronicleDescKey,
    academyChronicleTitleKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createYouzhouState, processYouzhouTurn } from '../assets/scripts/core/systems/nurture/YouzhouAcademy';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const CJK = /[㐀-鿿豈-﫿]/;

function loadLocale(name: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'i18n', `${name}.json`), 'utf8')) as Record<string, string>;
}

export function createAcademyYouzhouChronicleI18nSuite(): TestSuite {
    const suite = new TestSuite('AcademyYouzhouChronicleI18n');

    suite.test('幽州引擎不含中文字面量的 logs／description／title', () => {
        for (const f of ['YouzhouAcademy.ts', 'YouzhouGimmick.ts']) {
            const src = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'core', 'systems', 'nurture', f), 'utf8') as string;
            const bad = src.split('\n').filter((l) => /(logs\.push|description|title)[:,(]/.test(l) && CJK.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l));
            assert.equals(0, bad.length, `${f} 仍有中文：${bad.map((l) => l.trim()).join(' | ')}`);
        }
    });

    suite.test('訓練紀錄回傳煞氣參數式與休養內文鍵', () => {
        const rng = { chance: () => false, nextInt: () => 0 } as never;
        const normal = processYouzhouTurn(createYouzhouState(), 100, false, rng);
        assert.isTrue(normal.logs.length === 1 && /^malice:\d+$/.test(normal.logs[0]), `煞氣紀錄：${normal.logs.join(',')}`);
        const resting = processYouzhouTurn({ ...createYouzhouState(), restTurns: 1 }, 100, false, rng);
        assert.equals(academyChronicleDescKey('yz_rest'), resting.logs[0]);
    });

    suite.test('yz_ 內文鍵與標題鍵四語系齊全，en 不含中文', () => {
        const names = ACADEMY_CHRONICLE_DESC_NAMES.filter((n) => n.startsWith('yz_'));
        assert.equals(5, names.length);
        const keys = [...names.map((n) => academyChronicleDescKey(n)), academyChronicleTitleKey('YOUZHOU_CHARGE'), academyChronicleTitleKey('YOUZHOU_AMBUSH')];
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
