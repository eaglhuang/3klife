/**
 * AcademyInjury.test.ts — 學府受傷（扭傷）單元測試：擲骰門檻、重複不計、加成、成長打折、保健室、回合推進、舊存檔。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_INJURY_RULES,
    createInjury,
    injuryFailBonusPct,
    injuryGrowthMulPct,
    isInjured,
    readAcademyInjury,
    restAtInfirmary,
    rollSprain,
    tickInjuryTurn,
} from '../assets/scripts/core/systems/nurture/AcademyInjury';

export function createAcademyInjurySuite(): TestSuite {
    const suite = new TestSuite('AcademyInjury');

    const sprained = () => rollSprain(createInjury(), 0).state;

    suite.test('初始無傷，失敗率與成長不受影響', () => {
        const s = createInjury();
        assert.isFalse(isInjured(s), '初始不受傷');
        assert.equals(0, injuryFailBonusPct(s), '無傷無失敗率加成');
        assert.equals(100, injuryGrowthMulPct(s, 'str'), '無傷成長 100%');
    });

    suite.test('擲骰低於 triggerPct 即扭傷，持續 durationTurns 回合', () => {
        const hit = rollSprain(createInjury(), 0);
        assert.isTrue(hit.injuredNow, '擲骰 0 命中');
        assert.equals('sprain', hit.state.kind, '種類為扭傷');
        assert.equals(ACADEMY_INJURY_RULES.sprain.durationTurns, hit.state.turnsLeft, '持續回合');
    });

    suite.test('擲骰不低於門檻不扭傷', () => {
        const miss = rollSprain(createInjury(), ACADEMY_INJURY_RULES.sprain.triggerPct / 100);
        assert.isFalse(miss.injuredNow, '門檻值本身不命中');
        assert.isFalse(isInjured(miss.state), '維持無傷');
    });

    suite.test('擲骰超出 [0,1) 丟錯', () => {
        assert.throws(() => rollSprain(createInjury(), 1), '1 不合法');
        assert.throws(() => rollSprain(createInjury(), -0.1), '負數不合法');
        assert.throws(() => rollSprain(createInjury(), Number.NaN), 'NaN 不合法');
    });

    suite.test('受傷中不重複扭傷，回合數不被刷新', () => {
        const s = sprained();
        const again = rollSprain(s, 0);
        assert.isFalse(again.injuredNow, '已受傷不重計');
        assert.equals(s.turnsLeft, again.state.turnsLeft, '回合數不變');
    });

    suite.test('受傷時失敗率 +20、指定屬性成長 80%，其他屬性不變', () => {
        const s = sprained();
        assert.equals(ACADEMY_INJURY_RULES.sprain.failBonusPct, injuryFailBonusPct(s), '失敗率加成');
        assert.equals(ACADEMY_INJURY_RULES.sprain.growthMulPct, injuryGrowthMulPct(s, ACADEMY_INJURY_RULES.sprain.growthStat), '指定屬性成長');
        assert.equals(100, injuryGrowthMulPct(s, 'int'), '非指定屬性不打折');
    });

    suite.test('保健室歇息：本回合不訓練並立即痊癒；無傷時 ok:false', () => {
        const r = restAtInfirmary(sprained());
        assert.isTrue(r.ok, '受傷可歇息');
        assert.isTrue(r.trainingSkipped, '本回合不訓練');
        assert.isTrue(r.cured, '立即痊癒');
        assert.isFalse(isInjured(r.state), '痊癒後無傷');

        const none = restAtInfirmary(createInjury());
        assert.isFalse(none.ok, '無傷不能去保健室');
        assert.equals('not-injured', none.reason, '原因');
        assert.isFalse(none.trainingSkipped, '無傷不跳過訓練');
    });

    suite.test('每回合推進，減到 0 痊癒', () => {
        const s0 = sprained();
        const t1 = tickInjuryTurn(s0);
        assert.isFalse(t1.healed, '第一回合後仍受傷');
        assert.equals(s0.turnsLeft - 1, t1.state.turnsLeft, '剩餘回合減 1');
        const t2 = tickInjuryTurn(t1.state);
        assert.isTrue(t2.healed, '第二回合後痊癒');
        assert.isFalse(isInjured(t2.state), '痊癒後無傷');
        const t3 = tickInjuryTurn(createInjury());
        assert.isFalse(t3.healed, '無傷推進不算痊癒');
    });

    suite.test('readAcademyInjury：缺值、非法值視為無傷，合法扭傷保留', () => {
        assert.isFalse(isInjured(readAcademyInjury(undefined)), 'undefined');
        assert.isFalse(isInjured(readAcademyInjury(null)), 'null');
        assert.isFalse(isInjured(readAcademyInjury({ kind: 'sprain', turnsLeft: 0 })), '剩餘 0 視為無傷');
        assert.isFalse(isInjured(readAcademyInjury({ kind: 'sprain', turnsLeft: 1.5 })), '非整數視為無傷');
        assert.isFalse(isInjured(readAcademyInjury({ kind: 'unknown', turnsLeft: 2 })), '未知種類視為無傷');
        const ok = readAcademyInjury({ kind: 'sprain', turnsLeft: 2 });
        assert.equals(2, ok.turnsLeft, '合法扭傷保留回合數');
    });

    return suite;
}
