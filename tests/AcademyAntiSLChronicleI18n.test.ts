/**
 * AcademyAntiSLChronicleI18n.test.ts — 惡意中斷保底結算編年走 i18n 鍵（PROG-2-11760）
 *
 * 1. AcademyAntiSLManager.ts 不寫中文字面量給玩家看的紀錄文字（title／description）。
 * 2. 保底結算寫入 kind ABUSE_PENALTY 與 i18n 鍵。
 * 3. abuse_penalty 內文鍵與 ABUSE_PENALTY 標題鍵四語系齊全，en 不含中文。
 */
import { assert, TestSuite } from './TestRunner';
import {
    AcademyId,
    academyChronicleDescKey,
    academyChronicleTitleKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { applyAcademyAbusePenalty } from '../assets/scripts/core/systems/nurture/AcademyAntiSLManager';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const CJK = /[㐀-鿿豈-﫿]/;

function loadLocale(name: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'i18n', `${name}.json`), 'utf8')) as Record<string, string>;
}

export function createAcademyAntiSLChronicleI18nSuite(): TestSuite {
    const suite = new TestSuite('AcademyAntiSLChronicleI18n');

    suite.test('AntiSL 管理器不含中文字面量的 description／title', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'core', 'systems', 'nurture', 'AcademyAntiSLManager.ts'), 'utf8') as string;
        const bad = src.split('\n').filter((l) => /(description|title)[:,]/.test(l) && CJK.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l));
        assert.equals(0, bad.length, `仍有中文：${bad.map((l) => l.trim()).join(' | ')}`);
    });

    suite.test('保底結算寫入 ABUSE_PENALTY 與 i18n 鍵', () => {
        const before = createAcademySnapshot({
            worldSeed: 'world-alpha', clanUuid: 'clan-001', childId: 'child-zhao', academyId: AcademyId.YINGCHUAN,
            admissionTurn: 48, initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
        });
        const after = applyAcademyAbusePenalty(before, { actionType: 'TRAIN', targetStat: 'int' });
        const entry = after.chronicles.find((c) => c.kind === 'ABUSE_PENALTY');
        assert.isTrue(entry !== undefined, '有保底紀錄');
        assert.equals(academyChronicleTitleKey('ABUSE_PENALTY'), entry!.title);
        assert.equals(academyChronicleDescKey('abuse_penalty'), entry!.description);
    });

    suite.test('abuse_penalty 內文鍵與標題鍵四語系齊全，en 不含中文', () => {
        const keys = [academyChronicleDescKey('abuse_penalty'), academyChronicleTitleKey('ABUSE_PENALTY')];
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
