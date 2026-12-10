// @spec-source → 學府培育心情季事件與期中達標規格書.md §4（期中達標進度，主畫面常駐顯示）
/**
 * AcademyMidtermGoalView — 主畫面常駐的期中目標進度模型（純函式，不依賴 cc）。
 *
 * 期中只考一次。回合、目標總分、未達標扣分全部讀 academy-growth-rules.json：
 *   - midtermGoal.turn（目前 12；兩學年 PR 合併後改為 18，這裡不寫死）
 *   - midtermGoal.fiveStatTotalAtLeast
 *   - rating.midtermMissDeduction
 * 本檔只做計算與狀態判定，不改引擎與期中結算。文字以 ui.academy.midterm.* 鍵回傳，由畫面端套 i18n。
 */
import { ACADEMY_GROWTH_RULES, type AcademyGrowthRules } from './AcademyGrowthRules';
import { ACADEMY_STAT_KEYS, type AcademyStats } from './AcademyTypes';

/** 趨勢推估用的最近回合數（近 3 回合的增量平均） */
export const ACADEMY_MIDTERM_TREND_WINDOW = 3;

export type AcademyMidtermGoalRules = {
    midtermGoal: Pick<AcademyGrowthRules['midtermGoal'], 'turn' | 'fiveStatTotalAtLeast'>;
    rating: Pick<AcademyGrowthRules['rating'], 'midtermMissDeduction'>;
};

export type AcademyMidtermStatusKey =
    | 'ui.academy.midterm.status.met'
    | 'ui.academy.midterm.status.onTrack'
    | 'ui.academy.midterm.status.offTrack'
    | 'ui.academy.midterm.status.noTrend'
    | 'ui.academy.midterm.status.miss';

export interface AcademyMidtermGoalInput {
    stats: AcademyStats;
    /** 目前回合（1 起算） */
    currentTurn: number;
    /**
     * 每回合結束後的五維總和紀錄，由舊到新。缺值或不足 2 筆時無法推估趨勢。
     * 快照目前沒有此欄位，接線時由呼叫端另存。
     */
    recentTotals?: readonly number[];
    /** 快照的 midtermMissed 旗標；true 表示未達標扣分已結算 */
    midtermMissed?: boolean;
}

export interface AcademyMidtermTrend {
    /** 納入推估的增量筆數（最多 ACADEMY_MIDTERM_TREND_WINDOW） */
    sampleCount: number;
    /** 平均每回合增量；無樣本時為 null */
    avgGainPerTurn: number | null;
    /** 以平均增量推估到目標回合的五維總和；無樣本時為 null */
    projectedTotal: number | null;
    /** 推估是否達門檻；無樣本時為 null */
    onTrack: boolean | null;
}

export interface AcademyMidtermGoalView {
    goalTurn: number;
    goalTotal: number;
    currentTotal: number;
    /** 距離目標總分的差額，達標為 0 */
    gap: number;
    /** 距離目標回合的剩餘回合數，已到或已過為 0 */
    remainingTurns: number;
    met: boolean;
    trend: AcademyMidtermTrend;
    /** 未達標時結業評級分會扣的點數（讀 rating.midtermMissDeduction） */
    missDeduction: number;
    /** 未達標扣分是否已經結算（對應快照 midtermMissed） */
    deductionApplied: boolean;
    /** 狀態文字鍵，畫面端以 i18n 套字 */
    statusKey: AcademyMidtermStatusKey;
}

function sumStats(stats: AcademyStats): number {
    let total = 0;
    for (const key of ACADEMY_STAT_KEYS) total += stats[key] ?? 0;
    return total;
}

/** 取最近 ACADEMY_MIDTERM_TREND_WINDOW 段增量；不足兩筆有效紀錄時回傳空陣列 */
function recentGains(totals: readonly number[] | undefined): number[] {
    if (!totals || totals.length < 2) return [];
    const gains: number[] = [];
    for (let i = 1; i < totals.length; i++) {
        const delta = totals[i] - totals[i - 1];
        if (Number.isFinite(delta)) gains.push(delta);
    }
    return gains.slice(-ACADEMY_MIDTERM_TREND_WINDOW);
}

function buildTrend(input: AcademyMidtermGoalInput, remainingTurns: number, currentTotal: number, goalTotal: number): AcademyMidtermTrend {
    const gains = recentGains(input.recentTotals);
    if (gains.length === 0) {
        return { sampleCount: 0, avgGainPerTurn: null, projectedTotal: null, onTrack: null };
    }
    const avg = gains.reduce((sum, g) => sum + g, 0) / gains.length;
    const projectedTotal = currentTotal + avg * remainingTurns;
    return {
        sampleCount: gains.length,
        avgGainPerTurn: avg,
        projectedTotal,
        onTrack: projectedTotal >= goalTotal,
    };
}

function pickStatus(met: boolean, remainingTurns: number, trend: AcademyMidtermTrend): AcademyMidtermStatusKey {
    if (met) return 'ui.academy.midterm.status.met';
    if (remainingTurns === 0) return 'ui.academy.midterm.status.miss';
    if (trend.onTrack === true) return 'ui.academy.midterm.status.onTrack';
    if (trend.onTrack === false) return 'ui.academy.midterm.status.offTrack';
    return 'ui.academy.midterm.status.noTrend';
}

/**
 * 建立期中目標進度視圖。
 * rules 預設讀 academy-growth-rules.json；測試可注入其他數值。
 */
export function buildAcademyMidtermGoalView(
    input: AcademyMidtermGoalInput,
    rules: AcademyMidtermGoalRules = ACADEMY_GROWTH_RULES,
): AcademyMidtermGoalView {
    const goalTurn = rules.midtermGoal.turn;
    const goalTotal = rules.midtermGoal.fiveStatTotalAtLeast;
    const currentTotal = sumStats(input.stats);
    const met = currentTotal >= goalTotal;
    const gap = met ? 0 : goalTotal - currentTotal;
    const remainingTurns = Math.max(0, goalTurn - input.currentTurn);
    const trend = buildTrend(input, remainingTurns, currentTotal, goalTotal);
    return {
        goalTurn,
        goalTotal,
        currentTotal,
        gap,
        remainingTurns,
        met,
        trend,
        missDeduction: rules.rating.midtermMissDeduction,
        deductionApplied: input.midtermMissed === true,
        statusKey: pickStatus(met, remainingTurns, trend),
    };
}
