/** 屆次傳承接線：旗標關不動、開啟只加心情與教官羈絆、不給免費券、壞存檔不拋錯 */
import { assert, TestSuite } from './TestRunner';
import { applyLastGraduateToSnapshot, ACADEMY_COHORT_CARRYOVER_CONFIG, type AcademyCohortCarryoverConfig } from '../assets/scripts/core/systems/nurture/AcademyCohortCarryover';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

function fresh() {
    return createAcademySnapshot({
        worldSeed: 'cc', clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
}
const on: AcademyCohortCarryoverConfig = { ...ACADEMY_COHORT_CARRYOVER_CONFIG, enabled: true };
const last = { titleId: 't', grade: 'A', mentorGratitudeLevel: 2, topMentorId: 'm1' };

export function createAcademyCohortCarryoverWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyCohortCarryoverWire');
    suite.test('預設旗標關：回同一個快照', () => {
        const s = fresh();
        assert.isTrue(applyLastGraduateToSnapshot(s, last) === s);
    });
    suite.test('旗標開：心情加成、教官羈絆加成', () => {
        const s = fresh();
        const out = applyLastGraduateToSnapshot(s, last, on);
        assert.isTrue(out !== s && (out.mood ?? 0) >= (s.mood ?? 0));
        assert.equals(out.schoolMentorBond?.m1, 10);
        assert.isTrue(s.schoolMentorBond?.m1 === undefined);
    });
    suite.test('S 評級只換羈絆，不產生任何免費券欄位', () => {
        const out = applyLastGraduateToSnapshot(fresh(), { ...last, grade: 'S' }, on);
        assert.isFalse('freeBuyTickets' in out);
    });
    suite.test('沒有上一屆或壞存檔：原樣', () => {
        const s = fresh();
        assert.isTrue(applyLastGraduateToSnapshot(s, null, on) === s);
        assert.isTrue(applyLastGraduateToSnapshot(s, { grade: 5 }, on) === s);
        assert.isTrue(applyLastGraduateToSnapshot(s, 'x', on) === s);
    });
    return suite;
}
