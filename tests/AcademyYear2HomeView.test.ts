/**
 * AcademyYear2HomeView.test.ts — 第二年主畫面純模型：學年推算、女神祈禱狀態、夏訓入口可否、評級預告、文案 key 四語系齊全。
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildAcademyYear2HomeViewModel,
    academyYearOf,
    ACADEMY_SUMMER_CAMP_TURN,
    ACADEMY_SUMMER_CAMP_WINDOW_TURNS,
} from '../assets/scripts/core/systems/nurture/AcademyYear2HomeView';
import { academyGradeOf, academyRatingScore } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { recordSummerCampTurn, startSummerCamp, summerCampRules, summerCampStartTurn } from '../assets/scripts/core/systems/nurture/AcademySummerCamp';
import { ACADEMY_COMING_OF_AGE_TURN, ACADEMY_MIDTERM_TURN, ACADEMY_YEAR_TURNS, AcademyId, type AcademyStateSnapshot, type AcademyStats } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import type { AcademyGoddessPrayerResult } from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import zhTW from '../assets/resources/i18n/zh-TW.json';
import zhCN from '../assets/resources/i18n/zh-CN.json';
import en from '../assets/resources/i18n/en.json';
import ja from '../assets/resources/i18n/ja.json';

function fresh(stats?: Partial<AcademyStats>): AcademyStateSnapshot {
    const snap = createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 300, lea: 260, int: 420, pol: 180, cha: 90 },
    });
    if (stats) snap.stats = { ...snap.stats, ...stats };
    return snap;
}

function atTurn(turn: number, energy = 100): AcademyStateSnapshot {
    const s = fresh();
    s.currentTurn = turn;
    s.energy = energy;
    return s;
}

function fakePrayer(year: number, mainStat: AcademyGoddessPrayerResult['mainStat'], totalApplied: number): AcademyGoddessPrayerResult {
    return { year, mainStat, totalApplied } as unknown as AcademyGoddessPrayerResult;
}

const LANGS: Array<[string, Record<string, unknown>]> = [
    ['zh-TW', zhTW as Record<string, unknown>],
    ['zh-CN', zhCN as Record<string, unknown>],
    ['en', en as Record<string, unknown>],
    ['ja', ja as Record<string, unknown>],
];

export function createAcademyYear2HomeViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyYear2HomeView (第二年主畫面純模型)');

    suite.test('學年推算：第 1～18 回合為第一年，第 19～36 回合為第二年', () => {
        assert.equals(1, academyYearOf(1));
        assert.equals(1, academyYearOf(18));
        assert.equals(2, academyYearOf(19));
        assert.equals(2, academyYearOf(36));
    });

    suite.test('第二年旗標：第 20 回合為第二年；第 5 回合不是', () => {
        const y2 = buildAcademyYear2HomeViewModel(atTurn(20));
        assert.isTrue(y2.isSecondYear);
        assert.equals(2, y2.year);
        const y1 = buildAcademyYear2HomeViewModel(atTurn(5));
        assert.isFalse(y1.isSecondYear);
    });

    suite.test('女神祈禱：沒有紀錄為 none；有紀錄取最近一次的學年與主祈願，並加總補進的量', () => {
        const none = buildAcademyYear2HomeViewModel(atTurn(14));
        assert.equals('none', none.prayer.state);
        assert.isTrue(none.prayer.latestYear === null);
        const s = atTurn(14);
        s.goddessPrayer = { results: [fakePrayer(1, 'int', 30), fakePrayer(2, 'str', 12)] };
        const applied = buildAcademyYear2HomeViewModel(s);
        assert.equals('applied', applied.prayer.state);
        assert.equals(2, applied.prayer.latestYear as number);
        assert.equals('str', applied.prayer.mainStat as string);
        assert.equals(42, applied.prayer.totalApplied);
    });

    suite.test('夏訓：未到夏訓回合為 notYet 且算出剩餘回合；到了且精力足夠為 available 可點', () => {
        const before = buildAcademyYear2HomeViewModel(atTurn(15, 100));
        assert.equals('notYet', before.summer.state);
        assert.equals(ACADEMY_SUMMER_CAMP_TURN - 15, before.summer.turnsUntil);
        assert.isFalse(before.summer.enabled);
        const at = buildAcademyYear2HomeViewModel(atTurn(ACADEMY_SUMMER_CAMP_TURN, 100));
        assert.equals('available', at.summer.state);
        assert.isTrue(at.summer.enabled);
        assert.equals(0, at.summer.turnsUntil);
    });

    suite.test('夏訓：精力不足為 lowEnergy 且不可點；夏訓進行中為 active', () => {
        const low = buildAcademyYear2HomeViewModel(atTurn(ACADEMY_SUMMER_CAMP_TURN, 0));
        assert.equals('lowEnergy', low.summer.state);
        assert.isFalse(low.summer.enabled);
        const s = atTurn(ACADEMY_SUMMER_CAMP_TURN, 100);
        s.summerCamp = startSummerCamp('WEN');
        const active = buildAcademyYear2HomeViewModel(s);
        assert.equals('active', active.summer.state);
        assert.isFalse(active.summer.enabled);
    });

    suite.test('夏訓：窗口過後為 closed；窗口內最後一回合仍可判定', () => {
        const last = ACADEMY_SUMMER_CAMP_TURN + ACADEMY_SUMMER_CAMP_WINDOW_TURNS - 1;
        assert.equals('available', buildAcademyYear2HomeViewModel(atTurn(last, 100)).summer.state);
        const closed = buildAcademyYear2HomeViewModel(atTurn(last + 1, 100));
        assert.equals('closed', closed.summer.state);
        assert.isFalse(closed.summer.enabled);
    });

    suite.test('評級預告：與 academyGradeOf、academyRatingScore 一致，並給出下一評級與差距', () => {
        const s = fresh({ str: 400, lea: 400, int: 400, pol: 400, cha: 400 });
        const view = buildAcademyYear2HomeViewModel(s);
        assert.equals(academyGradeOf(s.stats), view.grade.grade);
        assert.equals(academyRatingScore(s.stats), view.grade.score);
        assert.equals(2000, view.grade.statTotal);
        if (view.grade.grade === 'S') {
            assert.isTrue(view.grade.nextGrade === null && view.grade.scoreToNext === null);
        } else {
            assert.isTrue(view.grade.nextGrade !== null && (view.grade.scoreToNext as number) >= 0);
        }
    });

    suite.test('評級預告：五維全低為 C，下一評級為 B，且差距為正', () => {
        const s = fresh({ str: 10, lea: 10, int: 10, pol: 10, cha: 10 });
        const view = buildAcademyYear2HomeViewModel(s);
        assert.equals('C', view.grade.grade);
        assert.equals('B', view.grade.nextGrade as string);
        assert.isTrue((view.grade.scoreToNext as number) > 0);
    });

    suite.test('夏訓起點由 JSON startTurn 讀取（預設 19），常數與 JSON 一致', () => {
        assert.equals(19, summerCampStartTurn());
        assert.equals(summerCampStartTurn(), ACADEMY_SUMMER_CAMP_TURN);
        assert.equals(19, summerCampRules().startTurn);
    });

    suite.test('夏訓起點與期中（第 18 回合）、學年末祈禱回合不同回合，且四回合連練不跨到第 18 或第 36 回合', () => {
        const start = summerCampStartTurn();
        const turns = summerCampRules().turns;
        assert.isTrue(start !== ACADEMY_MIDTERM_TURN);
        assert.isTrue(start !== ACADEMY_YEAR_TURNS);
        assert.isTrue(start !== ACADEMY_YEAR_TURNS * 2);
        for (let t = start; t < start + turns; t++) {
            assert.isTrue(t !== ACADEMY_MIDTERM_TURN && t !== ACADEMY_YEAR_TURNS && t !== ACADEMY_YEAR_TURNS * 2, `連練回合 ${t} 撞到期中或祈禱`);
        }
    });

    suite.test('夏訓紅燈：第 18 回合尚未開放，第 19 回合開放可開始', () => {
        const t18 = buildAcademyYear2HomeViewModel(atTurn(18, 100));
        assert.equals('notYet', t18.summer.state);
        assert.equals(1, t18.summer.turnsUntil);
        assert.isFalse(t18.summer.enabled);
        const t19 = buildAcademyYear2HomeViewModel(atTurn(19, 100));
        assert.equals('available', t19.summer.state);
        assert.isTrue(t19.summer.enabled);
    });

    suite.test('夏訓紅燈：第 22 回合仍在夏訓中（連練第 4 回合），第 23 回合夏訓已結束、回到一般訓練（不顯示進行中）', () => {
        const turns = summerCampRules().turns;
        const s22 = atTurn(22, 100);
        s22.summerCamp = startSummerCamp('WEN');
        for (let i = 0; i < turns - 1; i++) s22.summerCamp = recordSummerCampTurn(s22.summerCamp);
        assert.equals(turns - 1, s22.summerCamp.turnsDone);
        assert.equals('active', buildAcademyYear2HomeViewModel(s22).summer.state);

        const s23 = atTurn(23, 100);
        s23.summerCamp = recordSummerCampTurn(s22.summerCamp);
        assert.equals(turns, s23.summerCamp.turnsDone);
        const v23 = buildAcademyYear2HomeViewModel(s23);
        assert.equals('closed', v23.summer.state);
        assert.isFalse(v23.summer.enabled);
    });

    suite.test('夏訓紅燈：第 19 回合尚未開始夏訓時為 available，而非 active', () => {
        const t19 = buildAcademyYear2HomeViewModel(atTurn(19, 100));
        assert.notEquals('active', t19.summer.state);
    });

    suite.test('夏訓窗口：最後可開始回合＝弱冠回合減夏訓回合數，練完前不跨過弱冠（27 − 4 = 23），第 24 回合起收起', () => {
        const lastStart = ACADEMY_COMING_OF_AGE_TURN - summerCampRules().turns;
        assert.isTrue(lastStart + summerCampRules().turns <= ACADEMY_COMING_OF_AGE_TURN, '最後一回合練完不得晚於弱冠回合');
        assert.equals(lastStart, ACADEMY_SUMMER_CAMP_TURN + ACADEMY_SUMMER_CAMP_WINDOW_TURNS - 1, '窗口終點讀弱冠與夏訓回合數推算');
        assert.equals('available', buildAcademyYear2HomeViewModel(atTurn(lastStart, 100)).summer.state);
        assert.equals('closed', buildAcademyYear2HomeViewModel(atTurn(lastStart + 1, 100)).summer.state);
    });

    suite.test('學年規則 JSON 與核心常數一致：midtermGoal.turn＝ACADEMY_MIDTERM_TURN，midtermGoal.comingOfAgeTurn＝ACADEMY_COMING_OF_AGE_TURN', () => {
        assert.equals(ACADEMY_MIDTERM_TURN, ACADEMY_GROWTH_RULES.midtermGoal.turn);
        assert.equals(ACADEMY_COMING_OF_AGE_TURN, ACADEMY_GROWTH_RULES.midtermGoal.comingOfAgeTurn);
    });

    suite.test('文案 key 在 zh-TW、zh-CN、en、ja 四語系都有值', () => {
        const keys = [
            'ui.academy.year2.title',
            'ui.academy.year2.prayer.none',
            'ui.academy.year2.prayer.applied',
            'ui.academy.year2.summer.notYet',
            'ui.academy.year2.summer.available',
            'ui.academy.year2.summer.lowEnergy',
            'ui.academy.year2.summer.active',
            'ui.academy.year2.summer.closed',
            'ui.academy.year2.grade.summary',
        ];
        for (const [lang, table] of LANGS) {
            for (const k of keys) {
                assert.isTrue(typeof table[k] === 'string' && (table[k] as string).length > 0, `${lang} 缺 ${k}`);
            }
        }
    });

    return suite;
}
