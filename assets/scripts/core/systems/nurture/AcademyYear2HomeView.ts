// @spec-source → 第二年主畫面畫面稿 70-year2-home（academy-flow-1209）；女神祈禱 AcademyGoddessPrayer；夏訓 AcademySummerCamp；評級 AcademyGraduation
/**
 * AcademyYear2HomeView — 第二年主畫面的純資料模型（純邏輯，不依賴 cc）。
 *
 * 只讀快照與既有匯出函式，整理出第二年主畫面相對第一年的差異：
 * (1) 女神祈禱加成狀態；(2) 夏訓入口是否可用；(3) 以目前五維算出的評級預告。
 * 不改快照、不改引擎；文案一律給 i18n key（ui.academy.year2.*），由畫面層翻譯。
 */
import { ACADEMY_COMING_OF_AGE_TURN, ACADEMY_STAT_KEYS, ACADEMY_YEAR_TURNS, academyYearOf, type AcademyStateSnapshot, type AcademyStatKey } from './AcademyTypes';
import { readGoddessPrayerResults } from './AcademyGoddessPrayer';
import { canStartSummerCamp, isSummerCampComplete, readSummerCampState, summerCampRules, summerCampStartTurn } from './AcademySummerCamp';
import { ACADEMY_GRADE_SCORE_MIN, academyGradeOf, academyRatingScore, midtermMissRatingDeduction, type AcademyGrade } from './AcademyGraduation';

/** 學年長度與學年換算的單一來源在 AcademyTypes（兩學年制，每年 18 回合）；此處轉出給畫面層沿用舊匯入 */
export { ACADEMY_YEAR_TURNS, academyYearOf };

/** 夏訓（避暑講學）開放的回合，起點由 academy-summer-camp.json startTurn 讀取（預設 19），畫面稿 70 寫「距離夏訓（第 19 回合）」 */
export const ACADEMY_SUMMER_CAMP_TURN = summerCampStartTurn();

/** 夏訓最後可開始的回合：弱冠回合 − 夏訓回合數，確保整段練完前不跨過弱冠（目前 27 − 4 = 23） */
export const ACADEMY_SUMMER_CAMP_LAST_START_TURN = ACADEMY_COMING_OF_AGE_TURN - summerCampRules().turns;

/** 夏訓入口開放的回合數（含開放當回合）：從夏訓起點到最後可開始回合，過了這段就收起入口（目前 19～23 共 5 回合） */
export const ACADEMY_SUMMER_CAMP_WINDOW_TURNS = ACADEMY_SUMMER_CAMP_LAST_START_TURN - ACADEMY_SUMMER_CAMP_TURN + 1;

export type AcademyYear2SummerState =
    | 'notYet'      // 尚未到夏訓回合
    | 'available'   // 可開始夏訓
    | 'lowEnergy'   // 夏訓回合到了但精力不足
    | 'active'      // 夏訓進行中
    | 'closed';     // 夏訓窗口已過

export interface AcademyYear2PrayerView {
    /** applied＝已有祈禱加成紀錄；none＝尚無 */
    readonly state: 'none' | 'applied';
    /** 最近一次祈禱所屬學年；無紀錄為 null */
    readonly latestYear: number | null;
    /** 最近一次祈禱的主祈願屬性；無紀錄為 null */
    readonly mainStat: AcademyStatKey | null;
    /** 所有祈禱實際補進的合計 */
    readonly totalApplied: number;
    readonly summaryKey: string;
}

export interface AcademyYear2SummerView {
    readonly state: AcademyYear2SummerState;
    /** 夏訓回合（給「距離夏訓還有 N 回合」用） */
    readonly campTurn: number;
    /** 距離夏訓還有幾回合；已到或已過為 0 */
    readonly turnsUntil: number;
    readonly requiredEnergy: number;
    /** 入口可否點擊（只有 available 可點） */
    readonly enabled: boolean;
    readonly labelKey: string;
}

export interface AcademyYear2GradeView {
    readonly grade: AcademyGrade;
    readonly score: number;
    /** 下一評級；已是 S 為 null */
    readonly nextGrade: 'S' | 'A' | 'B' | null;
    /** 還差幾分到下一評級；已是 S 為 null */
    readonly scoreToNext: number | null;
    readonly statTotal: number;
    readonly summaryKey: 'ui.academy.year2.grade.summary';
    readonly summaryArgs: readonly [string, string];
}

export interface AcademyYear2HomeViewModel {
    readonly titleKey: 'ui.academy.year2.title';
    /** 目前是否在第二學年（第 19～36 回合） */
    readonly isSecondYear: boolean;
    /** 目前所在學年（1 起算，依回合推算） */
    readonly year: number;
    readonly currentTurn: number;
    readonly prayer: AcademyYear2PrayerView;
    readonly summer: AcademyYear2SummerView;
    readonly grade: AcademyYear2GradeView;
    /** 五維合計與上限，給第二年主畫面五維條用 */
    readonly stats: readonly { readonly key: AcademyStatKey; readonly value: number }[];
}

