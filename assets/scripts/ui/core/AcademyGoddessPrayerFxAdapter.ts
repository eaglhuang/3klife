// @spec-source → 女神祈禱分鏡逐格表（69b）；12/10 兩學年制裁定（結業年＝最後一學年，學年長度讀常數）
/**
 * AcademyGoddessPrayerFxAdapter — 把 buildAcademyGoddessPrayerView 的結果轉成 AcademyGoddessPrayerFx.play 需要的資料（純函式，不依賴 cc）。
 *
 * 只讀檢視模型與常數，不重算祈禱數值：
 *   - 結業年（isFinalYear）＝ view.year 已達學年總數；學年總數＝ACADEMY_TOTAL_TURNS ÷ ACADEMY_YEAR_TURNS（兩學年制為 2），不寫死。
 *   - sprint＝1b「最後衝刺」格的三個數字（訓練次數、本年彩圈、累計彩圈）；非結業年為 null。
 *   - 其餘（入帳後五維、被總量夾掉的量、期中扣分）一併整理，給結算格與主畫面接線使用。
 * 接點（由呼叫端負責，本檔不接）：FlowView／Controller 取得結果後呼叫 buildPrayerFxPlan，再把 resultForFx 與 playOptions 交給 AcademyGoddessPrayerFx.play。
 */
import type { AcademyGoddessPrayerView } from '../../core/systems/nurture/AcademyGoddessPrayerView';
import type { AcademyGoddessPrayerResult } from '../../core/systems/nurture/AcademyGoddessPrayer';
import { ACADEMY_TOTAL_TURNS, type AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import { ACADEMY_YEAR_TURNS } from '../../core/systems/nurture/AcademyYear2HomeView';
import { segmentsFor, totalSecFor, type PrayerSprintData } from './AcademyGoddessPrayerTimeline';

/** 學年總數（由總回合數與每學年回合數推得；兩學年制＝2） */
export function academyTotalYears(totalTurns: number = ACADEMY_TOTAL_TURNS, yearTurns: number = ACADEMY_YEAR_TURNS): number {
    return Math.max(1, Math.floor(totalTurns / Math.max(1, yearTurns)));
}

/** 第 year 學年是否為結業年（最後一學年） */
export function isFinalPrayerYear(year: number, totalYears: number = academyTotalYears()): boolean {
    return year >= totalYears;
}

export interface PrayerFxPlanOptions {
    /** 前幾學年已累計的彩圈圈數（累計彩圈 = 此值 + 本年彩圈）；沒給視為 0 */
    priorRingCircles?: number;
    /** 測試或校準用：覆寫學年總數 */
    totalYears?: number;
}

export interface PrayerFxPlan {
    year: number;
    isFinalYear: boolean;
    /** 1b 最後衝刺格資料；非結業年為 null（Fx 不會演該格） */
    sprint: PrayerSprintData | null;
    /** 時間軸參數：版本、總長（秒）、分段 */
    timeline: { final: boolean; totalSec: number; segments: readonly { id: string; start: number; end: number }[] };
    /** 入帳後五維（總量夾限後） */
    statsAfter: Record<AcademyStatKey, number>;
    /** 各維被總量夾限夾掉的量，與合計 */
    clipped: Record<AcademyStatKey, number>;
    clippedTotal: number;
    /** 期中未達標扣分（RatingScore 尺度）；未扣為 0 */
    midtermPenalty: number;
    /** 傳給 Fx.play 的選項片段 */
    playOptions: { sprint?: PrayerSprintData };
}

function emptyStats(): Record<AcademyStatKey, number> {
    return { str: 0, lea: 0, int: 0, pol: 0, cha: 0 };
}

/** 把檢視模型轉成演出所需資料；不改傳入物件 */
export function buildPrayerFxPlan(view: AcademyGoddessPrayerView, options: PrayerFxPlanOptions = {}): PrayerFxPlan {
    const isFinalYear = isFinalPrayerYear(view.year, options.totalYears ?? academyTotalYears());
    const trainCount = view.ledger.reduce((s, r) => s + r.trains, 0);
    const ringCircles = view.ledger.reduce((s, r) => s + r.circles, 0);
    const sprint: PrayerSprintData | null = isFinalYear
        ? { trainCount, ringCircles, totalRingCircles: Math.max(0, options.priorRingCircles ?? 0) + ringCircles }
        : null;
    const statsAfter = emptyStats();
    const clipped = emptyStats();
    for (const r of view.settleRows) {
        statsAfter[r.statKey] = r.after;
        clipped[r.statKey] = r.clipped;
    }
    return {
        year: view.year,
        isFinalYear,
        sprint,
        timeline: { final: isFinalYear, totalSec: totalSecFor(isFinalYear), segments: segmentsFor(isFinalYear) },
        statsAfter,
        clipped,
        clippedTotal: view.clippedTotal,
        midtermPenalty: view.grade.midtermPenalty,
        playOptions: sprint ? { sprint } : {},
    };
}

/** Fx 以 result.isFinalYear 決定演哪個版本；回傳帶上結業年旗標的副本（不改原物件） */
export function resultForFx(result: AcademyGoddessPrayerResult, plan: Pick<PrayerFxPlan, 'isFinalYear'>): AcademyGoddessPrayerResult {
    const { isFinalYear: _old, ...rest } = result;
    return plan.isFinalYear ? { ...rest, isFinalYear: true } : { ...rest };
}
