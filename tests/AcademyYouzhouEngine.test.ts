/**
 * AcademyYouzhouEngine.test.ts — 幽州學府純引擎（不經畫面）跑滿 36 回合到結業；站課 roster 為空不崩（PROG-2-11299）
 */
import { assert, TestSuite } from './TestRunner';
import {
    completedTurnsOf,
    fastForwardAcademy,
    type AcademyFastForwardPort,
} from '../assets/scripts/ui/core/AcademyQaFastForward';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { academyCourseRoster } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { YOUZHOU_GIMMICK } from '../assets/scripts/core/systems/nurture/YouzhouGimmick';
import { AcademyControlMode, AcademyId, type AcademyActionPayload, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function freshYouzhou(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'yz-engine', clanUuid: 'c', childId: 'k', academyId: AcademyId.YOUZHOU, controlMode: AcademyControlMode.MANUAL,
        initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 }, admissionTurn: 1,
    }, YOUZHOU_GIMMICK);
}

/** 假修業控制器：真引擎（幽州 handler）推進，模擬畫面的「動作後進結算、確認後才能再動」 */
class YouzhouEnginePort implements AcademyFastForwardPort {
    snap: AcademyStateSnapshot = freshYouzhou();
    modeNow = 'idle';
    actionCount = 0;
    snapshot(): AcademyStateSnapshot { return this.snap; }
    mode(): string { return this.modeNow; }
    async act(action: AcademyActionPayload): Promise<boolean> {
        this.actionCount++;
        this.snap = resolveAcademyAction(this.snap, action, YOUZHOU_GIMMICK);
        this.modeNow = action.actionType === 'TRAIN' || action.actionType === 'REST' ? 'settling' : 'idle';
        return true;
    }
    async confirm(): Promise<void> { this.modeNow = 'idle'; }
}

export function createAcademyYouzhouEngineSuite(): TestSuite {
    const suite = new TestSuite('AcademyYouzhouEngine (幽州純引擎結業 PROG-2-11299)');

    suite.test('幽州站課 roster 為空（沒有教官 payload），不崩', () => {
        assert.equals(0, academyCourseRoster(freshYouzhou()).length);
    });

    suite.test('幽州快進 36 回合：走完結業確認，全程無 blocked／failed', async () => {
        const port = new YouzhouEnginePort();
        const result = await fastForwardAcademy(port, 36, YOUZHOU_GIMMICK);
        assert.equals('graduated', result.stoppedBy);
        assert.equals(36, result.completedTurns);
        assert.isTrue(port.snap.graduated);
        assert.equals(36, completedTurnsOf(port.snap));
        assert.equals(AcademyId.YOUZHOU, port.snap.academyId);
        assert.equals(0, academyCourseRoster(port.snap).length);
    });

    return suite;
}
