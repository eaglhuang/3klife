/**
 * AcademyV66Switch.test.ts — 學府 v66 總開關（?academyV66=1，預設關，總PM 裁定）：
 * 關閉時評級與期中門檻與現行一致（S641／A609／B574、期中 600）；開啟時評級 S683／A647／B607、期中 680；
 * 受傷依練習前精力由同一開關一併開啟（舊網址 ?academyInjuryEnergy=1 仍可用）。
 * 開關是模組內的可變物件，每案結束都還原。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_STAT_KEYS, type AcademyStats } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import {
    ACADEMY_GROWTH_RULES,
    ACADEMY_V66,
    ACADEMY_V66_URL_PARAM,
    academyMidtermGoalTotal,
    isAcademyV66UrlOn,
    midtermGoalMet,
} from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import {
    ACADEMY_GRADE_SCORE_MIN,
    academyGradeOf,
    academyRatingScore,
    type AcademyGrade,
} from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import {
    ACADEMY_INJURY_ENERGY,
    injuryBaseTriggerPctOf,
    injuryEnergyOn,
} from '../assets/scripts/core/systems/nurture/AcademyInjury';
import { buildAcademyMidtermGoalView } from '../assets/scripts/core/systems/nurture/AcademyMidtermGoalView';

/** 舊門檻（開關關閉必須維持）：與 JSON 無關，直接寫死以便比對 */
const LEGACY = { S: 641, A: 609, B: 574 } as const;
/** v66 新門檻 */
const NEW = { S: 683, A: 647, B: 607 } as const;

/** 在 v66 開關與舊受傷獨立開關指定值下執行 fn，結束後還原原值 */
function withSwitches(v66: boolean, legacyInjury: boolean, fn: () => void): void {
    const prevV66 = ACADEMY_V66.enabled;
    const prevLegacy = ACADEMY_INJURY_ENERGY.enabled;
    ACADEMY_V66.enabled = v66;
    ACADEMY_INJURY_ENERGY.enabled = legacyInjury;
    try {
        fn();
    } finally {
        ACADEMY_V66.enabled = prevV66;
        ACADEMY_INJURY_ENERGY.enabled = prevLegacy;
    }
}

/** 把 total 平均分到五維（餘數給前面的維），每維 ≥ 0 */
function partsOf(total: number, n: number): number[] {
    const base = Math.floor(total / n);
    const rem = total % n;
    return Array.from({ length: n }, (_, i) => base + (i < rem ? 1 : 0));
}

/** 五維總和恰為 total（期中判定只看總和） */
function statsWithTotal(total: number): AcademyStats {
    const stats = {} as AcademyStats;
    partsOf(total, ACADEMY_STAT_KEYS.length).forEach((v, i) => { stats[ACADEMY_STAT_KEYS[i]] = v; });
    return stats;
}

/**
 * 造一組五維，使無扣分時 academyRatingScore 恰為 score（0～875）。
 * score ≤ 500：每維 2k 分（floor(v/2)＝k）；score > 500：每維 200 起、每 4 點超出 1 分。
 */
function statsForScore(score: number): AcademyStats {
    const stats = {} as AcademyStats;
    if (score <= 500) {
        partsOf(score, ACADEMY_STAT_KEYS.length).forEach((k, i) => { stats[ACADEMY_STAT_KEYS[i]] = 2 * k; });
    } else {
        partsOf(score - 500, ACADEMY_STAT_KEYS.length).forEach((e, i) => { stats[ACADEMY_STAT_KEYS[i]] = 200 + 4 * e; });
    }
    return stats;
}

/** 依給定門檻套用的評級（與 academyGradeOf 同邏輯，門檻寫死比對用） */
function gradeByThresholds(score: number, t: { S: number; A: number; B: number }): AcademyGrade {
    if (score >= t.S) return 'S';
    if (score >= t.A) return 'A';
    if (score >= t.B) return 'B';
    return 'C';
}

