/**
 * BattleLogLines — 戰報行合併重複與限制行長（戰報可讀性 12/12 盤點 #4/#5/#6）
 */
import { assert, TestSuite } from './TestRunner';
import { BATTLE_LOG_MAX_WIDTH, clampLogLine, logCharWidth, pushLogLine } from '../assets/scripts/battle/shared/BattleLogLines';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';

const eq = <T>(actual: T, expected: T, msg: string): void => assert.equals(expected, actual, msg);
const width = (s: string): number => Array.from(s).reduce((n, ch) => n + logCharWidth(ch), 0);

export function createBattleLogLinesSuite(): TestSuite {
    const suite = new TestSuite('BattleLogLines（戰報合併重複與行長上限）');

    suite.test('短句原樣保留', () => {
        eq(clampLogLine('第 3 回合開始'), '第 3 回合開始', '短句不動');
    });

    suite.test('四語系長句都截斷成不超過上限並以省略號結尾', () => {
        const samples = {
            'zh-TW': '長'.repeat(80), 'zh-CN': '长'.repeat(80), ja: '長'.repeat(80), en: 'word '.repeat(60),
        };
        for (const [lang, text] of Object.entries(samples)) {
            const out = clampLogLine(text);
            assert.isTrue(out.endsWith('…'), `${lang} 應以省略號結尾`);
            assert.isTrue(width(out) <= BATTLE_LOG_MAX_WIDTH, `${lang} 寬度 ${width(out)} 超過上限`);
        }
    });

    suite.test('剛好等於上限不截斷', () => {
        const text = 'a'.repeat(BATTLE_LOG_MAX_WIDTH);
        eq(clampLogLine(text), text, '等於上限不截');
    });

    suite.test('連續相同行合併為 ×N，不同行或中間隔行不合併', () => {
        const lines: string[] = [];
        eq(pushLogLine(lines, '敵軍行動'), false, '第一次是新增');
        eq(pushLogLine(lines, '敵軍行動'), true, '第二次合併');
        pushLogLine(lines, '敵軍行動');
        eq(lines.length, 1, '仍一行');
        eq(lines[0], '敵軍行動 ×3', '計數 3');
        pushLogLine(lines, '我軍行動');
        pushLogLine(lines, '敵軍行動');
        eq(lines.join('|'), '敵軍行動 ×3|我軍行動|敵軍行動', '隔行不合併');
    });

    suite.test('截斷後相同的長句也會合併', () => {
        const lines: string[] = [];
        const a = '同'.repeat(70) + 'A';
        const b = '同'.repeat(70) + 'B';
        pushLogLine(lines, a);
        pushLogLine(lines, b);
        eq(lines.length, 1, '截斷後相同合併');
    });

    suite.test('四語系回合行真實字串在上限內，或被截斷', () => {
        for (const [lang, loc] of Object.entries({ 'zh-TW': zhTW, 'zh-CN': zhCN, en, ja }) as Array<[string, Record<string, string>]>) {
            const text = (loc['battle.log.turn_start'] || '').replace('{0}', '12').replace('{1}', '3456');
            assert.isTrue(text.length > 0, `${lang} 缺 battle.log.turn_start`);
            assert.isTrue(width(clampLogLine(text)) <= BATTLE_LOG_MAX_WIDTH, `${lang} 回合行超寬`);
        }
    });

    return suite;
}
