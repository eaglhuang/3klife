/**
 * DomesticOutcomeRun.test.ts — 內政成果演出的時鐘與文字（headless，不開 Cocos）
 *
 * 驗證：每幀推進數字會往上跳、點擊略過直接終幀、減少動態直接終幀且不發粒子、
 * 負的 dt 不倒退、飄字格式、五個內政項目都有圖示字。
 */
import { assert, TestSuite } from './TestRunner';
import { OUTCOME_TIMELINE } from '../assets/scripts/ui/core/DomesticOutcomePlayback';
import {
    advanceOutcomeRun,
    outcomeDisplayText,
    outcomeGlyphFor,
    skipOutcomeRun,
    startOutcomeRun,
} from '../assets/scripts/ui/core/DomesticOutcomeRun';

const CUE = { taskId: 'farming' as const, label: '農耕', resourceLabel: '糧草', amount: 138 };

export function createDomesticOutcomeRunSuite(): TestSuite {
    const suite = new TestSuite('DomesticOutcomeRun');

    suite.test('數字跳動：推進中數字介於 0 與入帳量之間，播完為整數終幀', () => {
        const run = startOutcomeRun(CUE, false);
        const mid = advanceOutcomeRun(run, OUTCOME_TIMELINE.illustrationSec + OUTCOME_TIMELINE.countSec / 2);
        assert.isTrue(mid.shownAmount > 0 && mid.shownAmount < 138);
        assert.equals(`糧草 +${mid.shownAmount}`, outcomeDisplayText(run, mid));
        const end = advanceOutcomeRun(run, run.plan.totalSec + 1);
        assert.isTrue(end.done);
        assert.equals('糧草 +138', outcomeDisplayText(run, end));
    });

    suite.test('點擊略過：略過後下一幀就是終幀，不論時鐘走到哪', () => {
        const run = startOutcomeRun(CUE, false);
        advanceOutcomeRun(run, 0.1);
        skipOutcomeRun(run);
        const frame = advanceOutcomeRun(run, 0.05);
        assert.isTrue(frame.done);
        assert.equals(138, frame.shownAmount);
        assert.equals(0, frame.particles);
    });

    suite.test('減少動態：開場就是終幀，不跳字、不發粒子、光暈為 0', () => {
        const run = startOutcomeRun(CUE, true);
        const frame = advanceOutcomeRun(run, 0);
        assert.isTrue(frame.done);
        assert.equals(138, frame.shownAmount);
        assert.equals(0, frame.glow);
        assert.equals(0, frame.particles);
    });

    suite.test('負的 dt 不會把時鐘倒退', () => {
        const run = startOutcomeRun(CUE, false);
        advanceOutcomeRun(run, 0.2);
        const before = run.elapsedSec;
        advanceOutcomeRun(run, -5);
        assert.equals(before, run.elapsedSec);
    });

    suite.test('圖示字：五個內政項目各有一個字', () => {
        assert.equals('耕', outcomeGlyphFor('farming'));
        assert.equals('商', outcomeGlyphFor('commerce'));
        assert.equals('交', outcomeGlyphFor('diplomacy'));
        assert.equals('兵', outcomeGlyphFor('arms'));
        assert.equals('探', outcomeGlyphFor('scouting'));
    });

    return suite;
}
