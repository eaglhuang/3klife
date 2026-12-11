/**
 * AcademyGoddessPrayerFxAdapter 單元測試：檢視模型 → Fx 演出資料（sprint、時間軸、入帳後五維、夾限、期中扣分）。
 * 結業年由學年常數推得（兩學年制為第 2 學年），測試以 totalYears 覆寫驗證兩學年情境，另驗讀常數的預設值。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_GODDESS_PRAYER_CONFIG as CFG, computeGoddessPrayer, type AcademyGoddessPrayerInput, type AcademyGoddessPrayerResult } from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import { buildAcademyGoddessPrayerView } from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayerView';
import { ACADEMY_TOTAL_TURNS, isAcademyYearEnd } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { ACADEMY_YEAR_TURNS } from '../assets/scripts/core/systems/nurture/AcademyYear2HomeView';
import { PRAYER_SEGMENTS, PRAYER_SEGMENTS_FINAL, PRAYER_TOTAL_SEC, PRAYER_TOTAL_SEC_FINAL } from '../assets/scripts/ui/core/AcademyGoddessPrayerTimeline';
import { academyTotalYears, buildPrayerFxPlan, isFinalPrayerYear, resultForFx } from '../assets/scripts/ui/core/AcademyGoddessPrayerFxAdapter';

function input(year: number, isFinalYear?: boolean): AcademyGoddessPrayerInput {
    return {
        year,
        ...(isFinalYear === undefined ? {} : { isFinalYear }),
        stats: { str: 112, int: 168, lea: 121, pol: 134, cha: 98 },
        trainCounts: { str: 5, int: 11, lea: 6, pol: 8, cha: 2 },
        ringCounts: { str: 1, int: 6, lea: 3, pol: 4, cha: 0 },
        mood: 70,
        mentors: [{ id: 'xun-yu', bond: 85, specialty: 'int' }],
        flawlessYear: false,
    };
}

function must(r: AcademyGoddessPrayerResult | null): AcademyGoddessPrayerResult {
    if (r === null) throw new Error('expected a prayer result');
    return r;
}

export function createAcademyGoddessPrayerFxAdapterSuite(): TestSuite {
    const suite = new TestSuite('AcademyGoddessPrayerFxAdapter');

    suite.test('學年總數讀常數：總回合 ÷ 每學年回合', () => {
        assert.equals(Math.floor(ACADEMY_TOTAL_TURNS / ACADEMY_YEAR_TURNS), academyTotalYears());
        assert.equals(2, academyTotalYears(36, 18));
    });

    suite.test('兩學年常數：每學年 18 回合、共 36 回合；祈禱在第 18、36 回合共 2 次，結業年判斷讀常數', () => {
        assert.equals(18, ACADEMY_YEAR_TURNS);
        assert.equals(36, ACADEMY_TOTAL_TURNS);
        const prayerTurns: number[] = [];
        for (let t = 1; t <= ACADEMY_TOTAL_TURNS; t++) if (isAcademyYearEnd(t)) prayerTurns.push(t);
        assert.equals('18,36', prayerTurns.join(','));
        assert.equals(2, academyTotalYears());
        assert.equals(false, isFinalPrayerYear(1));
        assert.equals(true, isFinalPrayerYear(2));
    });

    suite.test('兩學年制：第 2 學年是結業年、第 1 學年不是', () => {
        assert.equals(false, isFinalPrayerYear(1, 2));
        assert.equals(true, isFinalPrayerYear(2, 2));
        assert.equals(true, isFinalPrayerYear(3, 2));
    });

    suite.test('結業年：sprint 取自修業紀錄（訓練次數、彩圈、累計），時間軸為 60 秒 10 格', () => {
        const view = buildAcademyGoddessPrayerView(must(computeGoddessPrayer(input(2, true))));
        const plan = buildPrayerFxPlan(view, { totalYears: 2, priorRingCircles: 7 });
        const trains = view.ledger.reduce((s, r) => s + r.trains, 0);
        const rings = view.ledger.reduce((s, r) => s + r.circles, 0);
        assert.equals(true, plan.isFinalYear);
        assert.equals(trains, plan.sprint!.trainCount);
        assert.equals(rings, plan.sprint!.ringCircles);
        assert.equals(rings + 7, plan.sprint!.totalRingCircles);
        assert.equals(PRAYER_TOTAL_SEC_FINAL, plan.timeline.totalSec);
        assert.equals(PRAYER_SEGMENTS_FINAL.length, plan.timeline.segments.length);
        assert.equals(plan.sprint, plan.playOptions.sprint);
    });

    suite.test('非結業年：沒有 sprint、55 秒 9 格、playOptions 為空', () => {
        const view = buildAcademyGoddessPrayerView(must(computeGoddessPrayer(input(1))));
        const plan = buildPrayerFxPlan(view, { totalYears: 2 });
        assert.equals(false, plan.isFinalYear);
        assert.equals(null, plan.sprint);
        assert.equals(PRAYER_TOTAL_SEC, plan.timeline.totalSec);
        assert.equals(PRAYER_SEGMENTS.length, plan.timeline.segments.length);
        assert.equals(undefined, plan.playOptions.sprint);
    });

    suite.test('入帳後五維、夾限、期中扣分照檢視模型帶出', () => {
        const res = must(computeGoddessPrayer(input(2, true)));
        const view = buildAcademyGoddessPrayerView(res, { midtermMissed: true });
        const plan = buildPrayerFxPlan(view, { totalYears: 2 });
        for (const row of view.settleRows) {
            assert.equals(row.after, plan.statsAfter[row.statKey]);
            assert.equals(row.clipped, plan.clipped[row.statKey]);
        }
        assert.equals(view.clippedTotal, plan.clippedTotal);
        assert.equals(view.grade.midtermPenalty, plan.midtermPenalty);
        assert.equals(true, plan.midtermPenalty > 0);
    });

    suite.test('夾限情境：clippedTotal 與各維加總一致', () => {
        const inp = input(2, true);
        inp.stats = { str: CFG.statCap, int: CFG.statCap, lea: CFG.statCap, pol: CFG.statCap, cha: CFG.statCap - 1 };
        const plan = buildPrayerFxPlan(buildAcademyGoddessPrayerView(must(computeGoddessPrayer(inp))), { totalYears: 2 });
        const sum = Object.values(plan.clipped).reduce((a, b) => a + b, 0);
        assert.equals(sum, plan.clippedTotal);
    });

    suite.test('resultForFx：依方案帶上結業年旗標，不改原物件', () => {
        const res = must(computeGoddessPrayer(input(2, false)));
        const final = resultForFx(res, { isFinalYear: true });
        const normal = resultForFx(must(computeGoddessPrayer(input(2, true))), { isFinalYear: false });
        assert.equals(true, final.isFinalYear);
        assert.equals(undefined, normal.isFinalYear);
        assert.equals(undefined, res.isFinalYear);
    });

    suite.test('不改傳入的檢視模型', () => {
        const view = buildAcademyGoddessPrayerView(must(computeGoddessPrayer(input(2, true))));
        const before = JSON.stringify(view);
        buildPrayerFxPlan(view, { totalYears: 2 });
        assert.equals(before, JSON.stringify(view));
    });

    return suite;
}
