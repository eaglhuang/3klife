/**
 * DomesticOutcomePlayback.test.ts — 內政成果演出純邏輯測試（headless，不開 Cocos）
 *
 * 驗證：插圖缺圖時用色塊佔位並列缺圖清單；數字由 0 跳到入帳量；
 * 點擊略過直接終幀；減少動態不跳字不發粒子。
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildOutcomePlan,
    domesticArtFor,
    missingDomesticArt,
    OUTCOME_TIMELINE,
    outcomeFrameAt,
} from '../assets/scripts/ui/core/DomesticOutcomePlayback';

const CUE = { taskId: 'farming' as const, label: '農耕', resourceLabel: '糧草', amount: 138 };

export function createDomesticOutcomePlaybackSuite(): TestSuite {
    const suite = new TestSuite('DomesticOutcomePlayback');

    suite.test('插圖：沒有現成插圖時用色塊佔位，缺圖清單列出五個項目', () => {
        const art = domesticArtFor('farming');
        assert.isTrue(art.placeholder);
        assert.equals(null, art.path);
        assert.equals(5, missingDomesticArt().length);
        assert.equals('ui/domestic/outcome_farming.png', missingDomesticArt().find((m) => m.taskId === 'farming')?.suggestedPath);
    });

    suite.test('數字跳動：從 0 滾到入帳量，終幀為整數 138', () => {
        const plan = buildOutcomePlan(CUE, false);
        assert.equals('糧草 +138', plan.finalText);
        const mid = outcomeFrameAt(plan, OUTCOME_TIMELINE.illustrationSec + OUTCOME_TIMELINE.countSec / 2);
        assert.isTrue(mid.shownAmount > 0 && mid.shownAmount < 138);
        const end = outcomeFrameAt(plan, plan.totalSec + 1);
        assert.equals(138, end.shownAmount);
        assert.isTrue(end.done);
        assert.equals(0, end.particles);
    });

    suite.test('演出可略過：略過後直接是終幀，不論播到哪裡', () => {
        const plan = buildOutcomePlan(CUE, false);
        const frame = outcomeFrameAt(plan, 0.1, true);
        assert.equals(138, frame.shownAmount);
        assert.isTrue(frame.done);
        assert.equals(1, frame.illustrationAlpha);
    });

    suite.test('減少動態：不跳字、不發粒子，直接終幀', () => {
        const plan = buildOutcomePlan(CUE, true);
        assert.equals(0, plan.totalSec);
        const frame = outcomeFrameAt(plan, 0.2);
        assert.equals(138, frame.shownAmount);
        assert.equals(0, frame.glow);
        assert.equals(0, frame.particles);
        assert.isTrue(frame.done);
    });

    suite.test('光暈與粒子：只在光暈段出現，且隨時間收斂', () => {
        const plan = buildOutcomePlan(CUE, false);
        const glowStart = OUTCOME_TIMELINE.illustrationSec + OUTCOME_TIMELINE.countSec;
        assert.equals(0, outcomeFrameAt(plan, glowStart - 0.01).particles);
        const early = outcomeFrameAt(plan, glowStart + 0.05);
        const late = outcomeFrameAt(plan, glowStart + OUTCOME_TIMELINE.glowSec - 0.05);
        assert.isTrue(early.particles > late.particles);
        assert.isTrue(early.glow >= 0 && early.glow <= 1);
    });

    return suite;
}
