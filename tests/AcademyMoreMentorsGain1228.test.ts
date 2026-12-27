/** 同一課、同一狀態下，教官越多總增益不可越低（爆發大字＝引擎實際增益） */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_COURSE_CONFIG, academyStationBonusPct } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { ACADEMY_MENTOR_TRAINING } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { createAcademySnapshot, previewAcademyTrain } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_STAT_KEYS, AcademyControlMode, AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';

export function createSuite(): TestSuite {
    const suite = new TestSuite('AcademyMoreMentorsGain1228', 1);

    suite.test('每多一位教官，該格加成百分點一定變高（到同堂上限為止，含訓練加成已封頂時）', () => {
        const cfg = ACADEMY_COURSE_CONFIG;
        const max = ACADEMY_MENTOR_TRAINING.support.perCourseMax;
        const synergy = (n: number): number => Math.min(cfg.synergyCapPct, Math.max(0, n - 1) * cfg.synergyPctPerExtraMentor);
        for (const each of [0, 5, 15, 40]) {
            for (const ring of [0, 65]) {
                let last = -1;
                for (let n = 1; n <= max; n++) {
                    const pct = academyStationBonusPct(each * n, ring * n, synergy(n));
                    assert.isTrue(pct > last, `每位 ${each}／彩圈 ${ring}：${n} 位 ${pct} 未高於 ${last}`);
                    last = pct;
                }
            }
        }
    });

    suite.test('同一狀態下加成越高，實際加到的點數不會越低', () => {
        const base = createAcademySnapshot({
            worldSeed: 'world-alpha', clanUuid: 'clan-001', childId: 'child-zhao', academyId: AcademyId.YINGCHUAN,
            admissionTurn: 48, initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 }, controlMode: AcademyControlMode.MANUAL,
        });
        for (const turn of [1, 19, 40]) {
            const state = { ...base, currentTurn: turn, energy: 80 };
            for (const stat of ACADEMY_STAT_KEYS) {
                let last = 0;
                for (let pct = 0; pct <= 300; pct += 15) {
                    const { gain } = previewAcademyTrain(state, stat, pct);
                    assert.isTrue(gain >= last, `${stat} 第 ${turn} 回合 ${pct}%：${gain} < ${last}`);
                    last = gain;
                }
            }
        }
    });

    return suite;
}
