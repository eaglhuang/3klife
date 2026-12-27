/** 潁川勁敵定案值與修業說明的專精提示（1227-a）。數值來源：cloud/A-sim 報告 26。 */
import { assert, TestSuite } from './TestRunner';
import { rivalScoreAtRound, rivalStatsAtRound } from '../assets/scripts/core/systems/nurture/AcademyRival';
import { sessionHelpModel } from '../assets/scripts/ui/coreux/AcademySessionHelp';

export function createAcademyRivalFinal1227Suite(): TestSuite {
    const suite = new TestSuite('潁川勁敵定案值');

    suite.test('期中 1009、期末 1526', () => {
        assert.equals(1009, rivalScoreAtRound('ACAD_YINGCHUAN', 18, 'midterm'));
        assert.equals(1526, rivalScoreAtRound('ACAD_YINGCHUAN', 36, 'final'));
    });

    suite.test('單項上限放寬到 450：期末智不再被 150 截住', () => {
        assert.equals(445, rivalStatsAtRound('ACAD_YINGCHUAN', 36)!.int);
    });

    suite.test('其他四校：上限維持 150，每回合五維與改前相同', () => {
        // 改前的曲線（base, perRound）依序 str／lea／int／pol／cha
        const before: Record<string, number[][]> = {
            ACAD_YOUZHOU: [[70, 2.4], [62, 2], [42, 1], [40, 0.9], [52, 1.4]],
            ACAD_JIANGDONG: [[55, 1.6], [60, 1.9], [62, 2], [50, 1.4], [58, 1.8]],
            ACAD_LUOYANG: [[48, 1.3], [50, 1.4], [55, 1.7], [68, 2.4], [66, 2.2]],
            ACAD_LONGZHONG: [[44, 1.1], [58, 1.8], [78, 2.9], [64, 2.1], [48, 1.3]],
        };
        const keys = ['str', 'lea', 'int', 'pol', 'cha'] as const;
        assert.equals(4, Object.keys(before).length);
        for (const [school, curves] of Object.entries(before)) {
            for (let round = 0; round <= 48; round++) {
                const stats = rivalStatsAtRound(school, round)!;
                keys.forEach((k, i) => assert.equals(Math.min(150, Math.round(curves[i][0] + curves[i][1] * round)), stats[k], `${school} ${k} ${round}`));
            }
        }
    });

    suite.test('修業說明第一行是專精提示；主表未併入時用繁中', () => {
        const body = sessionHelpModel((k) => k, true).body;
        assert.equals('勁敵比試看五維總分：專精幾科通常比平均練有利。', body.split('\n')[0]);
    });

    return suite;
}
