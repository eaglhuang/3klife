// @spec-source → 學府第二學年目標感：每 6 回合進度回顧（12/10 總 PM 指示；建議值待 PM 校準）
/**
 * AcademyProgressReview — 學府進度回顧（純邏輯，不依賴 cc、不做畫面）。
 *
 * - shouldShowProgressReview(turn)：是否在這一回合顯示進度回顧。間隔讀 academy-progress-review.json；
 *   期中與結業回合已有自己的畫面，這裡一律回傳 false，避免重複。
 * - buildProgressReview(snapshot)：組出回顧資料（近期五維合計增量、距離下一個里程碑、預估評級、鼓勵語的 i18n 鍵）。
 *
 * 近期增量只能從 turnTotalHistory（每回合結束的五維「總和」）算出，無法拆回單一維度。
 * 舊存檔缺欄位或歷史為空時，增量為 0 並標示 hasHistory=false，不會拋錯。
 * 畫面接線（FlowController）不在此檔。
 */
import reviewJson from '../../../../resources/data/academy-progress-review.json';
import summerCampJson from '../../../../resources/data/academy-summer-camp.json';
import { ACADEMY_GROWTH_RULES } from './AcademyGrowthRules';
import { academyGradeOf, midtermMissRatingDeduction, type AcademyGrade } from './AcademyGraduation';
import { ACADEMY_STAT_KEYS, ACADEMY_TOTAL_TURNS, academyYearOf, type AcademyStateSnapshot, type AcademyStatKey } from './AcademyTypes';

const REVIEW_CONFIG = reviewJson as { intervalTurns: number; recentWindowTurns: number };

export type AcademyProgressMilestoneId = 'midterm' | 'summerCamp' | 'comingOfAge' | 'graduation';

export interface AcademyProgressMilestone {
    readonly id: AcademyProgressMilestoneId;
    readonly turn: number;
    readonly turnsLeft: number;
}

export interface AcademyProgressReview {
    readonly turn: number;
    readonly year: number;
    /** 設定的回顧視窗（回合數） */
    readonly recentWindowTurns: number;
    /** 實際有紀錄的回合數（歷史不足時小於視窗） */
    readonly coveredTurns: number;
    /** 近期五維總和增量（turnTotalHistory 的差值） */
    readonly totalGain: number;
    readonly hasHistory: boolean;
    /** 下一個里程碑；已過結業回合為 null */
    readonly nextMilestone: AcademyProgressMilestone | null;
    /** 依目前五維與期中扣分預估的評級（尚未含女神祈禱加成） */
    readonly estimatedGrade: AcademyGrade;
    /** 鼓勵語的 i18n 鍵 */
    readonly encourageKey: string;
}

/** 回顧快照所需欄位；舊存檔缺 turnTotalHistory、midtermMissed 也可傳入 */
export type AcademyProgressReviewSnapshot = Pick<AcademyStateSnapshot, 'currentTurn' | 'stats'> &
    Partial<Pick<AcademyStateSnapshot, 'turnTotalHistory' | 'midtermMissed'>>;

export const PROGRESS_REVIEW_ENCOURAGE_KEYS = {
    start: 'ui.academy.progress_review.encourage.start',
    rising: 'ui.academy.progress_review.encourage.rising',
    steady: 'ui.academy.progress_review.encourage.steady',
} as const;

/** 期中回合與結業回合不顯示回顧（各自有畫面） */
function reservedTurns(): ReadonlySet<number> {
    return new Set([ACADEMY_GROWTH_RULES.midtermGoal.turn, ACADEMY_TOTAL_TURNS]);
}

/** 這一回合是否顯示進度回顧：turn 為 intervalTurns 的正整數倍，且不是期中或結業回合 */
export function shouldShowProgressReview(turn: number): boolean {
    const interval = REVIEW_CONFIG.intervalTurns;
    if (!Number.isInteger(interval) || interval <= 0) return false;
    if (!Number.isInteger(turn) || turn <= 0 || turn > ACADEMY_TOTAL_TURNS) return false;
    if (turn % interval !== 0) return false;
    return !reservedTurns().has(turn);
}

/** 學年內的里程碑（依回合排序）；夏訓開始回合讀 academy-summer-camp.json */
function milestoneList(): ReadonlyArray<{ readonly id: AcademyProgressMilestoneId; readonly turn: number }> {
    const list: Array<{ id: AcademyProgressMilestoneId; turn: number }> = [
        { id: 'midterm', turn: ACADEMY_GROWTH_RULES.midtermGoal.turn },
        { id: 'summerCamp', turn: (summerCampJson as { startTurn: number }).startTurn },
        { id: 'comingOfAge', turn: ACADEMY_GROWTH_RULES.midtermGoal.comingOfAgeTurn },
        { id: 'graduation', turn: ACADEMY_TOTAL_TURNS },
    ];
    return list.sort((a, b) => a.turn - b.turn);
}

function safeNumber(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** 組出進度回顧資料；缺欄位或空歷史時不拋錯，增量為 0 */
export function buildProgressReview(snapshot: AcademyProgressReviewSnapshot): AcademyProgressReview {
    const turn = safeNumber(snapshot.currentTurn);
    const window = REVIEW_CONFIG.recentWindowTurns;

    const history = Array.isArray(snapshot.turnTotalHistory)
        ? snapshot.turnTotalHistory.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
        : [];
    // 視窗取最後 window+1 筆，相鄰差值合計即 window 回合的增量
    const recent = history.slice(-(window + 1));
    const coveredTurns = Math.max(0, recent.length - 1);
    const hasHistory = coveredTurns > 0;
    const totalGain = hasHistory ? recent[recent.length - 1] - recent[0] : 0;

    const next = milestoneList().find(m => m.turn > turn) ?? null;
    const nextMilestone: AcademyProgressMilestone | null = next ? { id: next.id, turn: next.turn, turnsLeft: next.turn - turn } : null;

    const stats = {} as Record<AcademyStatKey, number>;
    for (const key of ACADEMY_STAT_KEYS) stats[key] = safeNumber(snapshot.stats?.[key]);
    const estimatedGrade = academyGradeOf(stats, midtermMissRatingDeduction(snapshot.midtermMissed));

    const encourageKey = !hasHistory
        ? PROGRESS_REVIEW_ENCOURAGE_KEYS.start
        : totalGain > 0
            ? PROGRESS_REVIEW_ENCOURAGE_KEYS.rising
            : PROGRESS_REVIEW_ENCOURAGE_KEYS.steady;

    return {
        turn,
        year: academyYearOf(turn),
        recentWindowTurns: window,
        coveredTurns,
        totalGain,
        hasHistory,
        nextMilestone,
        estimatedGrade,
        encourageKey,
    };
}
