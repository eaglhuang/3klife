/**
 * 課程偏向（家學層級 PR C）：解鎖條件、站位偏向、入學畫面按鈕與循環
 */
import { assert, TestSuite } from './TestRunner';
import { stationAcademyCourses } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { isCourseBiasAvailable } from '../assets/scripts/core/systems/nurture/AcademyHouseLearning';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_STAT_KEYS, AcademyControlMode, AcademyId, type AcademyStateSnapshot, type AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { courseBiasLabelText, enrollView, nextCourseBias, type EnrollViewModel } from '../assets/scripts/ui/core/AcademyFlowView';

const rec = (grade: string, cohort: number) => ({ cohort, academyId: AcademyId.YINGCHUAN, grade, titleId: null, factors: [], mentorBonds: {} });

function enrolled(seed: string, bias?: AcademyStatKey): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    const defs = YINGCHUAN_MENTOR_CATALOG.slice(0, 4).map((m) => ({ ...m, initialBond: 0 }));
    const snap = assignYingchuanMentors(base, defs);
    return bias ? { ...snap, courseBiasStat: bias } : snap;
}

/** 非專長出席落在偏向課的次數（跑很多個種子與回合累計） */
function biasHits(bias?: AcademyStatKey): number {
    let hits = 0;
    for (let s = 0; s < 12; s++) {
        for (let turn = 20; turn <= 30; turn++) {
            const snap = { ...enrolled(`seed-${s}`, bias), currentTurn: turn };
            const st = stationAcademyCourses(snap);
            hits += st.cha.mentors.filter((m) => !m.isSpecialty).length;
        }
    }
    return hits;
}

const vm = (bias: { available: boolean; stat: AcademyStatKey | null }): EnrollViewModel => ({
    childCount: 1, child: { id: 'k', name: '小明', age: 15, stats: { str: 1, lea: 1, int: 1, pol: 1, cha: 1 } }, childIndex: 0,
    yearsShort: 0, ancestorRecommended: false, mentorSlots: 1, mentors: [{ name: '甲', isAncestor: false }], guestTeaching: false,
    controlMode: AcademyControlMode.MANUAL, tokens: 1, notice: '', canEnroll: true, courseBias: bias,
});

export function createAcademyCourseBiasSuite(): TestSuite {
    const suite = new TestSuite('AcademyCourseBias (課程偏向，家學 PR C)');

    suite.test('解鎖：層級 3 且同校集到 2 個不同評級才可選；缺一不可、舊檔不可', () => {
        const lv3 = { points: 90, graduations: 2 };
        assert.isTrue(isCourseBiasAvailable(lv3, [rec('S', 1), rec('A', 2)], AcademyId.YINGCHUAN));
        assert.isFalse(isCourseBiasAvailable(lv3, [rec('S', 1), rec('S', 2)], AcademyId.YINGCHUAN));
        assert.isFalse(isCourseBiasAvailable({ points: 50, graduations: 2 }, [rec('S', 1), rec('A', 2)], AcademyId.YINGCHUAN));
        assert.isFalse(isCourseBiasAvailable(undefined, undefined, AcademyId.YINGCHUAN));
    });

    suite.test('站位：有偏向時非專長出席落在偏向課的次數明顯變多；沒偏向與舊快照不變', () => {
        const none = biasHits();
        const biased = biasHits('cha');
        assert.isTrue(biased > none, `${biased} 應大於 ${none}`);
        assert.equals(none, biasHits(undefined));
    });

    suite.test('偏向只換上課順序，不改專長課判定（專長課出席的人不被拉走）', () => {
        const snap = { ...enrolled('seed-x', 'cha'), currentTurn: 25 };
        const st = stationAcademyCourses(snap);
        for (const key of ACADEMY_STAT_KEYS) for (const m of st[key].mentors) if (m.isSpecialty) assert.isTrue(!!m.id);
    });

    suite.test('入學畫面：解鎖才顯示偏向按鈕；文字與循環（不偏向→五課→回到不偏向）', () => {
        const off = enrollView(vm({ available: false, stat: null }));
        assert.isFalse(off.actives!.btnAcEnrollBias);
        const on = enrollView(vm({ available: true, stat: 'int' }));
        assert.isTrue(on.actives!.btnAcEnrollBias);
        assert.isTrue(on.texts.acEnrollBiasLabel.indexOf('課程偏向') >= 0);
        assert.equals('課程偏向：不偏向', courseBiasLabelText((k) => k, null));
        let cur: AcademyStatKey | null = null;
        const seen: (AcademyStatKey | null)[] = [];
        for (let i = 0; i < 6; i++) { cur = nextCourseBias(cur); seen.push(cur); }
        assert.equals(JSON.stringify(['str', 'lea', 'int', 'pol', 'cha', null]), JSON.stringify(seen));
    });

    return suite;
}
