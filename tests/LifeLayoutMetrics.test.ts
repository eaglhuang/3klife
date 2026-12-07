/**
 * LifeLayoutMetrics.test.ts — 生活圈版面數學（PROG-2-10988：出售列熱區、字級下限、欠薪徽章位置與寬度）
 *
 * 鎖住：點擊熱區不小於 44、雜貨鋪出售列在 812x375 與 1920x1080 上列距與熱區不重疊、
 * 關閉鈕熱區放得進腳列、字級下限 11、徽章寬度隨文字且有上限、府庫條展開時徽章跟著下移。
 */
import { assert, TestSuite } from './TestRunner';
import {
    badgeTopBelowPanel, estimateTextWidth, fitBadgeWidth, MIN_READABLE_FONT_PX, MIN_TOUCH_PX,
    sellPanelLayout, SELL_PANEL_RATIO, touchAreaRect, touchAreaSize,
} from '../assets/scripts/ui/life/LifeLayoutMetrics';
import { MARKET_SELL_MAX_ROWS } from '../assets/scripts/ui/life/LifeMarketSellPanelModel';

export function createLifeLayoutMetricsSuite(): TestSuite {
    const suite = new TestSuite('LifeLayoutMetrics (生活圈版面數學 PROG-2-10988)');

    suite.test('點擊熱區：小視覺拉到 44，大視覺維持原尺寸', () => {
        const small = touchAreaSize(82, 21);
        assert.equals(MIN_TOUCH_PX, small.h);
        assert.equals(82, small.w);
        const big = touchAreaSize(120, 60);
        assert.equals(120, big.w);
        assert.equals(60, big.h);
    });

    suite.test('點擊熱區矩形與視覺同中心', () => {
        const vis = { x: 100, y: 10, w: 80, h: 20 };
        const hit = touchAreaRect(vis);
        assert.equals(44, hit.h);
        // 中心點不動
        assert.equals(vis.x + vis.w / 2, hit.x + hit.w / 2);
        assert.equals(vis.y + vis.h / 2, hit.y + hit.h / 2);
    });

    for (const [W, H] of [[812, 375], [1920, 1080]] as const) {
        suite.test(`出售列在 ${W}x${H}：列距不小於熱區下限，相鄰熱區不重疊`, () => {
            const L = sellPanelLayout(W, H, MARKET_SELL_MAX_ROWS);
            assert.isTrue(L.rowPitch >= MIN_TOUCH_PX, `列距 ${L.rowPitch} 小於 ${MIN_TOUCH_PX}`);
            const btnH = L.rowH * SELL_PANEL_RATIO.btnFill;
            const hit = touchAreaRect({ x: 0, y: 0, w: 10, h: btnH });
            assert.isTrue(hit.h <= L.rowPitch, '相鄰列熱區重疊');
        });

        suite.test(`出售面板在 ${W}x${H}：六列都落在卡片內、列區不與腳列重疊`, () => {
            const L = sellPanelLayout(W, H, MARKET_SELL_MAX_ROWS);
            const lowestRowBottom = L.listTop - MARKET_SELL_MAX_ROWS * L.rowPitch;
            assert.isTrue(lowestRowBottom >= L.footH - 0.0001, '列區壓到腳列');
            assert.isTrue(L.cardX >= 0 && L.cardY >= 0, '卡片超出面板');
        });

        suite.test(`關閉鈕在 ${W}x${H}：熱區放得進腳列`, () => {
            const L = sellPanelLayout(W, H, MARKET_SELL_MAX_ROWS);
            const closeVisH = L.footH * SELL_PANEL_RATIO.closeFill;
            const hit = touchAreaRect({ x: 0, y: 0, w: 100, h: closeVisH });
            assert.isTrue(hit.h <= L.footH, '關閉鈕熱區放不進腳列');
        });
    }

    suite.test('字級下限：可讀字級不低於 11', () => {
        assert.equals(11, MIN_READABLE_FONT_PX);
    });

    suite.test('文字寬估算：CJK 一字一個字級，拉丁約 0.6 個字級', () => {
        assert.equals(32, estimateTextWidth('欠薪', 16));
        assert.equals(16 * 0.6 * 2, estimateTextWidth('ab', 16));
    });

    suite.test('徽章寬度：短字夾在最小寬，長字夾在上限，中間隨文字', () => {
        assert.equals(96, fitBadgeWidth('欠薪', 16, 14, 96, 300));
        assert.equals(300, fitBadgeWidth('欠薪 很多很多很多很多很多很多很多很多很多很多', 16, 14, 96, 300));
        const mid = fitBadgeWidth('欠薪 3 季', 16, 14, 40, 300);
        assert.equals(estimateTextWidth('欠薪 3 季', 16) + 28, mid);
    });

    suite.test('徽章寬度：英文長字串仍落在父寬 42% 以內（不爆版）', () => {
        const hostW = 812;
        const w = fitBadgeWidth('Owed 3 seasons', 16, 14, 96, hostW * 0.42);
        assert.isTrue(w <= hostW * 0.42);
    });

    suite.test('欠薪徽章位置：府庫條收起時維持原頂距，展開時下移到明細下方', () => {
        assert.equals(48, badgeTopBelowPanel(8, 34, 6));
        const expandedTop = badgeTopBelowPanel(8, 34 + 8 + 26 * 4, 6);
        assert.isTrue(expandedTop > 8 + 34 + 8 + 26 * 4);
    });

    return suite;
}
