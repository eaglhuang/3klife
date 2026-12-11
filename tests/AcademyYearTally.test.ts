/**
 * AcademyYearTally.test.ts — 學年累計純函式與「先祈禱、再算評級」順序測試（12/09 使用者裁定）。
 */
import { TestSuite, assert } from './TestRunner';
import { academyGradeOf, academyRatingScore } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { computeGoddessPrayer } from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import { readYearTally, resetYearTally, settleYearEndPrayer, tallyYearRing, tallyYearTrain } from '../assets/scripts/core/systems/nurture/AcademyYearTally';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';

function snap(stats = 150): AcademyStateSnapshot {
    const { injury: _i, yearTrainByStat: _t, yearRingByStat: _r, ...legacy } = createAcademySnapshot({
        worldSeed: 'tally-test', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN,
        admissionTurn: 1, initialStats: { str: stats, lea: stats, int: stats, pol: stats, cha: stats }, controlMode: AcademyControlMode.MANUAL,
    });
    return legacy as AcademyStateSnapshot;
}

export function createAcademyYearTallySuite(): TestSuite {
    const suite = new TestSuite('AcademyYearTally (學年累計與先祈禱再評級)');

    suite.test('舊快照缺欄位：累計為空；累加不改原快照；跨季不歸零', () => {
        const s0 = snap();
        assert.equals('{}', JSON.stringify(readYearTally(s0).trainCounts));
        const s1 = tallyYearTrain(tallyYearTrain(s0, 'str'), 'str');
        const s2 = tallyYearRing(tallyYearTrain({ ...s1, seasonTrainByStat: {} }, 'int'), 'str');
        const t = readYearTally(s2);
        assert.equals(2, t.trainCounts.str);
        assert.equals(1, t.trainCounts.int);
        assert.equals(1, t.ringCounts.str);
        assert.equals(undefined, s0.yearTrainByStat);
        assert.equals(undefined, s1.yearRingByStat);
    });

    suite.test('壞值讀為空；重置後歸零', () => {
        const bad = { ...snap(), yearTrainByStat: { str: -1, lea: 1.5, int: 3 } as never, yearRingByStat: 'x' as never };
        const t = readYearTally(bad);
        assert.equals('{"int":3}', JSON.stringify(t.trainCounts));
        assert.equals('{}', JSON.stringify(t.ringCounts));
        const r = resetYearTally(tallyYearTrain(snap(), 'pol'));
        assert.equals('{}', JSON.stringify(readYearTally(r).trainCounts));
    });

    suite.test('學年末：先祈禱再評級，評級用祈禱後的五維；結業年也演', () => {
        let s = snap(150);
        for (let i = 0; i < 10; i++) s = tallyYearTrain(s, 'str');
        const out = settleYearEndPrayer(s, { year: 3, isFinalYear: true, mentors: [], mood: 60 });
        assert.isTrue(out.prayer !== null);
        assert.equals(true, out.prayer!.isFinalYear);
        assert.isTrue(out.snapshot.stats.str > s.stats.str);
        assert.equals(academyRatingScore(out.snapshot.stats), out.ratingScore);
        assert.equals(academyGradeOf(out.snapshot.stats), out.grade);
        assert.isTrue(out.ratingScore > academyRatingScore(s.stats), '祈禱後評價分高於祈禱前');
        // 與直接用整年累計算祈禱一致
        const direct = computeGoddessPrayer({ year: 3, isFinalYear: true, stats: s.stats, trainCounts: readYearTally(s).trainCounts, ringCounts: {}, mood: 60, mentors: [] });
        assert.equals(direct!.totalBurst, out.prayer!.totalBurst);
        // 同學年重進不重領
        const again = settleYearEndPrayer(out.snapshot, { year: 3, isFinalYear: true, mentors: [], mood: 60 });
        assert.equals(JSON.stringify(out.snapshot.stats), JSON.stringify(again.snapshot.stats));
    });

    return suite;
}
