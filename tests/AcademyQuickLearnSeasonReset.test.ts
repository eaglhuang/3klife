/** 速學／敏學換季歸零：季內點數保留，進入新季首回合點數歸零、等級保留 */
import { assert, TestSuite } from './TestRunner';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

function fresh(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'ql-seed', clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
}

function playTo(start: AcademyStateSnapshot, turn: number): AcademyStateSnapshot {
    let s = start;
    for (let i = 0; i < 400 && !s.graduated && s.currentTurn < turn; i++) {
        if (s.pendingInterrupt) s = resolveAcademyAction(s, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: s.interruptOptions[0] }, YINGCHUAN_GIMMICK);
        else if (YINGCHUAN_GIMMICK.blockingInteraction?.(s) && YINGCHUAN_GIMMICK.autoInteraction) s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: YINGCHUAN_GIMMICK.autoInteraction(s) as string }, YINGCHUAN_GIMMICK);
        else s = resolveAcademyAction({ ...s, energy: 90 }, { actionType: 'REST' }, YINGCHUAN_GIMMICK);
    }
    return s;
}

export function createAcademyQuickLearnSeasonResetSuite(): TestSuite {
    const suite = new TestSuite('AcademyQuickLearnSeasonReset');
    const per = ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason;

    suite.test('季內點數保留，進新季首回合歸零、等級保留', () => {
        const start = { ...fresh(), quickLearn: { points: 2, tier: 'QUICK' as const } };
        const mid = playTo(start, per);
        assert.equals(2, mid.quickLearn!.points, '季內不歸零');
        const next = playTo(mid, per + 1);
        assert.isTrue(next.currentTurn >= per + 1, '已進新季');
        assert.equals(0, next.quickLearn!.points, '換季歸零');
        assert.equals('QUICK', next.quickLearn!.tier, '等級保留');
    });

    suite.test('沒有速學資料的舊局不受影響', () => {
        const next = playTo(fresh(), per + 1);
        assert.isTrue(next.quickLearn === undefined);
    });

    return suite;
}
