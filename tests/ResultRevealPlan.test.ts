/**
 * ResultRevealPlan.test.ts — 戰鬥結算窗演出節奏與觸控下限（PROG-2-11092）
 *
 * 純函式測試：減少動態時不做縮放、回彈與逐列淡入；一般模式逐列延遲不超過總時長上限；
 * 觸控按鈕高度不低於 48px。
 */
import {
    RESULT_CARD_POP_FROM,
    RESULT_ROW_REVEAL_MAX_TOTAL_SEC,
    RESULT_ROW_REVEAL_STEP_SEC,
    RESULT_TOUCH_MIN_HEIGHT,
    planResultReveal,
    touchButtonHeight,
} from '../assets/scripts/shared/ResultRevealPlan';
import { TestSuite, assert } from './TestRunner';

export function createResultRevealPlanSuite(): TestSuite {
    const suite = new TestSuite('ResultRevealPlan (結算窗演出 PROG-2-11092)');

    suite.test('減少動態：卡片不縮放、標題不回彈、列瞬間顯示且延遲皆為 0', () => {
        const plan = planResultReveal(5, true, true);
        assert.equals(1, plan.cardPopFrom);
        assert.equals(0, plan.cardPopSec);
        assert.equals(false, plan.titlePulse);
        assert.equals(0, plan.rowFadeSec);
        assert.equals(5, plan.rowDelays.length);
        assert.equals(true, plan.rowDelays.every((d) => d === 0));
    });

    suite.test('一般模式：卡片由起始縮放彈入，勝利標題回彈', () => {
        const plan = planResultReveal(3, false, true);
        assert.equals(RESULT_CARD_POP_FROM, plan.cardPopFrom);
        assert.equals(true, plan.cardPopSec > 0);
        assert.equals(true, plan.titlePulse);
        assert.equals(false, planResultReveal(3, false, false).titlePulse);
    });

    suite.test('一般模式：列延遲從 0 開始逐列遞增、間隔為固定步長', () => {
        const plan = planResultReveal(4, false);
        assert.equals(4, plan.rowDelays.length);
        assert.equals(0, plan.rowDelays[0]);
        assert.equals(RESULT_ROW_REVEAL_STEP_SEC, plan.rowDelays[1]);
        assert.equals(true, plan.rowDelays[3] > plan.rowDelays[2]);
        assert.equals(true, plan.rowFadeSec > 0);
    });

    suite.test('列數很多時最後一列延遲不超過總時長上限', () => {
        const plan = planResultReveal(60, false);
        const last = plan.rowDelays[plan.rowDelays.length - 1];
        assert.equals(true, last <= RESULT_ROW_REVEAL_MAX_TOTAL_SEC + 1e-9);
        assert.equals(true, last > 0);
    });

    suite.test('列數為 0 或負數：不產生延遲陣列，不丟錯', () => {
        assert.equals(0, planResultReveal(0, false).rowDelays.length);
        assert.equals(0, planResultReveal(-3, false).rowDelays.length);
        assert.equals(0, planResultReveal(1, false).rowDelays[0]);
    });

    suite.test('觸控高度：低於 48px 補到 48，高於則維持原值', () => {
        assert.equals(RESULT_TOUCH_MIN_HEIGHT, touchButtonHeight(36));
        assert.equals(RESULT_TOUCH_MIN_HEIGHT, touchButtonHeight(0));
        assert.equals(52, touchButtonHeight(52));
        assert.equals(48, RESULT_TOUCH_MIN_HEIGHT);
    });

    return suite;
}
