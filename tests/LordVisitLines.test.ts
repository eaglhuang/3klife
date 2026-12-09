/**
 * LordVisitLines.test.ts — 諸侯來訪台詞（PROG-2-11373）
 *
 * 鎖住：14 國都對得到君主；14 情境 × 3 欄位 × 四語系鍵齊全、句數正確；四語系鍵集合一致；
 * 查詢函式接受國 id 或君主 id；未知情境回 null；zh／ja 不留「本相」「本初我」等自稱錯句。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { lordIdOf, lordVisitKey, lordVisitLine, pickLordLine, LORD_VISIT_FIELDS } from '../assets/scripts/core/systems/LordVisitLines';

const ROOT = path.join(__dirname, '..');
const PARTS = path.join(ROOT, 'assets', 'resources', 'i18n', 'parts');
const LOCALES = ['zh-TW', 'zh-CN', 'ja', 'en'];
const NATION_IDS = ['wei', 'shu', 'wu', 'yuan', 'liuzhang', 'mateng', 'lvbu', 'nanman', 'dongzhuo', 'sunjian', 'liubiao', 'gongsunzan', 'taoqian', 'kongrong'];
const SCENES = ['assassination', 'barbarian', 'beauty_show', 'diplomacy', 'disaster', 'domestic', 'gift', 'intel', 'marriage', 'scheme', 'summit', 'trade', 'unrest', 'war'];
const COUNT: Record<string, number> = { opening: 2, accept: 1, reject: 1 };

function loadParts(locale: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(PARTS, `LORD2.${locale}.json`), 'utf8')) as Record<string, string>;
}

export function createLordVisitLinesSuite(): TestSuite {
    const suite = new TestSuite('LordVisitLines (諸侯來訪台詞 PROG-2-11373)');
    const parts = Object.fromEntries(LOCALES.map((l) => [l, loadParts(l)]));

    suite.test('14 國都對得到君主個人 id，且君主 id 不重複', () => {
        const lords = NATION_IDS.map((n) => lordIdOf(n));
        assert.equals(NATION_IDS.length, new Set(lords).size, '14 國對應 14 位不同君主');
        lords.forEach((l, i) => assert.isTrue(l !== NATION_IDS[i], `${NATION_IDS[i]} 應有對照`));
    });

    suite.test('14 國 × 14 情境 × 欄位句數：四語系鍵齊全', () => {
        for (const locale of LOCALES) {
            for (const nation of NATION_IDS) {
                for (const scene of SCENES) {
                    for (const field of LORD_VISIT_FIELDS) {
                        for (let i = 0; i < COUNT[field]; i++) {
                            const key = lordVisitKey(lordIdOf(nation), scene, field, i);
                            assert.isTrue(typeof parts[locale][key] === 'string' && parts[locale][key].trim().length > 0, `${locale} 缺 ${key}`);
                        }
                    }
                }
            }
        }
    });

    suite.test('四語系鍵集合完全一致，且鍵數 = 18 位君主 × 14 情境 × 4 句', () => {
        const base = Object.keys(parts['zh-TW']).sort().join('|');
        for (const locale of LOCALES) assert.equals(base, Object.keys(parts[locale]).sort().join('|'), `${locale} 鍵集合應與 zh-TW 相同`);
        assert.equals(18 * 14 * 4, Object.keys(parts['zh-TW']).length, '鍵數');
    });

    suite.test('查詢：國 id 與君主 id 得到同一句；未知情境回 null', () => {
        const lookup = (k: string): string | undefined => parts['zh-TW'][k];
        const byNation = lordVisitLine('dongzhuo', 'gift', lookup, 'opening', 0);
        const byLord = lordVisitLine('dong_zhuo', 'gift', lookup, 'opening', 0);
        assert.isTrue(!!byNation, '國 id 查得到');
        assert.equals(byLord, byNation, '國 id 與君主 id 結果一致');
        assert.equals(null, lordVisitLine('dongzhuo', 'no_such_scene', lookup), '未知情境為 null');
        assert.equals(null, lordVisitLine('dongzhuo', 'gift', () => undefined), '查不到鍵為 null');
    });

    suite.test('自稱錯句已清：zh／ja 不再出現「本相」「本初我」，且沒有「蠻子」「蛮子」', () => {
        for (const locale of ['zh-TW', 'zh-CN', 'ja']) {
            for (const [key, text] of Object.entries(parts[locale])) {
                assert.isTrue(!/本相|本初我|蠻子|蛮子/.test(text), `${locale} ${key} 有殘留自稱或稱呼：${text}`);
            }
        }
    });

    return suite;
}

export function createPickLordLineSuite(): TestSuite {
    const suite = new TestSuite('pickLordLine (諸侯口頭禪 PROG-2-11404)');
    const parts = loadParts('zh-TW');
    const lookup = (k: string): string | undefined => parts[k];

    suite.test('同 seed 結果固定；國 id 與君主 id 結果相同', () => {
        const a = pickLordLine('dongzhuo', 'war', lookup, 3);
        assert.equals(a, pickLordLine('dongzhuo', 'war', lookup, 3), '同 seed 同結果');
        assert.equals(a, pickLordLine('dong_zhuo', 'war', lookup, 3), '國與君主 id 一致');
        assert.isTrue(!!a && a!.length > 0, '有句子');
    });

    suite.test('seed 不同會輪替到不同句（開場 2 句）', () => {
        const even = pickLordLine('cao_cao', 'summit', lookup, 0);
        const odd = pickLordLine('cao_cao', 'summit', lookup, 1);
        assert.isTrue(!!even && !!odd && even !== odd, '兩句不同');
    });

    suite.test('負數 seed 仍在範圍內；鍵缺時回 null', () => {
        assert.isTrue(!!pickLordLine('kongrong', 'gift', lookup, -7), '負 seed 有句');
        assert.equals(null, pickLordLine('kongrong', 'gift', () => undefined), '查不到為 null');
    });

    return suite;
}
