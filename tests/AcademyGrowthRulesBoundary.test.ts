/**
 * 學府成長規則邊界測試（AcademyGrowthRules）。
 * 既有 AcademyTrainingEngine / AcademyEdgeCases1211 已涵蓋心情分段正常值與期中 600／599；
 * 本檔補：心情 0／上限／NaN／undefined／負值、季序第 1・9・10・36 回合與超出範圍、季事件抽取的空陣列（無已抽紀錄）與超出回合範圍。
 * 純邏輯，不依賴 cc。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_GROWTH_RULES,
    clampMood,
    dueSeasonEventIndex,
    midtermGoalMet,
    moodGainPct,
    moodTierOf,
    seasonEventDrawTurn,
    seasonIndexOf,
} from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';

const ALL_STATS = (v: number) => ({ str: v, lea: v, int: v, pol: v, cha: v });

export function createAcademyGrowthRulesBoundarySuite(): TestSuite {
    const suite = new TestSuite('AcademyGrowthRules 邊界 (學府心情／季事件／期中)');

    suite.test('心情下限 0：clampMood 為 0，訓練收益 ×0.85（絕不調），分段為絕不調', () => {
        assert.equals(0, clampMood(0));
        assert.equals(85, moodGainPct(0));
        assert.equals('VERY_LOW', moodTierOf(0).id);
    });

    suite.test('心情上限 100：clampMood 為 100，收益 ×1.18（絕好調），分段為絕好調', () => {
        const max = ACADEMY_GROWTH_RULES.mood.max;
        assert.equals(max, clampMood(max));
        assert.equals(118, moodGainPct(max));
        assert.equals('EXCELLENT', moodTierOf(max).id);
    });

    suite.test('心情分段門檻邊界：29/30、59/60、79/80', () => {
        assert.equals('VERY_LOW', moodTierOf(9).id);
        assert.equals('LOW', moodTierOf(10).id);
        assert.equals('LOW', moodTierOf(29).id);
        assert.equals('NORMAL', moodTierOf(30).id);
        assert.equals('NORMAL', moodTierOf(59).id);
        assert.equals('GOOD', moodTierOf(60).id);
        assert.equals('GOOD', moodTierOf(79).id);
        assert.equals('EXCELLENT', moodTierOf(80).id);
    });

    suite.test('心情負值與超上限：夾回 0 與 100', () => {
        assert.equals(0, clampMood(-1));
        assert.equals(0, clampMood(-0.5), '小數負值向下取整後仍夾到 0');
        assert.equals(100, clampMood(101));
        assert.equals(100, clampMood(1e9));
        assert.equals('VERY_LOW', moodTierOf(-1).id);
        assert.equals('EXCELLENT', moodTierOf(999).id);
    });

    suite.test('心情缺值：undefined、NaN、Infinity 一律退回初始值，收益 ×1.10（良好）', () => {
        const initial = ACADEMY_GROWTH_RULES.mood.initial;
        assert.equals(initial, clampMood(undefined));
        assert.equals(initial, clampMood(Number.NaN));
        assert.equals(initial, clampMood(Number.POSITIVE_INFINITY));
        assert.equals(110, moodGainPct(undefined));
        assert.equals('GOOD', moodTierOf(undefined).id);
    });

    suite.test('季序：第 1、9 回合屬第 0 季；第 10 回合起進第 1 季；第 36 回合屬第 3 季', () => {
        assert.equals(0, seasonIndexOf(1));
        assert.equals(0, seasonIndexOf(9));
        assert.equals(1, seasonIndexOf(10));
        assert.equals(3, seasonIndexOf(36));
    });

    suite.test('季序超出範圍：第 37 回合算到第 4 季（非法範圍，只確認公式）；第 0 回合為 -1', () => {
        assert.equals(4, seasonIndexOf(37));
        assert.equals(-1, seasonIndexOf(0));
    });

    suite.test('季事件抽取回合：第 0～3 季分別為 5、14、23、32', () => {
        assert.equals(5, seasonEventDrawTurn(0));
        assert.equals(14, seasonEventDrawTurn(1));
        assert.equals(23, seasonEventDrawTurn(2));
        assert.equals(32, seasonEventDrawTurn(3));
    });

    suite.test('季事件：未到抽取回合（第 4 回合）回傳 null；第 5 回合回傳第 0 季', () => {
        assert.equals(null, dueSeasonEventIndex(4, undefined));
        assert.equals(0, dueSeasonEventIndex(5, undefined));
    });

    suite.test('季事件：空陣列（尚未抽過任何季）與 undefined 等價；已抽的季不再回傳', () => {
        assert.equals(0, dueSeasonEventIndex(14, []), '空陣列時第 0 季已到期，順延回傳');
        assert.equals(0, dueSeasonEventIndex(14, undefined));
        assert.equals(1, dueSeasonEventIndex(14, [0]));
        assert.equals(null, dueSeasonEventIndex(5, [0]), '第 0 季已抽過，且本回合沒有其他到期季');
    });

    suite.test('季事件：第 13 回合前第 1 季尚未到期回傳 null；第 36 回合（末回合）只剩第 3 季', () => {
        assert.equals(null, dueSeasonEventIndex(13, [0]));
        assert.equals(3, dueSeasonEventIndex(36, [0, 1, 2]));
        assert.equals(null, dueSeasonEventIndex(36, [0, 1, 2, 3]));
    });

    suite.test('季事件超出回合範圍：第 37 回合（已超過第 36 回合）全部抽完後回傳 null；第 0 或負回合回傳 null', () => {
        assert.equals(null, dueSeasonEventIndex(37, [0, 1, 2, 3]));
        assert.equals(null, dueSeasonEventIndex(0, []));
        assert.equals(null, dueSeasonEventIndex(-5, []));
    });

    suite.test('期中達標：全 0、全負值皆未達標；總和剛好 600 達標、599 未達標（依設定門檻）', () => {
        const threshold = ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
        assert.isFalse(midtermGoalMet(ALL_STATS(0)), '全 0 未達標');
        assert.isFalse(midtermGoalMet(ALL_STATS(-100)), '負值未達標');
        // 五維合計 = 5 × v；用 threshold 推算剛好與差 1 的組合
        const base = Math.floor(threshold / 5);
        const rest = threshold - base * 5;
        const exact = { str: base + rest, lea: base, int: base, pol: base, cha: base };
        assert.isTrue(midtermGoalMet(exact), `總和 ${threshold} 應達標`);
        const short = { ...exact, str: exact.str - 1 };
        assert.isFalse(midtermGoalMet(short), `總和 ${threshold - 1} 應未達標`);
    });
    return suite;
}
