/**
 * AcademyMidtermGoalView.test.ts — 學府期中目標進度模型（主畫面常駐，純函式）單元測試
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildAcademyMidtermGoalView,
    type AcademyMidtermGoalRules,
} from '../assets/scripts/core/systems/nurture/AcademyMidtermGoalView';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import type { AcademyStats } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function statsWithTotal(total: number): AcademyStats {
    // 五維平均分配，餘數給 str
    const base = Math.floor(total / 5);
    const rest = total - base * 5;
    return { str: base + rest, lea: base, int: base, pol: base, cha: base };
}

function rulesFixture(goalTurn: number, goalTotal: number, deduction: number): AcademyMidtermGoalRules {
    return {
        midtermGoal: { turn: goalTurn, fiveStatTotalAtLeast: goalTotal },
        rating: { midtermMissDeduction: deduction },
    };
}

export function createAcademyMidtermGoalViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyMidtermGoalView (midterm progress)');

    suite.test('目標回合與目標總分來自 JSON 設定，不寫死', () => {
        const view = buildAcademyMidtermGoalView({ stats: statsWithTotal(0), currentTurn: 1 });
        assert.equals(ACADEMY_GROWTH_RULES.midtermGoal.turn, view.goalTurn);
        assert.equals(ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast, view.goalTotal);
    });

    suite.test('目前總分為五維加總；未達標時差距為目標減目前', () => {
        const view = buildAcademyMidtermGoalView({ stats: statsWithTotal(300), currentTurn: 3 }, rulesFixture(12, 500, 20));
        assert.equals(300, view.currentTotal);
        assert.equals(200, view.gap);
        assert.isFalse(view.met);
    });

    suite.test('目前總分達標時差距為 0，狀態為達標', () => {
        const view = buildAcademyMidtermGoalView({ stats: statsWithTotal(520), currentTurn: 5 }, rulesFixture(12, 500, 20));
        assert.isTrue(view.met);
        assert.equals(0, view.gap);
        assert.equals('ui.academy.midterm.status.met', view.statusKey);
    });

    suite.test('剩餘回合 = 目標回合減目前回合，已過目標回合時為 0', () => {
        const rules = rulesFixture(12, 500, 20);
        assert.equals(7, buildAcademyMidtermGoalView({ stats: statsWithTotal(0), currentTurn: 5 }, rules).remainingTurns);
        assert.equals(0, buildAcademyMidtermGoalView({ stats: statsWithTotal(0), currentTurn: 13 }, rules).remainingTurns);
    });

    suite.test('沒有歷史總分時無法推估趕不趕得上，trend 為 null', () => {
        const view = buildAcademyMidtermGoalView({ stats: statsWithTotal(100), currentTurn: 4 }, rulesFixture(12, 500, 20));
        assert.equals(0, view.trend.sampleCount);
        assert.equals(null, view.trend.avgGainPerTurn);
        assert.equals(null, view.trend.projectedTotal);
        assert.equals(null, view.trend.onTrack);
        assert.equals('ui.academy.midterm.status.noTrend', view.statusKey);
    });

    suite.test('近 3 回合平均增量推估：依 avg × 剩餘回合估算，達門檻則趕得上', () => {
        // 最近三回合增量 +40／+50／+30，平均 40；目前 400，剩 4 回合 → 預估 560 ≥ 500
        const view = buildAcademyMidtermGoalView(
            { stats: statsWithTotal(400), currentTurn: 8, recentTotals: [250, 280, 320, 370, 400] },
            rulesFixture(12, 500, 20),
        );
        assert.equals(3, view.trend.sampleCount);
        assert.equals(40, view.trend.avgGainPerTurn);
        assert.equals(560, view.trend.projectedTotal);
        assert.isTrue(view.trend.onTrack === true);
        assert.equals('ui.academy.midterm.status.onTrack', view.statusKey);
    });

    suite.test('推估總分低於門檻時判定趕不上', () => {
        // 平均增量 +5，目前 300，剩 4 回合 → 預估 320 < 500
        const view = buildAcademyMidtermGoalView(
            { stats: statsWithTotal(300), currentTurn: 8, recentTotals: [285, 290, 300] },
            rulesFixture(12, 500, 20),
        );
        assert.isTrue(view.trend.onTrack === false);
        assert.equals('ui.academy.midterm.status.offTrack', view.statusKey);
    });

    suite.test('已到目標回合仍未達標：狀態為未達標，且沒有剩餘回合', () => {
        const view = buildAcademyMidtermGoalView({ stats: statsWithTotal(400), currentTurn: 12 }, rulesFixture(12, 500, 20));
        assert.equals(0, view.remainingTurns);
        assert.isFalse(view.met);
        assert.equals('ui.academy.midterm.status.miss', view.statusKey);
    });

    suite.test('未達標會扣的評級分讀 rating.midtermMissDeduction；已扣旗標依 midtermMissed', () => {
        const rules = rulesFixture(12, 500, 33);
        const before = buildAcademyMidtermGoalView({ stats: statsWithTotal(100), currentTurn: 4 }, rules);
        assert.equals(33, before.missDeduction);
        assert.isFalse(before.deductionApplied);
        const after = buildAcademyMidtermGoalView({ stats: statsWithTotal(100), currentTurn: 13, midtermMissed: true }, rules);
        assert.isTrue(after.deductionApplied);
    });

    suite.test('歷史總分超過 3 回合時只取最近 3 回合的增量', () => {
        // 較早的大幅跳動不應影響結果：最近三段增量皆為 +10
        const view = buildAcademyMidtermGoalView(
            { stats: statsWithTotal(930), currentTurn: 8, recentTotals: [0, 900, 910, 920, 930] },
            rulesFixture(12, 500, 20),
        );
        assert.equals(3, view.trend.sampleCount);
        assert.equals(10, view.trend.avgGainPerTurn);
    });

    suite.test('導出的值全部有限數（不產生 NaN）', () => {
        const view = buildAcademyMidtermGoalView({ stats: statsWithTotal(0), currentTurn: 1, recentTotals: [0, 0] }, rulesFixture(12, 500, 20));
        assert.isTrue(Number.isFinite(view.gap));
        assert.isTrue(Number.isFinite(view.remainingTurns));
        assert.isTrue(view.trend.onTrack === true || view.trend.onTrack === false);
    });

    return suite;
}
