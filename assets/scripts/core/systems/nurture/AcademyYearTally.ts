// @spec-source → 女神祈禱規則建議（12/09 使用者裁定：每年都演、先祈禱再算結業評級、需整年累計）
/**
 * AcademyYearTally — 學年累計（各維訓練次數、彩圈次數）與「學年末先祈禱、再算評級」的純函式（不依賴 cc、不做畫面）。
 *
 * 快照原有的 seasonTrainByStat 每季歸零，湊不出整年訓練次數；女神祈禱需要整年累計，
 * 所以另存 yearTrainByStat／yearRingByStat（選填，缺值視為空）。流程控制器在每次訓練後呼叫
 * tallyYearTrain，彩圈訓練再呼叫 tallyYearRing；學年交界呼叫 settleYearEndPrayer，
 * 祈禱後的五維才進 academyRatingScore，再呼叫 resetYearTally 開新學年。全部回傳新物件，不修改傳入快照。
 */
import { ACADEMY_STAT_KEYS, type AcademyStateSnapshot, type AcademyStatKey, type AcademyStats } from './AcademyTypes';
import {
    ACADEMY_GODDESS_PRAYER_CONFIG,
    applyGoddessPrayerToSnapshot,
    computeGoddessPrayer,
    readGoddessPrayerResults,
    type AcademyGoddessPrayerConfig,
    type AcademyGoddessPrayerResult,
    type AcademyPrayerMentor,
} from './AcademyGoddessPrayer';
import { academyGradeOf, academyRatingScore, midtermMissRatingDeduction, type AcademyGrade } from './AcademyGraduation';

type Counts = Partial<Record<AcademyStatKey, number>>;

/** 只留五維的非負整數；其餘（壞值、未知鍵）丟掉 */
function cleanCounts(raw: unknown): Counts {
    const out: Counts = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const key of ACADEMY_STAT_KEYS) {
        const v = (raw as Record<string, unknown>)[key];
        if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) out[key] = v;
    }
    return out;
}

/** 讀本學年累計；舊快照沒有欄位時各為空物件 */
export function readYearTally(snapshot: Pick<AcademyStateSnapshot, 'yearTrainByStat' | 'yearRingByStat'>): { trainCounts: Counts; ringCounts: Counts } {
    return { trainCounts: cleanCounts(snapshot.yearTrainByStat), ringCounts: cleanCounts(snapshot.yearRingByStat) };
}

/** 記一次訓練（該維 +1） */
export function tallyYearTrain<T extends Pick<AcademyStateSnapshot, 'yearTrainByStat'>>(snapshot: T, stat: AcademyStatKey): T {
    const cur = cleanCounts(snapshot.yearTrainByStat);
    return { ...snapshot, yearTrainByStat: { ...cur, [stat]: (cur[stat] ?? 0) + 1 } };
}

/** 記一次彩圈（友情／羈絆發光訓練，該維 +1） */
export function tallyYearRing<T extends Pick<AcademyStateSnapshot, 'yearRingByStat'>>(snapshot: T, stat: AcademyStatKey): T {
    const cur = cleanCounts(snapshot.yearRingByStat);
    return { ...snapshot, yearRingByStat: { ...cur, [stat]: (cur[stat] ?? 0) + 1 } };
}

/** 新學年開始：累計歸零 */
export function resetYearTally<T extends Pick<AcademyStateSnapshot, 'yearTrainByStat' | 'yearRingByStat'>>(snapshot: T): T {
    return { ...snapshot, yearTrainByStat: {}, yearRingByStat: {} };
}

export interface AcademyYearEndPrayerOptions {
    /** 第幾學年（1 起算） */
    year: number;
    /** 是否為結業年：只影響演出文字，每年都演 */
    isFinalYear?: boolean;
    mentors: readonly AcademyPrayerMentor[];
    /** 本年是否零失敗訓練 */
    flawlessYear?: boolean;
    overrideMainStat?: AcademyStatKey;
    /** 心情 0～100；缺值用快照的 mood */
    mood?: number;
}

export interface AcademyYearEndPrayerOutcome {
    snapshot: AcademyStateSnapshot;
    /** 祈禱結果；設定 skipFinalYear 且為結業年才會是 null（此時快照原樣、五維不變） */
    prayer: AcademyGoddessPrayerResult | null;
    /** 祈禱後五維算出的評價分與評級（順序：先祈禱，再評級） */
    ratingScore: number;
    grade: AcademyGrade;
}

/**
 * 學年末結算：先用整年累計算女神祈禱並寫回快照，再以祈禱後的五維算 academyRatingScore 與評級。
 * 同學年已祈禱過（閃退重進）回傳第一次的結果、不重領，評級照現有五維算。不重置累計，由呼叫端在確認後呼叫 resetYearTally。
 */
export function settleYearEndPrayer(
    snapshot: AcademyStateSnapshot,
    options: AcademyYearEndPrayerOptions,
    cfg: AcademyGoddessPrayerConfig = ACADEMY_GODDESS_PRAYER_CONFIG,
): AcademyYearEndPrayerOutcome {
    // 同學年已祈禱過（閃退重進）：回傳第一次的結果，不用已入帳的五維重算，也不重領（審查 H2）
    const done = readGoddessPrayerResults(snapshot).find((x) => x.year === options.year);
    if (done) {
        const penaltyDone = midtermMissRatingDeduction(snapshot.midtermMissed);
        return { snapshot, prayer: done, ratingScore: academyRatingScore(snapshot.stats, penaltyDone), grade: academyGradeOf(snapshot.stats, penaltyDone) };
    }
    const { trainCounts, ringCounts } = readYearTally(snapshot);
    const prayer = computeGoddessPrayer({
        year: options.year,
        isFinalYear: options.isFinalYear,
        stats: snapshot.stats as Readonly<AcademyStats>,
        trainCounts,
        ringCounts,
        mood: options.mood ?? snapshot.mood,
        mentors: options.mentors,
        flawlessYear: options.flawlessYear,
        overrideMainStat: options.overrideMainStat,
    }, cfg);
    const next = prayer ? applyGoddessPrayerToSnapshot(snapshot, prayer, cfg) : snapshot;
    const penalty = midtermMissRatingDeduction(next.midtermMissed);
    return { snapshot: next, prayer, ratingScore: academyRatingScore(next.stats, penalty), grade: academyGradeOf(next.stats, penalty) };
}
