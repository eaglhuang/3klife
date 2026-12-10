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
        const view = buildAcademyMidtermGoalView({ stats: statsWithTotal(300), currentTurn: 3 }, rulesFixture(18, 500, 20));
        assert.equals(300, view.currentTotal);
        assert.equals(200, view.gap);
        assert.isFalse(view.met);
    });

    suite.test('目前總分達標時差距為 0，狀態為達標', () => {
        const view = buildAcademyMidtermGoalView({ stats: statsWithTotal(520), currentTurn: 5 }, rulesFixture(18, 500, 20));
        assert.isTrue(view.met);
        assert.equals(0, view.gap);
        assert.equals('ui.academy.midterm.status.met', view.statusKey);
    });

    suite.test('剩餘回合 = 目標回合減目前回合，已過目標回合時為 0', () => {
        const rules = rulesFixture(18, 500, 20);
        assert.equals(13, buildAcademyMidtermGoalView({ stats: statsWithTotal(0), currentTurn: 5 }, rules).remainingTurns);
        assert.equals(0, buildAcademyMidtermGoalView({ stats: statsWithTotal(0), currentTurn: 19 }, rules).remainingTurns);
    });

    suite.test('空紀錄（未給或空陣列）：無法推估，trend 為 null，狀態為尚無趨勢', () => {
        const rules = rulesFixture(18, 500, 20);
        const absent = buildAcademyMidtermGoalView({ stats: statsWithTotal(100), currentTurn: 4 }, rules);
        assert.equals(0, absent.trend.sampleCount);
        assert.equals(null, absent.trend.avgGainPerTurn);
        assert.equals(null, absent.trend.projectedTotal);
        assert.equals(null, absent.trend.onTrack);
        assert.equals(null, absent.trend.verdict);
        assert.equals('ui.academy.midterm.status.noTrend', absent.statusKey);

        const empty = buildAcademyMidtermGoalView({ stats: statsWithTotal(100), currentTurn: 4, recentTotals: [] }, rules);
        assert.equals(0, empty.trend.sampleCount);
        assert.equals('ui.academy.midterm.status.noTrend', empty.statusKey);
    });

    suite.test('只有 1 筆紀錄：沒有增量可算，仍為尚無趨勢', () => {
        const view = buildAcademyMidtermGoalView(
            { stats: statsWithTotal(400), currentTurn: 14, recentTotals: [400] },
            rulesFixture(18, 500, 20),
        );
        assert.equals(0, view.trend.sampleCount);
        assert.equals(null, view.trend.projectedTotal);
        assert.equals(null, view.trend.verdict);
        assert.equals('ui.academy.midterm.status.noTrend', view.statusKey);
    });

    suite.test('可達標：近 3 回合平均增量推估到目標回合，達門檻', () => {
        // 目前 400，剩 4 回合，增量 +30／+30 → 平均 30，預估 520 ≥ 500
        const view = buildAcademyMidtermGoalView(
            { stats: statsWithTotal(400), currentTurn: 14, recentTotals: [340, 370, 400] },
            rulesFixture(18, 500, 20),
        );
        assert.equals(2, view.trend.sampleCount);
        assert.equals(30, view.trend.avgGainPerTurn);
        assert.equals(520, view.trend.projectedTotal);
        assert.isTrue(view.trend.onTrack === true);
        assert.equals('reachable', view.trend.verdict);
        assert.equals('ui.academy.midterm.status.reachable', view.statusKey);
    });

    suite.test('差一點：預估差距在期中目標分的 10% 以內（含邊界）', () => {
        // 目前 400，剩 4 回合，平均 +20 → 預估 480；門檻 500 的 10% 為 50，480 ≥ 450
        const near = buildAcademyMidtermGoalView(
            { stats: statsWithTotal(400), currentTurn: 14, recentTotals: [380, 400] },
            rulesFixture(18, 500, 20),
        );
        assert.equals(480, near.trend.projectedTotal);
        assert.equals('nearMiss', near.trend.verdict);
        assert.equals('ui.academy.midterm.status.nearMiss', near.statusKey);
        // 邊界：預估剛好 450 仍算差一點
        const edge = buildAcademyMidtermGoalView(
            { stats: statsWithTotal(400), currentTurn: 14, recentTotals: [375, 387.5, 400] },
            rulesFixture(18, 500, 20),
        );
        assert.equals(450, edge.trend.projectedTotal);
        assert.equals('nearMiss', edge.trend.verdict);
    });

    suite.test('危險：預估低於期中目標分的 90%', () => {
        // 目前 400，剩 4 回合，平均 +10 → 預估 440 < 450
        const view = buildAcademyMidtermGoalView(
            { stats: statsWithTotal(400), currentTurn: 14, recentTotals: [390, 400] },
            rulesFixture(18, 500, 20),
        );
        assert.equals(440, view.trend.projectedTotal);
        assert.isTrue(view.trend.onTrack === false);
        assert.equals('danger', view.trend.verdict);
        assert.equals('ui.academy.midterm.status.danger', view.statusKey);
    });

    suite.test('差一點的門檻依 JSON 讀進來的期中目標分換算，不寫死', () => {
        // 同樣的歷史與目前分：目標 500 時預估 960 可達標；目標 1000 時 10% 門檻為 100，960 ≥ 900 算差一點
        const input = { stats: statsWithTotal(800), currentTurn: 14, recentTotals: [760, 800] };
        const easy = buildAcademyMidtermGoalView(input, rulesFixture(18, 500, 20));
        assert.equals('reachable', easy.trend.verdict);
        const hard = buildAcademyMidtermGoalView(input, rulesFixture(18, 1000, 20));
        assert.equals(960, hard.trend.projectedTotal);
        assert.equals('nearMiss', hard.trend.verdict);
    });

    suite.test('已到或已過目標回合仍未達標：狀態為未達標，不再推估', () => {
        const rules = rulesFixture(18, 500, 20);
        const atGoal = buildAcademyMidtermGoalView({ stats: statsWithTotal(400), currentTurn: 18 }, rules);
        assert.equals(0, atGoal.remainingTurns);
        assert.isFalse(atGoal.met);
        assert.equals('ui.academy.midterm.status.miss', atGoal.statusKey);

        // 已過第 18 回合（例如 19）且有紀錄：仍不推估，狀態仍為未達標
        const past = buildAcademyMidtermGoalView(
            { stats: statsWithTotal(400), currentTurn: 19, recentTotals: [370, 385, 400] },
            rules,
        );
        assert.equals(0, past.remainingTurns);
        assert.equals(null, past.trend.projectedTotal);
        assert.equals(null, past.trend.verdict);
        assert.equals('ui.academy.midterm.status.miss', past.statusKey);
    });

    suite.test('未達標會扣的評級分讀 rating.midtermMissDeduction；已扣旗標依 midtermMissed', () => {
        const rules = rulesFixture(18, 500, 33);
        const before = buildAcademyMidtermGoalView({ stats: statsWithTotal(100), currentTurn: 4 }, rules);
        assert.equals(33, before.missDeduction);
        assert.isFalse(before.deductionApplied);
        const after = buildAcademyMidtermGoalView({ stats: statsWithTotal(100), currentTurn: 19, midtermMissed: true }, rules);
        assert.isTrue(after.deductionApplied);
    });

    suite.test('歷史總分超過 3 回合時只取最近 3 回合的增量', () => {
        // 較早的大幅跳動不應影響結果：最近三段增量皆為 +10
        const view = buildAcademyMidtermGoalView(
            { stats: statsWithTotal(930), currentTurn: 14, recentTotals: [0, 900, 910, 920, 930] },
            rulesFixture(18, 500, 20),
        );
        assert.equals(3, view.trend.sampleCount);
        assert.equals(10, view.trend.avgGainPerTurn);
        assert.equals(970, view.trend.projectedTotal);
    });

    suite.test('導出的值全部有限數（不產生 NaN）', () => {
        const view = buildAcademyMidtermGoalView({ stats: statsWithTotal(0), currentTurn: 1, recentTotals: [0, 0] }, rulesFixture(18, 500, 20));
        assert.isTrue(Number.isFinite(view.gap));
        assert.isTrue(Number.isFinite(view.remainingTurns));
        assert.isTrue(view.trend.onTrack === true || view.trend.onTrack === false);
        assert.isTrue(Number.isFinite(view.trend.projectedTotal ?? 0));
    });

    return suite;
}
