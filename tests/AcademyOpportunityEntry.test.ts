/**
 * AcademyOpportunityEntry — 季初機遇接進引擎（PROG-2-11615）：
 * 季初（推進進入新季）呼叫 triggerSeasonOpportunity＋buildOpportunityChronicle，
 * 習得寫進快照與編年；同一季只判定一次；存檔讀回後結果一致。
 */
import { assert, TestSuite } from './TestRunner';
import {
    applyAcademySeasonOpportunity,
    createAcademySnapshot,
    resolveAcademyAction,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { normalizeAcademySnapshotP2 } from '../assets/scripts/core/services/GameAcademySaveStore';
import { resolveOpportunityReplace } from '../assets/scripts/core/systems/nurture/AcademyOpportunityTrigger';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function makeSnapshot(worldSeed: string, turn: number): AcademyStateSnapshot {
    const snap = createAcademySnapshot({
        worldSeed,
        clanUuid: 'clan-opp-entry',
        childId: 'child-opp-entry',
        academyId: AcademyId.YINGCHUAN,
        admissionTurn: 48,
        initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
        controlMode: AcademyControlMode.MANUAL,
    });
    snap.currentTurn = turn;
    return snap;
}

function roundTrip(snap: AcademyStateSnapshot): AcademyStateSnapshot {
    return normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(snap)) as AcademyStateSnapshot);
}

function grantedChronicles(snap: AcademyStateSnapshot): number {
    return snap.chronicles.filter((c) => c.kind === 'OPPORTUNITY_GRANTED').length;
}

