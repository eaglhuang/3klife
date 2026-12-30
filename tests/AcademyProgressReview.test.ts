/**
 * AcademyProgressReview.test.ts — 學府進度回顧（每 6 回合一次）純邏輯測試（PROG-2-11579）。
 */
import { TestSuite, assert } from './TestRunner';
import { buildProgressReview, shouldShowProgressReview } from '../assets/scripts/core/systems/nurture/AcademyProgressReview';
import { academyGradeOf, midtermMissRatingDeduction } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function snap(currentTurn: number, patch: Record<string, unknown> = {}): AcademyStateSnapshot {
    return {
        currentTurn,
        stats: { str: 60, lea: 60, int: 60, pol: 60, cha: 60 },
        turnTotalHistory: [],
        ...patch,
    } as unknown as AcademyStateSnapshot;
}

export function createAcademyProgressReviewSuite(): TestSuite {
    const suite = new TestSuite('AcademyProgressReview (學府進度回顧)');

    suite.test('shouldShowProgressReview：第 6、12、24、30 回合為 true，其餘為 false', () => {
        const expected = new Set([6, 12, 24, 30]);
        for (let t = 1; t <= 36; t++) {
            assert.equals(expected.has(t), shouldShowProgressReview(t), `第 ${t} 回合`);
        }
    });

    suite.test('shouldShowProgressReview：期中（18）與結業（36）回合不重複顯示', () => {
        assert.isFalse(shouldShowProgressReview(18), '期中回合');
        assert.isFalse(shouldShowProgressReview(36), '結業回合');
    });

    suite.test('shouldShowProgressReview：超出範圍與非整數回合為 false', () => {
        assert.isFalse(shouldShowProgressReview(0));
        assert.isFalse(shouldShowProgressReview(-6));
        assert.isFalse(shouldShowProgressReview(42));
        assert.isFalse(shouldShowProgressReview(6.5));
    });

    suite.test('buildProgressReview：空的 turnTotalHistory 不報錯，增量為 0 且標示無紀錄', () => {
        const r = buildProgressReview(snap(6, { turnTotalHistory: [] }));
        assert.equals(0, r.totalGain);
        assert.equals(0, r.coveredTurns);
        assert.isFalse(r.hasHistory);
        assert.equals('ui.academy.progress_review.encourage.start', r.encourageKey);
    });

    suite.test('buildProgressReview：舊存檔（缺 turnTotalHistory、缺 midtermMissed）不報錯', () => {
        const legacy = { currentTurn: 12, stats: { str: 80, lea: 70, int: 90, pol: 50, cha: 60 } } as unknown as AcademyStateSnapshot;
        const r = buildProgressReview(legacy);
        assert.equals(0, r.totalGain);
        assert.isFalse(r.hasHistory);
        assert.equals(academyGradeOf(legacy.stats), r.estimatedGrade);
    });

    suite.test('buildProgressReview：近 6 回合增量取自 turnTotalHistory（最新在尾端）', () => {
        const history = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
        const r = buildProgressReview(snap(12, { turnTotalHistory: history }));
        // 只看最近 6 回合：視窗為最後 7 筆（40…100），增量 100 - 40 = 60
        assert.equals(60, r.totalGain);
        assert.equals(6, r.coveredTurns);
        assert.isTrue(r.hasHistory);
        assert.equals('ui.academy.progress_review.encourage.rising', r.encourageKey);
    });

    suite.test('buildProgressReview：歷史不足 6 回合時只計實際回合數', () => {
        const r = buildProgressReview(snap(3, { turnTotalHistory: [100, 110, 125] }));
        assert.equals(25, r.totalGain);
        assert.equals(2, r.coveredTurns);
    });

    suite.test('buildProgressReview：增量為 0 時鼓勵語為持平版本', () => {
        const r = buildProgressReview(snap(12, { turnTotalHistory: [50, 50, 50] }));
        assert.equals(0, r.totalGain);
        assert.equals('ui.academy.progress_review.encourage.steady', r.encourageKey);
    });

    suite.test('buildProgressReview：離下一個里程碑的回合數（期中 18、夏訓 19、弱冠 27、結業 36）', () => {
        assert.equals('midterm', buildProgressReview(snap(6)).nextMilestone?.id);
        assert.equals(12, buildProgressReview(snap(6)).nextMilestone?.turnsLeft);
        assert.equals('midterm', buildProgressReview(snap(12)).nextMilestone?.id);
        assert.equals(6, buildProgressReview(snap(12)).nextMilestone?.turnsLeft);
        assert.equals('comingOfAge', buildProgressReview(snap(24)).nextMilestone?.id);
        assert.equals(3, buildProgressReview(snap(24)).nextMilestone?.turnsLeft);
        assert.equals('graduation', buildProgressReview(snap(30)).nextMilestone?.id);
        assert.equals(6, buildProgressReview(snap(30)).nextMilestone?.turnsLeft);
    });

    suite.test('buildProgressReview：期中回合之後下一個里程碑是夏訓（19）', () => {
        const next = buildProgressReview(snap(18)).nextMilestone;
        assert.equals('summerCamp', next?.id);
        assert.equals(1, next?.turnsLeft);
    });

    suite.test('buildProgressReview：已到結業後沒有下一個里程碑', () => {
        assert.equals(null, buildProgressReview(snap(36)).nextMilestone);
    });

    suite.test('buildProgressReview：目前評級預估與 academyGradeOf 一致（含期中未達標扣分）', () => {
        const stats = { str: 150, lea: 150, int: 150, pol: 150, cha: 150 };
        const missed = buildProgressReview(snap(12, { stats, midtermMissed: true }));
        assert.equals(academyGradeOf(stats, midtermMissRatingDeduction(true)), missed.estimatedGrade);
        const clean = buildProgressReview(snap(12, { stats, midtermMissed: false }));
        assert.equals(academyGradeOf(stats, midtermMissRatingDeduction(false)), clean.estimatedGrade);
    });

    suite.test('buildProgressReview：回傳回合與學年', () => {
        const r = buildProgressReview(snap(24));
        assert.equals(24, r.turn);
        assert.equals(2, r.year);
    });

    return suite;
}
