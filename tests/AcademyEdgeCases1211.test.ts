/**
 * 學府邊界情況（PROG-2-11740）：精力 0 還去訓練、學識點不夠、超過第 36 回合、期中剛好 600、沒有教官、戰法格滿時放棄。
 * 純邏輯，只呼叫引擎與商店函式。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_GROWTH_RULES, midtermGoalMet } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import {
    AcademyActionError,
    createAcademySnapshot,
    failureRateForVigor,
    resolveAcademyAction,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_TACTIC_SLOTS, ACADEMY_TOTAL_TURNS, AcademyId, type AcademyChronicle, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { buyTactic, createKnowledgeShopState } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeShop';
import { createKnowledgeLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { resolveOpportunityReplace } from '../assets/scripts/core/systems/nurture/AcademyOpportunityTrigger';
import { stationAcademyCourses } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';

const ADMISSION = {
    worldSeed: 'world-edge',
    clanUuid: 'clan-edge',
    childId: 'child-edge',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 10,
    initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 },
};

function fresh(): AcademyStateSnapshot {
    return createAcademySnapshot(ADMISSION);
}

export function createAcademyEdgeCases1211Suite(): TestSuite {
    const suite = new TestSuite('AcademyEdgeCases1211 (學府邊界情況 PROG-2-11740)');

    suite.test('精力 0 還去訓練：不報錯、精力不會變負數、失敗率最高 60%', () => {
        assert.isTrue(Math.abs(failureRateForVigor(0) - 0.6) < 1e-9);
        const s = fresh();
        s.energy = 0;
        const next = resolveAcademyAction(s, { actionType: 'TRAIN', targetStat: 'int' });
        assert.isTrue(next.energy >= 0, `精力不可為負：${next.energy}`);
        assert.equals(2, next.currentTurn, '訓練照常推進一回合');
        assert.isTrue(next.stats.int >= s.stats.int, '屬性不會倒退');
    });

    suite.test('學識點不夠：買不起就回 insufficient，帳本與已學戰法都不動', () => {
        const state = createKnowledgeShopState(createKnowledgeLedger());
        const result = buyTactic(state, { tacticId: 'TAC_EDGE', tier: 'small' });
        assert.isFalse(result.ok);
        assert.equals('insufficient', (result as { reason?: string }).reason);
        assert.equals(0, result.state.ledger.balance);
        assert.equals(0, result.state.learnedTactics.length);
        assert.equals(0, result.state.purchasesThisSeason);
    });

    suite.test('超過第 36 回合：第 36 回合訓練後進入結業、回合不變成 37；結業後再動作會被擋', () => {
        const s = fresh();
        s.currentTurn = ACADEMY_TOTAL_TURNS;
        const last = resolveAcademyAction(s, { actionType: 'TRAIN', targetStat: 'str' });
        assert.equals(ACADEMY_TOTAL_TURNS, last.currentTurn, '不會超過 36');
        assert.equals('GRADUATION', last.pendingInterrupt);
        const done = resolveAcademyAction(last, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: last.interruptOptions[0] });
        assert.isTrue(done.graduated);
        let blocked = false;
        try {
            resolveAcademyAction(done, { actionType: 'TRAIN', targetStat: 'str' });
        } catch (err) {
            blocked = err instanceof AcademyActionError;
        }
        assert.isTrue(blocked, '已結業不能再訓練');
    });

    suite.test('期中剛好 600 算達標，599 不算', () => {
        assert.equals(600, ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast);
        assert.isTrue(midtermGoalMet({ str: 120, lea: 120, int: 120, pol: 120, cha: 120 }), '600 剛好達標');
        assert.isFalse(midtermGoalMet({ str: 120, lea: 120, int: 120, pol: 120, cha: 119 }), '599 未達標');
    });

    suite.test('沒有教官：課程站位沒有任何教官，訓練照常、不加成', () => {
        const s = fresh();
        const stations = stationAcademyCourses(s);
        for (const key of Object.keys(stations)) {
            const st = stations[key as keyof typeof stations];
            assert.equals(0, st.mentors.length);
            assert.equals(0, st.bonusPct);
        }
        const next = resolveAcademyAction(s, { actionType: 'TRAIN', targetStat: 'pol' });
        assert.equals(2, next.currentTurn);
    });

    suite.test('戰法格滿時選擇放棄：保留原戰法、待決清除、記一筆錯過', () => {
        const learned = ['TAC_A', 'TAC_B', 'TAC_C'];
        assert.equals(ACADEMY_TACTIC_SLOTS, learned.length);
        const ledger = { balance: 9999, earned: 9999, spent: 0, entries: [] };
        const shop = { ...createKnowledgeShopState(ledger), learnedTactics: learned };
        const buy = buyTactic(shop, { tacticId: 'TAC_NEW', tier: 'small' });
        assert.isFalse(buy.ok);
        assert.equals('slot-full', (buy as { reason?: string }).reason, '格滿要走替換流程');
        const pending = (buy as { pendingReplace: { candidateId: string; currentTactics: string[] } | null }).pendingReplace;
        assert.isTrue(pending !== null && pending.candidateId === 'TAC_NEW');
        assert.equals(9999, buy.state.ledger.balance, '放棄前不扣點');
        const target = { currentTurn: 5, learnedTactics: [...learned], chronicles: [] as AcademyChronicle[], opportunityPending: pending! };
        const after = resolveOpportunityReplace(target, null);
        assert.equals('TAC_A,TAC_B,TAC_C', after.learnedTactics.join());
        assert.isTrue(after.opportunityPending === undefined);
        assert.isTrue(after.chronicles.some((c) => c.kind === 'OPPORTUNITY_MISSED'));
    });

    return suite;
}
