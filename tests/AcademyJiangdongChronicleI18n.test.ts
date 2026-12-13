/**
 * AcademyJiangdongChronicleI18n.test.ts — 江東督府編年／連鎖說明走 i18n 鍵（PROG-2-11752）
 *
 * 1. JiangdongAcademy.ts／JiangdongGimmick.ts 不寫中文字面量給玩家看的紀錄文字。
 * 2. jd_ 內文鍵與 JIANGDONG_PARADE 標題鍵四語系齊全，en 不含中文。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_CHRONICLE_DESC_NAMES,
    academyChronicleDescKey,
    academyChronicleTitleKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { evaluateJiangdongSynergy, NavalFormation, WindDirection } from '../assets/scripts/core/systems/nurture/JiangdongAcademy';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const CJK = /[㐀-鿿豈-﫿]/;

function loadLocale(name: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'i18n', `${name}.json`), 'utf8')) as Record<string, string>;
}

export function createAcademyJiangdongChronicleI18nSuite(): TestSuite {
    const suite = new TestSuite('AcademyJiangdongChronicleI18n');

    suite.test('江東引擎不含中文字面量的 synergyName／description', () => {
        for (const f of ['JiangdongAcademy.ts', 'JiangdongGimmick.ts']) {
            const src = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'core', 'systems', 'nurture', f), 'utf8') as string;
            const bad = src.split('\n').filter((l) => /(synergyName|description|title)[:,]/.test(l) && CJK.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l));
            assert.equals(0, bad.length, `${f} 仍有中文：${bad.map((l) => l.trim()).join(' | ')}`);
        }
    });

    suite.test('連鎖說明回傳 i18n 鍵', () => {
        const r = evaluateJiangdongSynergy(NavalFormation.FIRE_RAIDER, WindDirection.SOUTHEAST);
        assert.equals(academyChronicleDescKey('jd_syn_fire_storm'), r.synergyName);
    });

    suite.test('jd_ 內文鍵與大閱兵標題鍵四語系齊全，en 不含中文', () => {
        const names = ACADEMY_CHRONICLE_DESC_NAMES.filter((n) => n.startsWith('jd_'));
        assert.equals(6, names.length);
        const keys = [...names.map((n) => academyChronicleDescKey(n)), academyChronicleTitleKey('JIANGDONG_PARADE')];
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
