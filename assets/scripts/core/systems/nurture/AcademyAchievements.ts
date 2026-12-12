/**
 * AcademyAchievements — 學府成就（純邏輯，不依賴 cc）。
 *
 * 成就定義在 assets/resources/data/academy-achievements.json（條件資料＋zh-TW／zh-CN／ja／en 文字）。
 * 這裡只提供純函式：輸入一筆結業紀錄（累計欄位由呼叫端算好），回傳這次新解鎖的成就 id。
 * 不寫存檔、不接畫面；呼叫端自己把回傳的 id 寫進存檔。
 */
import rawConfig from '../../../../resources/data/academy-achievements.json';
import type { AcademyGrade } from './AcademyGraduation';

export type AcademyAchievementLang = 'zh-TW' | 'zh-CN' | 'ja' | 'en';

/**
 * 本局執行期計數（頓悟、賭一把、校訓、食堂、勁敵、連鎖）。
 * 呼叫端從既有純函式的輸出累加：rollBreakthrough（triggered）、resolveGamble（bigSuccess）、
 * pickTermTheme（不同 id 的數量）、recommendCanteenDish（不同季節數）、resolveRivalExam（win）、
 * nextAcademyChainEvent／getAcademyEventChains（整條鏈段全數觸發）。
 * houseLearningLevel：家學層級（houseLearningLevel(points)，是等級值不是累加，取當下值）。
 * affixCollectCount：本局收集到的不同詞條數（輪替詞綴，#4152）。
 * 缺值視為 0。
 */
export type AcademyRunCounterKey =
    | 'breakthroughCount'
    | 'gambleBigWinCount'
    | 'termThemeCount'
    | 'canteenSeasonCount'
    | 'rivalWinCount'
    | 'rivalMeetCount'
    | 'chainCompletedCount'
    | 'houseLearningLevel'
    | 'affixCollectCount';

export const ACADEMY_RUN_COUNTER_KEYS: readonly AcademyRunCounterKey[] = [
    'breakthroughCount',
    'gambleBigWinCount',
    'termThemeCount',
    'canteenSeasonCount',
    'rivalWinCount',
    'rivalMeetCount',
    'chainCompletedCount',
    'houseLearningLevel',
    'affixCollectCount',
];

export type AcademyAchievementCondition =
    | { readonly type: 'totalGraduations'; readonly min: number }
    | { readonly type: 'grade'; readonly grade: AcademyGrade }
    | { readonly type: 'gradeAtLeast'; readonly grade: AcademyGrade }
    | { readonly type: 'academyGrade'; readonly academyId: string; readonly grade: AcademyGrade }
    | { readonly type: 'midtermPerfect' }
    | { readonly type: 'flawlessYear' }
    | { readonly type: 'colorCircleLinks'; readonly min: number }
    | { readonly type: 'mentorBond'; readonly min: number }
    | { readonly type: 'graduatedSchools'; readonly min: number }
    | { readonly type: 'sGradeSchools'; readonly min: number }
    | { readonly type: 'runCounter'; readonly counter: AcademyRunCounterKey; readonly min: number };

export interface AcademyAchievementEntry {
    readonly id: string;
    readonly condition: AcademyAchievementCondition;
    readonly name: Readonly<Record<AcademyAchievementLang, string>>;
    readonly desc: Readonly<Record<AcademyAchievementLang, string>>;
}

export interface AcademyAchievementConfig {
    readonly schemaVersion: number;
    readonly achievements: readonly AcademyAchievementEntry[];
}

/**
 * 一筆結業紀錄。累計欄位（graduatedSchoolIds、sGradeSchoolIds、totalGraduations）
 * 必須已包含這次結業；呼叫端從存檔算好再傳入。
 */
export interface AcademyAchievementRecord {
    /** 這次結業的學府 id（如 ACAD_YINGCHUAN） */
    readonly academyId: string;
    /** 這次結業評級 */
    readonly grade: AcademyGrade;
    /** 這次期中是否滿分（沒有期中失分） */
    readonly midtermPerfect: boolean;
    /** 這次學年是否零失敗訓練 */
    readonly flawlessYear: boolean;
    /** 這次結業前連出的彩圈次數 */
    readonly colorCircleLinks: number;
    /** 這次結業時，所有教官中最高的羈絆值（0～100） */
    readonly mentorBondMax: number;
    /** 累計結業過的學府 id（含這次） */
    readonly graduatedSchoolIds: readonly string[];
    /** 累計拿過 S 評級的學府 id（含這次若為 S） */
    readonly sGradeSchoolIds: readonly string[];
    /** 累計結業次數（含這次） */
    readonly totalGraduations: number;
    /** 本局執行期計數（選填；缺值視為 0）。見 AcademyRunCounterKey。 */
    readonly runCounters?: Readonly<Partial<Record<AcademyRunCounterKey, number>>>;
}

const GRADE_RANK: Readonly<Record<AcademyGrade, number>> = { C: 1, B: 2, A: 3, S: 4 };

export const ACADEMY_ACHIEVEMENT_CONFIG = rawConfig as AcademyAchievementConfig;

function uniqueCount(ids: readonly string[]): number {
    return new Set(ids).size;
}

/** 判斷單一條件是否成立；未知條件型別一律視為不成立。 */
export function isAcademyAchievementMet(
    condition: AcademyAchievementCondition,
    record: AcademyAchievementRecord,
): boolean {
    switch (condition.type) {
        case 'totalGraduations':
            return record.totalGraduations >= condition.min;
        case 'grade':
            return record.grade === condition.grade;
        case 'gradeAtLeast':
            return GRADE_RANK[record.grade] >= GRADE_RANK[condition.grade];
        case 'academyGrade':
            return record.academyId === condition.academyId && record.grade === condition.grade;
        case 'midtermPerfect':
            return record.midtermPerfect === true;
        case 'flawlessYear':
            return record.flawlessYear === true;
        case 'colorCircleLinks':
            return record.colorCircleLinks >= condition.min;
        case 'mentorBond':
            return record.mentorBondMax >= condition.min;
        case 'graduatedSchools':
            return uniqueCount(record.graduatedSchoolIds) >= condition.min;
        case 'sGradeSchools':
            return uniqueCount(record.sGradeSchoolIds) >= condition.min;
        case 'runCounter':
            return (record.runCounters?.[condition.counter] ?? 0) >= condition.min;
        default:
            return false;
    }
}

/**
 * 回傳這次結業新解鎖的成就 id（依設定檔順序）。
 * @param record 結業紀錄（累計欄位已含這次）
 * @param alreadyUnlocked 存檔中已解鎖的成就 id；這些不會再次回傳
 * @param config 成就設定，預設讀 academy-achievements.json
 */
export function findNewlyUnlockedAcademyAchievements(
    record: AcademyAchievementRecord,
    alreadyUnlocked: readonly string[] = [],
    config: AcademyAchievementConfig = ACADEMY_ACHIEVEMENT_CONFIG,
): string[] {
    const done = new Set(alreadyUnlocked);
    const out: string[] = [];
    for (const entry of config.achievements) {
        if (done.has(entry.id)) continue;
        if (isAcademyAchievementMet(entry.condition, record)) out.push(entry.id);
    }
    return out;
}
