/** 頓悟接線：開了才擲、觸發加倍成長並記次數、不開不變、成就計數讀得到 */
import { assert, TestSuite } from './TestRunner';
import { academyRunCountersOf } from '../assets/scripts/core/systems/nurture/AcademyAchievementSettle';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

function fresh(seed: string, breakthrough: boolean): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL, breakthrough,
    }, YINGCHUAN_GIMMICK);
}

function play(start: AcademyStateSnapshot, steps: number): AcademyStateSnapshot[] {
    const out: AcademyStateSnapshot[] = [];
    let s = start;
    for (let i = 0; i < steps && !s.graduated; i++) {
        if (s.pendingInterrupt) {
            s = resolveAcademyAction(s, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: s.interruptOptions[0] }, YINGCHUAN_GIMMICK);
        } else if (YINGCHUAN_GIMMICK.blockingInteraction?.(s) && YINGCHUAN_GIMMICK.autoInteraction) {
            s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: YINGCHUAN_GIMMICK.autoInteraction(s) }, YINGCHUAN_GIMMICK);
        } else {
            s = resolveAcademyAction({ ...s, energy: 90 }, { actionType: 'TRAIN', targetStat: 'int' }, YINGCHUAN_GIMMICK);
        }
        out.push(s);
    }
    return out;
}

export function createAcademyBreakthroughWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyBreakthroughWire (頓悟接線)');

    suite.test('不開頓悟：快照沒有頓悟欄位，也不會有 fx.breakthrough', () => {
        const steps = play(fresh('b0', false), 40);
        assert.isTrue(steps.every((s) => s.breakthroughCount === undefined && !s.lastTrainFx?.breakthrough));
    });

    suite.test('開頓悟：多局之中會觸發，次數與 fx 一致，成長多拿且成就計數讀得到', () => {
        let total = 0;
        let sawFx = false;
        for (let i = 0; i < 12; i++) {
            const steps = play(fresh(`b-${i}`, true), 120);
            const last = steps[steps.length - 1];
            const fxCount = new Set(steps.filter((s) => !!s.lastTrainFx?.breakthrough).map((s) => s.lastTrainFx!.turn)).size;
            assert.equals(last.breakthroughCount, fxCount);
            assert.equals(academyRunCountersOf(last).breakthroughCount ?? 0, fxCount);
            for (const s of steps) if (s.lastTrainFx?.breakthrough) { sawFx = true; assert.isTrue(s.lastTrainFx.breakthrough.extraGain >= 0); }
            total += fxCount;
        }
        assert.isTrue(total > 0 && sawFx, '12 局內至少觸發一次');
    });

    suite.test('頓悟的顯示增益等於實際加到屬性的量，且不會把彩圈加成再乘一次', () => {
        let checked = 0;
        for (let i = 0; i < 12; i++) {
            let prev = fresh(`g-${i}`, true);
            for (const s of play(prev, 120)) {
                const fx = s.lastTrainFx;
                if (fx?.breakthrough && prev.lastTrainFx?.turn !== fx.turn) {
                    assert.equals(s.stats[fx.stat] - prev.stats[fx.stat], fx.gain, '顯示增益＝實際增量');
                    assert.isTrue(fx.breakthrough.extraGain >= 0 && fx.gain >= fx.breakthrough.extraGain);
                    checked++;
                }
                prev = s;
            }
        }
        assert.isTrue(checked > 0, '至少驗到一次頓悟');
    });

    suite.test('同種子重播頓悟結果相同', () => {
        const a = play(fresh('same', true), 60).map((s) => s.breakthroughCount).join(',');
        const b = play(fresh('same', true), 60).map((s) => s.breakthroughCount).join(',');
        assert.equals(a, b);
    });

    return suite;
}
