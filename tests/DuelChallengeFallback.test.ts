/**
 * DuelChallengeFallback.test.ts — 單挑叫陣畫面的純函式（文字組字、版面）
 *
 * 鎖住：叫陣／我方挑戰兩種標題、避戰代價提示、勝算百分比四捨五入與夾值、NaN 視為 0、
 * 鈕高觸控下限、直拿貼底讓安全區、橫拿卡片在畫面內。
 * 只 import DuelCallMath（純檔），節點建立依賴 cc 執行期，不在單元測試內建立。
 */
import { assert, TestSuite } from './TestRunner';
import {
    duelCallLayout,
    duelCardLayout,
    formatDuelChallengeTitle,
    formatDuelHint,
    formatDuelWinRateText,
} from '../assets/scripts/battle/views/DuelCallMath';

export function createDuelChallengeFallbackSuite(): TestSuite {
    const suite = new TestSuite('DuelChallengeFallback (單挑叫陣畫面)');

    suite.test('敵將叫陣標題為「X叫陣！要應戰嗎？」', () => {
        assert.equals('呂布叫陣！要應戰嗎？', formatDuelChallengeTitle('呂布', '關羽', 'enemy'));
    });

    suite.test('我方挑戰標題為「要與X單挑？」', () => {
        assert.equals('要與呂布單挑？', formatDuelChallengeTitle('呂布', '關羽', 'player'));
    });

    suite.test('避戰提示：有代價寫士氣扣幾點，沒有代價寫照常交戰', () => {
        assert.equals('士氣會掉一點（士氣 -5）', formatDuelHint(5));
        assert.equals('不打，照常交戰', formatDuelHint(0));
    });

    suite.test('勝算百分比四捨五入', () => {
        assert.equals('我方勝算 65%', formatDuelWinRateText(0.65));
        assert.equals('我方勝算 50%', formatDuelWinRateText(0.5));
        assert.equals('我方勝算 33%', formatDuelWinRateText(1 / 3));
    });

    suite.test('勝算超出 0~1 時夾住，NaN 視為 0', () => {
        assert.equals('我方勝算 100%', formatDuelWinRateText(1.5));
        assert.equals('我方勝算 0%', formatDuelWinRateText(-0.2));
        assert.equals('我方勝算 0%', formatDuelWinRateText(Number.NaN));
    });

    suite.test('812x375 接受／拒絕鈕高 ≥48px，且不蓋住提示文字', () => {
        const scale = 375 / 1080;
        const layout = duelCardLayout(scale);
        assert.isTrue(layout.buttonHeight * scale >= 48);
        const buttonTop = layout.buttonY + layout.buttonHeight / 2;
        const hintBottom = -20 + layout.shift - 20;
        assert.isTrue(buttonTop < hintBottom);
        assert.isTrue(layout.cardHeight * scale <= 375);
    });

    suite.test('1920x1080 或量不到倍率時維持原版面', () => {
        for (const scale of [1, 0]) {
            const layout = duelCardLayout(scale);
            assert.equals(300, layout.cardHeight);
            assert.equals(64, layout.buttonHeight);
            assert.equals(-100, layout.buttonY);
            assert.equals(0, layout.shift);
        }
    });

    suite.test('直拿（750x1624）卡片貼底、底邊離底 24 設計單位，並讓出安全區', () => {
        const layout = duelCallLayout(750, 1624, 40);
        assert.isTrue(layout.portrait);
        assert.equals(1, layout.s);
        assert.equals(690, layout.cardW);
        assert.equals(660, layout.cardH);
        assert.equals(0, layout.cardX);
        const bottom = layout.cardY - layout.cardH / 2;
        assert.isTrue(bottom >= -1624 / 2 + 40);
        assert.isTrue(bottom <= -1624 / 2 + 40 + 24);
    });

    suite.test('橫拿（1920x1080）卡片在畫面內，底部不低於安全區', () => {
        const layout = duelCallLayout(1920, 1080, 30);
        assert.isFalse(layout.portrait);
        const halfW = 1920 / 2;
        const halfH = 1080 / 2;
        assert.isTrue(Math.abs(layout.cardX) + layout.cardW / 2 <= halfW);
        assert.isTrue(layout.cardY + layout.cardH / 2 <= halfH);
        assert.isTrue(layout.cardY - layout.cardH / 2 >= -halfH + 30);
    });

    return suite;
}
