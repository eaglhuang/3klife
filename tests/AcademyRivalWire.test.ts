/**
 * 同窗勁敵接線（PROG-2-11812）：期中、期末當回合結算顯示勁敵比分與台詞
 */
import { assert, TestSuite } from './TestRunner';
import { rivalResultOf } from '../assets/scripts/ui/core/AcademyFlowController';
import { settleText, type AcademySettleSummary } from '../assets/scripts/ui/core/AcademyFlowView';
import { ACADEMY_TOTAL_TURNS } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function snap(turn: number, each: number): Readonly<AcademyStateSnapshot> {
    return { currentTurn: turn, academyId: 'ACAD_YINGCHUAN', prngSeedHex: '0'.repeat(64), stats: { str: each, lea: each, int: each, pol: each, cha: each } } as unknown as AcademyStateSnapshot;
}

/** 讓第 turn 回合結束的那一步之後的快照：回合號前進；末回合不前進，改多一筆回合總分 */
function ended(turn: number, each: number): Readonly<AcademyStateSnapshot> {
    return turn >= ACADEMY_TOTAL_TURNS ? { ...snap(turn, each), turnTotalHistory: [each * 5] } : snap(turn + 1, each);
}

export function createAcademyRivalWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyRivalWire (勁敵接線 PROG-2-11812)');

    suite.test('只有期中與最後一回合才比分，其他回合沒有勁敵結果', () => {
        assert.isTrue(rivalResultOf(snap(5, 100), ended(5, 100)) === null);
        assert.equals('midterm', rivalResultOf(snap(ACADEMY_GROWTH_RULES.midtermGoal.turn, 100), ended(ACADEMY_GROWTH_RULES.midtermGoal.turn, 100))?.exam);
        assert.equals('final', rivalResultOf(snap(ACADEMY_TOTAL_TURNS, 100), ended(ACADEMY_TOTAL_TURNS, 100))?.exam);
    });

    suite.test('五維很高贏、很低輸；結果帶台詞鍵', () => {
        const t = ACADEMY_GROWTH_RULES.midtermGoal.turn;
        const win = rivalResultOf(snap(t, 100), ended(t, 500))!;
        const lose = rivalResultOf(snap(t, 100), ended(t, 10))!;
        assert.equals('win', win.outcome);
        assert.equals('lose', lose.outcome);
        assert.isTrue(win.lineKey.length > 0 && win.lineKey !== lose.lineKey);
    });

    suite.test('結算文字帶出勁敵比分與台詞；沒有勁敵時不多一行', () => {
        const t = ACADEMY_GROWTH_RULES.midtermGoal.turn;
        const rival = rivalResultOf(snap(t, 100), ended(t, 500))!;
        const base = { turn: t, gains: [], energyBefore: 50, energyAfter: 40, chronicles: [], pointsBefore: 0, pointsAfter: 0, hintsGained: [], recovered: false, crashWarning: 0 } as unknown as AcademySettleSummary;
        const withRival = settleText((k) => k, { ...base, rival });
        assert.isTrue(withRival.indexOf(rival.lineKey) >= 0, '含台詞鍵');
        assert.isTrue(withRival.indexOf('settle.rival.midterm.win') >= 0, '含比分行');
        assert.isFalse(settleText((k) => k, base).indexOf('settle.rival') >= 0);
    });

    return suite;
}