export function createAcademyOpportunityEntrySuite(): TestSuite {
    const suite = new TestSuite('AcademyOpportunityEntry');

    suite.test('季初有機遇：習得的戰法寫進 learnedTactics、季次紀錄與編年', () => {
        let granted = 0;
        for (let i = 0; i < 8; i++) {
            const snap = makeSnapshot(`world-opp-${i}`, 10);
            applyAcademySeasonOpportunity(snap);
            if (snap.opportunitySkill?.grantedSeasons.includes(1)) {
                granted++;
                assert.equals(1, snap.learnedTactics.length);
                assert.equals(1, snap.opportunitySkill.grantedSeasons.filter((s) => s === 1).length);
                assert.equals(1, grantedChronicles(snap));
                const entry = snap.chronicles.find((c) => c.kind === 'OPPORTUNITY_GRANTED');
                assert.equals(10, entry!.turn);
                assert.equals(snap.learnedTactics[0], entry!.descArgs![0]);
            } else {
                assert.equals(0, snap.learnedTactics.length);
                assert.equals(0, grantedChronicles(snap));
            }
        }
        assert.isTrue(granted > 0, '至少一組種子應習得戰法');
    });

    suite.test('非季初回合不判定：第 11 回合呼叫後快照不變', () => {
        const snap = makeSnapshot('world-opp-nonstart', 11);
        const before = JSON.stringify(snap);
        applyAcademySeasonOpportunity(snap);
        assert.equals(before, JSON.stringify(snap));
    });

    suite.test('同一季不重複觸發：同季第二次呼叫不改戰法、季次與編年', () => {
        const snap = makeSnapshot('world-opp-dup', 19);
        applyAcademySeasonOpportunity(snap);
        const once = JSON.stringify(snap);
        applyAcademySeasonOpportunity(snap);
        assert.equals(once, JSON.stringify(snap));
    });

    suite.test('每季各判定一次：第 10 回合與第 19 回合各自可觸發', () => {
        const snap = makeSnapshot('world-opp-seasons', 10);
        applyAcademySeasonOpportunity(snap);
        snap.currentTurn = 19;
        applyAcademySeasonOpportunity(snap);
        const seasons = snap.opportunitySkill?.grantedSeasons ?? [];
        assert.isTrue(seasons.every((s) => s === 1 || s === 2), '季次只會是 1 或 2');
        assert.isTrue(seasons.length <= 2);
    });

    suite.test('推進回合進入新季時自動觸發一次（resolveAcademyAction）', () => {
        const snap = makeSnapshot('world-opp-action', 9);
        const next = resolveAcademyAction(snap, { actionType: 'REST' });
        assert.equals(10, next.currentTurn);
        const count = next.opportunitySkill?.grantedSeasons.filter((s) => s === 1).length ?? 0;
        assert.equals(1, count);
        assert.equals(1, next.learnedTactics.length);
        assert.equals(1, grantedChronicles(next));
    });

    suite.test('存檔讀回後結果一致，且同季不因讀回而重判', () => {
        let snap: AcademyStateSnapshot | null = null;
        for (let i = 0; i < 8 && !snap; i++) {
            const candidate = makeSnapshot(`world-opp-save-${i}`, 10);
            applyAcademySeasonOpportunity(candidate);
            if (candidate.learnedTactics.length > 0) snap = candidate;
        }
        assert.isTrue(snap !== null, '需有一組種子習得戰法');
        const restored = roundTrip(snap!);
        assert.equals(JSON.stringify(snap!.learnedTactics), JSON.stringify(restored.learnedTactics));
        assert.equals(JSON.stringify(snap!.opportunitySkill), JSON.stringify(restored.opportunitySkill));
        assert.equals(grantedChronicles(snap!), grantedChronicles(restored));
        const afterLoad = JSON.stringify(restored);
        applyAcademySeasonOpportunity(restored);
        assert.equals(afterLoad, JSON.stringify(restored));
    });

    const FULL = ['tactic-spear-phalanx', 'tactic-archer-volley', 'tactic-morale-rally'];

    /** 戰法滿格時在第 10 回合判定，直到抽到待決定的替換候選為止 */
    function pendingSnapshot(): AcademyStateSnapshot {
        for (let i = 0; i < 20; i++) {
            const snap = makeSnapshot(`world-opp-pending-${i}`, 10);
            snap.learnedTactics = [...FULL];
            applyAcademySeasonOpportunity(snap);
            if (snap.opportunityPending) return snap;
        }
        throw new Error('測試種子都沒抽到替換候選');
    }

    suite.test('戰法滿格：季初抽到候選只放 opportunityPending，不自動寫入戰法', () => {
        const snap = pendingSnapshot();
        assert.equals(JSON.stringify(FULL), JSON.stringify(snap.learnedTactics));
        assert.equals(0, grantedChronicles(snap));
        assert.equals(JSON.stringify(FULL), JSON.stringify(snap.opportunityPending!.currentTactics));
    });

    suite.test('替換決定：傳戰法 id 即以候選換掉該戰法（原位），並記一筆機遇習得', () => {
        const snap = pendingSnapshot();
        const candidate = snap.opportunityPending!.candidateId;
        const next = resolveOpportunityReplace(snap, FULL[1]);
        assert.equals(JSON.stringify([FULL[0], candidate, FULL[2]]), JSON.stringify(next.learnedTactics));
        assert.equals(undefined, next.opportunityPending);
        assert.equals(1, grantedChronicles(next));
        assert.equals(candidate, next.chronicles.find((c) => c.kind === 'OPPORTUNITY_GRANTED')!.descArgs![0]);
        assert.equals(JSON.stringify(FULL), JSON.stringify(snap.learnedTactics), '不改傳入值');
    });

    suite.test('放棄：傳 null 不換戰法，編年記一筆「錯過」並清掉待決定', () => {
        const snap = pendingSnapshot();
        const candidate = snap.opportunityPending!.candidateId;
        const next = resolveOpportunityReplace(snap, null);
        assert.equals(JSON.stringify(FULL), JSON.stringify(next.learnedTactics));
        assert.equals(undefined, next.opportunityPending);
        const missed = next.chronicles.filter((c) => c.kind === 'OPPORTUNITY_MISSED');
        assert.equals(1, missed.length);
        assert.equals(candidate, missed[0].descArgs![0]);
    });

    suite.test('沒有待決定候選或替換對象不在已學清單：丟錯，不靜默略過', () => {
        const plain = makeSnapshot('world-opp-none', 10);
        assert.throws(() => resolveOpportunityReplace(plain, null));
        const snap = pendingSnapshot();
        assert.throws(() => resolveOpportunityReplace(snap, 'tactic-not-learned'));
    });

    suite.test('待決定中不另判新季；決定後下一季可再判', () => {
        const snap = pendingSnapshot();
        snap.currentTurn = 19;
        const before = JSON.stringify(snap);
        applyAcademySeasonOpportunity(snap);
        assert.equals(before, JSON.stringify(snap));
        const cleared = resolveOpportunityReplace(snap, null);
        applyAcademySeasonOpportunity(cleared);
        assert.equals(2, cleared.opportunityTriggeredSeason);
    });

    suite.test('待決定候選存檔讀回後保留，決定結果一致', () => {
        const snap = pendingSnapshot();
        const restored = roundTrip(snap);
        assert.equals(JSON.stringify(snap.opportunityPending), JSON.stringify(restored.opportunityPending));
        const a = resolveOpportunityReplace(snap, FULL[0]);
        const b = resolveOpportunityReplace(restored, FULL[0]);
        assert.equals(JSON.stringify(a.learnedTactics), JSON.stringify(b.learnedTactics));
        assert.equals(JSON.stringify(a.chronicles), JSON.stringify(b.chronicles));
    });

    return suite;
}
