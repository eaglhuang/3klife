/**
 * AcademyMood.test.ts — 學府五段心情：段位映射、修正值、回歸、外出／聽戲／宴會、失敗 -1、旗標預設關。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_MOOD_STAGES,
    ACADEMY_MOOD_STAGE_RULES,
    applyMoodActivity,
    applyMoodToFailRate,
    applyMoodToSprainRoll,
    moodAfterTrainFail,
    moodInjuryChanceMul,
    moodStageLabel,
    moodStageOf,
    moodTrainSuccessModPct,
    recoverTowardNormal,
    recoverOnRestP1,
    moodAfterTrainSuccessP1,
    moodAfterTurnEventP1,
    moodStageGainPct,
    pickMoodTurnEvent,
    moodTurnEventZhTw,
    shiftMoodStages,
} from '../assets/scripts/core/systems/nurture/AcademyMood';
import { ACADEMY_GROWTH_RULES, moodTierOf } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';

export function createAcademyMoodSuite(): TestSuite {
    const suite = new TestSuite('AcademyMood');

    suite.test('P1：休息規則（好／極好不再掉回普通；差／極差升 1 段；普通依 restNormalRisePct）', () => {
        assert.equals(70, recoverOnRestP1(70, 0), '好維持');
        assert.equals(100, recoverOnRestP1(100, 0), '極好維持');
        assert.equals(45, recoverOnRestP1(20, 0), '差升到普通');
        assert.equals(20, recoverOnRestP1(5, 0), '極差升到差');
        assert.equals(ACADEMY_MOOD_STAGE_RULES.p1.restNormalRisePct, 0, '普通升段機率試算後定 0');
        assert.equals(45, recoverOnRestP1(45, 0), '普通 0% 不升');
    });

    suite.test('P1：訓練成功後 20% 額外掉 1 段（擲骰 <20 掉、>=20 不掉）', () => {
        assert.equals(20, ACADEMY_MOOD_STAGE_RULES.p1.trainSuccessDropPct);
        assert.equals(45, moodAfterTrainSuccessP1(70, 19), '擲 19 掉一段');
        assert.equals(70, moodAfterTrainSuccessP1(70, 20), '擲 20 不掉');
    });

    suite.test('P1：每回合 5% 升、20% 降（同一擲骰，互斥），資料驅動且有原因句', () => {
        assert.equals(70, moodAfterTurnEventP1(45, 4), '0~4 升');
        assert.equals(20, moodAfterTurnEventP1(45, 5), '5~24 降');
        assert.equals(20, moodAfterTurnEventP1(45, 24), '5~24 降（上界）');
        assert.equals(45, moodAfterTurnEventP1(45, 25), '其餘不變');
        assert.isTrue(pickMoodTurnEvent('up', 3) !== null && pickMoodTurnEvent('down', 3) !== null, '升降各有原因句');
        const ev = pickMoodTurnEvent('up', 0)!;
        assert.isTrue(typeof moodTurnEventZhTw(ev.lineKey) === 'string', '有繁中退回字');
    });

    suite.test('五段整體訓練係數 112：倍率＝段表 x 1.12，段表 85/92/100/110/116 不變', () => {
        assert.equals(112, ACADEMY_MOOD_STAGE_RULES.trainCoefPct);
        assert.equals(JSON.stringify([85, 92, 100, 110, 116]), JSON.stringify(ACADEMY_MOOD_STAGE_RULES.gainPct));
        assert.isTrue(Math.abs(moodStageGainPct(45) - 112) < 1e-9, '普通段 = 112');
    });

    suite.test('旗標預設開啟', () => {
        assert.isTrue(ACADEMY_MOOD_STAGES.enabled, '預設 true');
    });

    suite.test('段位映射：邊界 0/9/10/29/30/59/60/79/80/100', () => {
        const cases: Array<[number, number]> = [[0, 0], [9, 0], [10, 1], [29, 1], [30, 2], [59, 2], [60, 3], [79, 3], [80, 4], [100, 4]];
        for (const [m, st] of cases) assert.equals(st, moodStageOf(m), `心情 ${m}`);
        assert.equals(2, moodStageOf(undefined), '缺值視為普通');
        assert.equals(2, moodStageOf(NaN), 'NaN 視為普通');
    });

    suite.test('段位與既有五檔（academy-growth-rules）一致', () => {
        const ids = ['VERY_LOW', 'LOW', 'NORMAL', 'GOOD', 'EXCELLENT'];
        for (let m = 0; m <= ACADEMY_GROWTH_RULES.mood.max; m++) assert.equals(ids[moodStageOf(m)], moodTierOf(m).id, `心情 ${m}`);
        assert.equals('極差', moodStageLabel(0), '標籤');
        assert.equals('極好', moodStageLabel(4), '標籤');
    });

    suite.test('成功率修正 -20/-10/0/+10/+20', () => {
        const mods = [5, 20, 45, 70, 90].map((m) => moodTrainSuccessModPct(m));
        assert.equals(JSON.stringify([-20, -10, 0, 10, 20]), JSON.stringify(mods), '五段修正');
    });

    suite.test('失敗率：極差加 20 點、極好減 20 點，夾在 0~1', () => {
        assert.equals(0.5, Math.round(applyMoodToFailRate(0.3, 5) * 100) / 100, '極差 +20 點失敗率');
        assert.equals(0.1, Math.round(applyMoodToFailRate(0.3, 90) * 100) / 100, '極好 -20 點');
        assert.equals(0, applyMoodToFailRate(0.1, 90), '下限 0');
        assert.equals(1, applyMoodToFailRate(0.9, 5), '上限 1');
        assert.equals(0.2, Math.round(applyMoodToFailRate(0, 5) * 100) / 100, '滿精力極差也會失敗');
        assert.equals(0.3, applyMoodToFailRate(0.3, 45), '普通不變');
    });

    suite.test('受傷倍率：極差 x2、差 x1.5、其餘 x1；擲骰縮放保持在 [0,1)', () => {
        assert.equals(2, moodInjuryChanceMul(5), '極差');
        assert.equals(1.5, moodInjuryChanceMul(20), '差');
        assert.equals(1, moodInjuryChanceMul(45), '普通');
        assert.equals(1, moodInjuryChanceMul(90), '極好');
        assert.equals(0.4, applyMoodToSprainRoll(0.8, 5), '極差：0.8 相當於 0.4');
        assert.isTrue(applyMoodToSprainRoll(0.9999, 20) < 1, '仍小於 1');
        assert.equals(0.8, applyMoodToSprainRoll(0.8, 45), '普通不變');
    });

    suite.test('回歸：不做事往普通回 1 段，不越過普通', () => {
        assert.equals(20, recoverTowardNormal(5), '極差→差');
        assert.equals(45, recoverTowardNormal(20), '差→普通');
        assert.equals(52, recoverTowardNormal(52), '普通不變');
        assert.equals(70, recoverTowardNormal(90), '極好→好');
        assert.equals(45, recoverTowardNormal(70), '好→普通');
    });

    suite.test('外出 +1、聽戲 +1、宴會 +2，頂段不降', () => {
        assert.equals(45, applyMoodActivity(20, 'OUTING', 0).mood, '外出');
        assert.equals(70, applyMoodActivity(45, 'LISTEN_OPERA', 0).mood, '聽戲');
        assert.equals(90, applyMoodActivity(45, 'BANQUET', 9999).mood, '宴會 +2');
        assert.equals(98, applyMoodActivity(98, 'OUTING', 0).mood, '極好再外出維持原值');
        assert.equals(90, applyMoodActivity(70, 'BANQUET', 9999).mood, '宴會夾在頂段');
    });

    suite.test('宴會要錢：不足不執行，足夠回報花費', () => {
        const cost = ACADEMY_MOOD_STAGE_RULES.activities.BANQUET.cost;
        assert.isTrue(cost > 0, '宴會有價');
        const poor = applyMoodActivity(20, 'BANQUET', cost - 1);
        assert.isFalse(poor.ok, '錢不夠');
        assert.equals(20, poor.mood, '心情不變');
        assert.equals(0, poor.goldSpent, '不花錢');
        const ok = applyMoodActivity(20, 'BANQUET', cost);
        assert.isTrue(ok.ok, '錢夠');
        assert.equals(cost, ok.goldSpent, '花費');
        assert.equals(0, applyMoodActivity(20, 'OUTING', 0).goldSpent, '外出免費');
    });

    suite.test('失敗 -1 段，底段不再降', () => {
        assert.equals(45, moodAfterTrainFail(70), '好→普通');
        assert.equals(20, moodAfterTrainFail(45), '普通→差');
        assert.equals(5, moodAfterTrainFail(20), '差→極差');
        assert.equals(3, moodAfterTrainFail(3), '極差維持原值');
    });

    suite.test('shiftMoodStages 單調：加段不降、減段不升', () => {
        for (let m = 0; m <= 100; m++) {
            assert.isTrue(shiftMoodStages(m, 1) >= m, `+1 於 ${m}`);
            assert.isTrue(shiftMoodStages(m, -1) <= m, `-1 於 ${m}`);
            assert.equals(m, shiftMoodStages(m, 0), `0 於 ${m}`);
        }
    });

    return suite;
}