export interface AcademyYear2HomeOptions {
    /** 夏訓回合，缺值為 ACADEMY_SUMMER_CAMP_TURN */
    readonly summerCampTurn?: number;
}

function buildPrayerView(snapshot: Readonly<AcademyStateSnapshot>): AcademyYear2PrayerView {
    const results = readGoddessPrayerResults(snapshot);
    if (results.length === 0) {
        return { state: 'none', latestYear: null, mainStat: null, totalApplied: 0, summaryKey: 'ui.academy.year2.prayer.none' };
    }
    const latest = results[results.length - 1];
    const totalApplied = results.reduce((sum, r) => sum + (Number.isFinite(r.totalApplied) ? r.totalApplied : 0), 0);
    return {
        state: 'applied',
        latestYear: latest.year,
        mainStat: latest.mainStat,
        totalApplied,
        summaryKey: 'ui.academy.year2.prayer.applied',
    };
}

function buildSummerView(snapshot: Readonly<AcademyStateSnapshot>, campTurn: number): AcademyYear2SummerView {
    const requiredEnergy = canStartSummerCamp(0).requiredEnergy;
    const turn = snapshot.currentTurn;
    const turnsUntil = Math.max(0, campTurn - turn);
    const camp = readSummerCampState(snapshot.summerCamp);
    let state: AcademyYear2SummerState;
    if (camp && isSummerCampComplete(camp)) {
        // 連練四回合已完成：回到一般訓練，入口不再顯示進行中
        state = 'closed';
    } else if (camp) {
        state = 'active';
    } else if (turn < campTurn) {
        state = 'notYet';
    } else if (turn >= campTurn + ACADEMY_SUMMER_CAMP_WINDOW_TURNS) {
        state = 'closed';
    } else if (canStartSummerCamp(snapshot.energy).ok) {
        state = 'available';
    } else {
        state = 'lowEnergy';
    }
    const labelKeys: Record<AcademyYear2SummerState, string> = {
        notYet: 'ui.academy.year2.summer.notYet',
        available: 'ui.academy.year2.summer.available',
        lowEnergy: 'ui.academy.year2.summer.lowEnergy',
        active: 'ui.academy.year2.summer.active',
        closed: 'ui.academy.year2.summer.closed',
    };
    return {
        state,
        campTurn,
        turnsUntil,
        requiredEnergy,
        enabled: state === 'available',
        labelKey: labelKeys[state],
    };
}

function buildGradeView(snapshot: Readonly<AcademyStateSnapshot>): AcademyYear2GradeView {
    const penalty = midtermMissRatingDeduction(snapshot.midtermMissed);
    const score = academyRatingScore(snapshot.stats, penalty);
    const grade = academyGradeOf(snapshot.stats, penalty);
    const statTotal = ACADEMY_STAT_KEYS.reduce((sum, key) => sum + (snapshot.stats[key] ?? 0), 0);
    let nextGrade: 'S' | 'A' | 'B' | null = null;
    let scoreToNext: number | null = null;
    if (grade !== 'S') {
        nextGrade = grade === 'A' ? 'S' : grade === 'B' ? 'A' : 'B';
        scoreToNext = Math.max(0, ACADEMY_GRADE_SCORE_MIN[nextGrade] - score);
    }
    return {
        grade,
        score,
        nextGrade,
        scoreToNext,
        statTotal,
        summaryKey: 'ui.academy.year2.grade.summary',
        summaryArgs: [grade, String(statTotal)],
    };
}

/**
 * 由學府快照建立第二年主畫面資料。純函式，不改動快照。
 * 第一年也可呼叫（isSecondYear 為 false），但畫面通常只在第二年顯示。
 */
export function buildAcademyYear2HomeViewModel(
    snapshot: Readonly<AcademyStateSnapshot>,
    options: AcademyYear2HomeOptions = {},
): AcademyYear2HomeViewModel {
    const campTurn = options.summerCampTurn ?? ACADEMY_SUMMER_CAMP_TURN;
    const year = academyYearOf(snapshot.currentTurn);
    return {
        titleKey: 'ui.academy.year2.title',
        isSecondYear: year === 2,
        year,
        currentTurn: snapshot.currentTurn,
        prayer: buildPrayerView(snapshot),
        summer: buildSummerView(snapshot, campTurn),
        grade: buildGradeView(snapshot),
        stats: ACADEMY_STAT_KEYS.map((key) => ({ key, value: snapshot.stats[key] ?? 0 })),
    };
}
