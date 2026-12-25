/**
 * OnboardingCardLogic.test.ts — 引導框字級、按鈕觸控高與排列（純函式，不跑 cc）。
 */
import { assert, TestSuite } from './TestRunner';
import { onboardingCardMetrics, onboardingCardRows } from '../assets/scripts/ui/core/OnboardingCardLogic';

export function createOnboardingCardLogicSuite(): TestSuite {
    const suite = new TestSuite('OnboardingCardLogic（新手引導框）');

    suite.test('直版手機：內文至少 16 css px，按鈕觸控高至少 44 且外觀較薄，框不超出畫面', () => {
        for (const cssWidth of [360, 375, 412]) {
            const scale = cssWidth / 1080;
            const m = onboardingCardMetrics(1080, 1920, scale);
            assert.isTrue(m.font * scale >= 16, `字級 ${m.font * scale}`);
            assert.isTrue(m.buttonTouchHeight * scale >= 44);
            assert.isTrue(m.buttonArtHeight < m.buttonTouchHeight);
            assert.isTrue(m.width <= 1080 && m.textWidth < m.width && m.buttonWidth <= m.textWidth);
        }
    });

    suite.test('框高跟著內容長，各列由上往下不重疊', () => {
        const heights = [70, 140, 560, 130];
        const r = onboardingCardRows(heights);
        assert.isTrue(r.height > 900);
        heights.forEach((h, i) => {
            assert.isTrue(r.centers[i] + h / 2 <= r.height / 2 && r.centers[i] - h / 2 >= -r.height / 2);
            if (i > 0) assert.isTrue(r.centers[i] + h / 2 < r.centers[i - 1] - heights[i - 1] / 2);
        });
    });

    return suite;
}