export function createAcademyV66SwitchSuite(): TestSuite {
    const suite = new TestSuite('AcademyV66Switch');

    suite.test('statsForScore 造出的五維分數與目標相符（測試樁自檢）', () => {
        for (const s of [0, 1, 300, 500, 573, 641, 683, 875]) {
            assert.equals(s, academyRatingScore(statsForScore(s)), `造分 ${s} 應精確`);
        }
    });

    suite.test('URL 開關：?academyV66=1 才開，其餘值與缺值一律關', () => {
        assert.equals('academyV66', ACADEMY_V66_URL_PARAM, '參數名');
        assert.isTrue(isAcademyV66UrlOn('?academyV66=1'), '=1 開');
        assert.isTrue(isAcademyV66UrlOn('?x=2&academyV66=1'), '多參數中 =1 開');
        assert.isFalse(isAcademyV66UrlOn('?academyV66=0'), '=0 關');
        assert.isFalse(isAcademyV66UrlOn('?academyV66='), '空值關');
        assert.isFalse(isAcademyV66UrlOn('?academyV66'), '缺值關');
        assert.isFalse(isAcademyV66UrlOn('?academyInjuryEnergy=1'), '舊受傷網址不會開 v66');
        assert.isFalse(isAcademyV66UrlOn(''), '沒有查詢字串關');
        assert.isFalse(isAcademyV66UrlOn(null), 'null 關');
    });

    suite.test('JSON 數值：舊門檻與 v66 新門檻都在 academy-growth-rules.json', () => {
        assert.equals(600, ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast, '舊期中 600');
        assert.equals(680, ACADEMY_GROWTH_RULES.v66.midtermFiveStatTotalAtLeast, 'v66 期中 680');
        assert.equals(LEGACY.S, ACADEMY_GROWTH_RULES.rating.thresholds.S, '舊 S');
        assert.equals(LEGACY.A, ACADEMY_GROWTH_RULES.rating.thresholds.A, '舊 A');
        assert.equals(LEGACY.B, ACADEMY_GROWTH_RULES.rating.thresholds.B, '舊 B');
        assert.equals(NEW.S, ACADEMY_GROWTH_RULES.v66.ratingThresholds.S, 'v66 S');
        assert.equals(NEW.A, ACADEMY_GROWTH_RULES.v66.ratingThresholds.A, 'v66 A');
        assert.equals(NEW.B, ACADEMY_GROWTH_RULES.v66.ratingThresholds.B, 'v66 B');
    });

    suite.test('開關關閉時評級與現行一樣：0～875 每一分都是 S641／A609／B574', () => {
        withSwitches(false, false, () => {
            assert.equals(LEGACY.S, ACADEMY_GRADE_SCORE_MIN.S, '門檻 S 讀到舊值');
            assert.equals(LEGACY.A, ACADEMY_GRADE_SCORE_MIN.A, '門檻 A 讀到舊值');
            assert.equals(LEGACY.B, ACADEMY_GRADE_SCORE_MIN.B, '門檻 B 讀到舊值');
            for (let s = 0; s <= 875; s++) {
                assert.equals(gradeByThresholds(s, LEGACY), academyGradeOf(statsForScore(s)), `分數 ${s} 評級應與現行相同`);
            }
            assert.equals('S', academyGradeOf(statsForScore(641)), '641 為 S');
            assert.equals('A', academyGradeOf(statsForScore(640)), '640 為 A');
            assert.equals('A', academyGradeOf(statsForScore(609)), '609 為 A');
            assert.equals('B', academyGradeOf(statsForScore(608)), '608 為 B');
            assert.equals('B', academyGradeOf(statsForScore(574)), '574 為 B');
            assert.equals('C', academyGradeOf(statsForScore(573)), '573 為 C');
        });
    });

    suite.test('開關開啟時評級用新門檻：S683／A647／B607', () => {
        withSwitches(true, false, () => {
            assert.equals(NEW.S, ACADEMY_GRADE_SCORE_MIN.S, '門檻 S 讀到新值');
            assert.equals(NEW.A, ACADEMY_GRADE_SCORE_MIN.A, '門檻 A 讀到新值');
            assert.equals(NEW.B, ACADEMY_GRADE_SCORE_MIN.B, '門檻 B 讀到新值');
            for (let s = 0; s <= 875; s++) {
                assert.equals(gradeByThresholds(s, NEW), academyGradeOf(statsForScore(s)), `分數 ${s} 評級應用新門檻`);
            }
            assert.equals('S', academyGradeOf(statsForScore(683)), '683 為 S');
            assert.equals('A', academyGradeOf(statsForScore(682)), '682 為 A');
            assert.equals('A', academyGradeOf(statsForScore(647)), '647 為 A');
            assert.equals('B', academyGradeOf(statsForScore(646)), '646 為 B');
            assert.equals('B', academyGradeOf(statsForScore(607)), '607 為 B');
            assert.equals('C', academyGradeOf(statsForScore(606)), '606 為 C');
            // 期中未達標扣 30 分：671－30＝641，開啟後落在 B（新門檻 A 為 647）
            assert.equals('B', academyGradeOf(statsForScore(671), 30), '扣分後以新門檻判');
        });
    });

    suite.test('期中門檻：開關關閉為 600、開啟為 680', () => {
        withSwitches(false, false, () => {
            assert.equals(600, academyMidtermGoalTotal(), '關閉讀 600');
            assert.isFalse(midtermGoalMet(statsWithTotal(599)), '關閉 599 未達標');
            assert.isTrue(midtermGoalMet(statsWithTotal(600)), '關閉 600 達標');
        });
        withSwitches(true, false, () => {
            assert.equals(680, academyMidtermGoalTotal(), '開啟讀 680');
            assert.isFalse(midtermGoalMet(statsWithTotal(679)), '開啟 679 未達標');
            assert.isTrue(midtermGoalMet(statsWithTotal(680)), '開啟 680 達標');
        });
    });

    suite.test('主畫面期中進度（預設規則）跟開關：關閉 600、開啟 680', () => {
        withSwitches(false, false, () => {
            const view = buildAcademyMidtermGoalView({ stats: statsWithTotal(600), currentTurn: 1 });
            assert.equals(600, view.goalTotal, '關閉目標 600');
            assert.isTrue(view.met, '關閉 600 達標');
        });
        withSwitches(true, false, () => {
            const view = buildAcademyMidtermGoalView({ stats: statsWithTotal(600), currentTurn: 1 });
            assert.equals(680, view.goalTotal, '開啟目標 680');
            assert.isFalse(view.met, '開啟 600 未達標');
            assert.equals(80, view.gap, '差距 80');
        });
    });

    suite.test('受傷依精力由 v66 一併開啟；舊網址開關仍可單獨開', () => {
        withSwitches(false, false, () => {
            assert.isFalse(injuryEnergyOn(), '兩者皆關');
            assert.equals(8, injuryBaseTriggerPctOf(19), '關閉時精力 19 仍為 8%');
        });
        withSwitches(true, false, () => {
            assert.isTrue(injuryEnergyOn(), 'v66 開即開受傷依精力');
            assert.equals(25, injuryBaseTriggerPctOf(19), 'v66 開時精力 19 為 25%');
        });
        withSwitches(false, true, () => {
            assert.isTrue(injuryEnergyOn(), '舊網址開關仍有效');
        });
    });

    return suite;
}
