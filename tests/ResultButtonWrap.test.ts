/**
 * ResultButtonWrap.test.ts — 結算鈕（戰報、再來一場、返回首頁）文字：一行放得下就一行；放不下平均兩行；
 * 最多兩行，兩行仍超寬才縮字級（下限 minFont）。三語最長的戰報鈕字與「返回首頁」一併測。
 */
import { assert, TestSuite } from './TestRunner';
import { captionWidth } from '../assets/scripts/ui/components/BattleButtonTheme';
import { fitResultButtonText } from '../assets/scripts/ui/components/VictoryResultPresenter';

const FONT = 30;
const MIN_FONT = 11;
/** 三語最長的戰報鈕字（與 zh-TW.json／ja.json／en.json 的 ui.result.victory.report.toggle 相同） */
const REPORT_TEXTS = ['▸ 戰報（首功、勝因）', '▸ 戦報（一番手柄・勝因）', '▸ Report (MVP, cause)'];
const HOME_TEXTS = ['返回首頁', 'ホームへ戻る', 'Back to Home'];
const ALL_TEXTS = [...REPORT_TEXTS, ...HOME_TEXTS];

export function createResultButtonWrapSuite(): TestSuite {
    const suite = new TestSuite('ResultButtonWrap (結算鈕換行)');

    suite.test('寬鈕：一行放得下，文字與字級原樣不動（三語）', () => {
        for (const text of ALL_TEXTS) {
            const fit = fitResultButtonText(text, 1000, FONT, MIN_FONT);
            assert.equals(1, fit.lines.length, text);
            assert.equals(text, fit.lines[0], text);
            assert.equals(FONT, fit.font, text);
            assert.isTrue(fit.fits, text);
        }
    });

    suite.test('窄鈕：最多兩行，每行都放得進鈕寬，不留一兩字的短行（三語最長字）', () => {
        for (const text of ALL_TEXTS) {
            const fit = fitResultButtonText(text, 200, FONT, MIN_FONT);
            assert.isTrue(fit.lines.length <= 2, `${text} 超過兩行：${JSON.stringify(fit.lines)}`);
            assert.isTrue(fit.fits, `${text} 縮到下限仍超寬`);
            for (const line of fit.lines) {
                assert.isTrue(captionWidth(line, fit.font) <= 200, `${text} 行超寬：${line}`);
                assert.isTrue(Array.from(line).length >= 3, `${text} 短行：${JSON.stringify(line)}`);
            }
            assert.equals(text.replace(/\s+/g, ''), fit.lines.join('').replace(/\s+/g, ''), `${text} 換行不應改字`);
        }
    });

    suite.test('戰報鈕：「▸」不單獨成行；右括號不自成一行或行首', () => {
        for (const text of REPORT_TEXTS) {
            const fit = fitResultButtonText(text, 200, FONT, MIN_FONT);
            for (const line of fit.lines) {
                assert.isTrue(line !== '▸' && !line.endsWith('▸'), `${text} 的「▸」單獨成行或掛行尾：${JSON.stringify(fit.lines)}`);
                assert.isTrue(!/^[）)、，,。.」』]/.test(line), `${text} 行首是收尾標點：${JSON.stringify(fit.lines)}`);
            }
        }
    });

    suite.test('兩行仍超寬才縮字級，縮到下限為止；下限也放不下就 fits=false', () => {
        const shrunk = fitResultButtonText(REPORT_TEXTS[0], 90, FONT, MIN_FONT);
        assert.isTrue(shrunk.lines.length <= 2, '縮字後仍須最多兩行');
        assert.isTrue(shrunk.font < FONT && shrunk.font >= MIN_FONT, `應縮字且不低於下限，實得 ${shrunk.font}`);
        const hopeless = fitResultButtonText(REPORT_TEXTS[2], 20, FONT, FONT);
        assert.isTrue(!hopeless.fits, '放不下時應回報 fits=false');
        assert.isTrue(hopeless.lines.length <= 2, '放不下時仍最多兩行');
    });

    return suite;
}
