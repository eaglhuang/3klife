/**
 * AcademyHouseLearningWire.test.ts — 家學點數掛在武將身上，結業時累積（PROG-2-11901 接線）
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { applyAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { houseLearningLevel, readHouseLearningState } from '../assets/scripts/core/systems/nurture/AcademyHouseLearning';

const CHILD = { id: 'child-a', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30 } as unknown as GeneralConfig;

function snap(statEach: number): AcademyStateSnapshot {
    return {
        graduated: true, childId: 'child-a', academyId: 'ACAD_YINGCHUAN',
        stats: { str: statEach, lea: statEach, int: statEach, pol: statEach, cha: statEach },
        learnedTactics: [], learnedTraits: [],
    } as unknown as AcademyStateSnapshot;
}

export function createAcademyHouseLearningWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyHouseLearningWire (家學點數接結業)');

    suite.test('舊檔武將沒有家學欄位：第一次結業得到點數與一屆歷史', () => {
        const r = applyAcademyGraduation(CHILD, snap(200));
        assert.isTrue((r.general.houseLearning?.points ?? 0) > 0, '寫進武將身上');
        assert.equals(1, r.general.houseLearning!.graduations);
        assert.equals(1, r.general.academyGraduateHistory!.length);
        assert.equals('ACAD_YINGCHUAN', r.general.academyGraduateHistory![0].academyId);
        assert.equals(r.houseLearning!.gain, r.general.houseLearning!.points);
        assert.equals(0, r.houseLearning!.levelBefore);
    });

    suite.test('不同種子的再入學結業會再累積且遞減；同種子重入不重複加', () => {
        const withSeed = (seed: string) => ({ ...snap(200), inheritSeedHex: seed }) as unknown as AcademyStateSnapshot;
        const first = applyAcademyGraduation(CHILD, withSeed('a'.repeat(64)));
        const again = applyAcademyGraduation(first.general, withSeed('a'.repeat(64)));
        assert.equals(first.general.houseLearning!.points, again.general.houseLearning!.points, '同種子重入不重複加');
        const second = applyAcademyGraduation(first.general, withSeed('b'.repeat(64)));
        const gain1 = first.houseLearning!.gain;
        const gain2 = second.houseLearning!.gain;
        assert.isTrue(gain2 > 0 && gain2 < gain1, '第二屆有得分但遞減');
        assert.equals(2, second.general.houseLearning!.graduations);
        assert.equals(2, second.general.academyGraduateHistory!.length);
    });

    suite.test('歷史紀錄的 mentorBonds 帶入名冊教官羈絆（不再永遠是空物件）', () => {
        const withMentor = {
            ...snap(200),
            gimmickStatePayload: { mentors: [{ generalId: 'mentor-a', name: '甲', bond: 60 }] },
        } as unknown as AcademyStateSnapshot;
        const r = applyAcademyGraduation(CHILD, withMentor);
        const bonds = r.general.academyGraduateHistory![0].mentorBonds;
        assert.equals(60, bonds['mentor-a']);
    });

    suite.test('存檔往返：JSON 序列化後讀回一致，壞資料讀成零級', () => {
        const r = applyAcademyGraduation(CHILD, snap(200));
        const back = JSON.parse(JSON.stringify(r.general)) as GeneralConfig;
        assert.equals(r.general.houseLearning!.points, readHouseLearningState(back.houseLearning).points);
        assert.equals(0, readHouseLearningState('壞掉').points);
    });

    return suite;
}
