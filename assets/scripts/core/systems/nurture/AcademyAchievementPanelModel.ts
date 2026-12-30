/**
 * AcademyAchievementPanelModel — 學府成就圖鑑的資料模型（純邏輯，不依賴 cc）。
 *
 * 把 academy-achievements.json 的每一筆成就轉成一列資料，分成「已解鎖」「未解鎖」兩組，
 * 每列帶名稱、說明與進度（目前值／目標值）。已解鎖以存檔的 id 清單為準；進度由條件與結業紀錄推算。
 * 畫面文字（組名、進度格式）由呼叫端傳入的 t() 提供，這裡不寫死任何語系字串。
 */
import {
    ACADEMY_ACHIEVEMENT_CONFIG,
    type AcademyAchievementCondition,
    type AcademyAchievementConfig,
    type AcademyAchievementLang,
    type AcademyAchievementRecord,
} from './AcademyAchievements';
import type { AcademyGrade } from './AcademyGraduation';

export interface AcademyAchievementProgress {
    /** 目前進度值（已超過目標時仍照實回報，畫面自行夾在滿格） */
    readonly current: number;
    /** 目標值；一次性條件（評級、旗標類）為 1 */
    readonly target: number;
}

export interface AcademyAchievementPanelRow {
    readonly id: string;
    readonly name: string;
    readonly desc: string;
    readonly unlocked: boolean;
    readonly progressCurrent: number;
    readonly progressTarget: number;
    /** 0～1，供進度條使用 */
    readonly progressRatio: number;
    /** 已套用 t() 與數字的進度文字，例如「進度 2 / 5」 */
    readonly progressLabel: string;
}

export interface AcademyAchievementPanelModel {
    readonly unlockedHeader: string;
    readonly lockedHeader: string;
    readonly unlocked: readonly AcademyAchievementPanelRow[];
    readonly locked: readonly AcademyAchievementPanelRow[];
}

export interface AcademyAchievementPanelInput {
    /** 存檔中已解鎖的成就 id */
    readonly unlockedIds: readonly string[];
    /** 目前的結業紀錄（推算進度用）；沒有時所有進度視為 0 */
    readonly record?: AcademyAchievementRecord;
    readonly locale: AcademyAchievementLang;
    /** 畫面文字查詢，例如 I18n 的 t；key 不存在時呼叫端自行回傳 key */
    readonly t: (key: string) => string;
    readonly config?: AcademyAchievementConfig;
}

export const ACADEMY_ACHIEVEMENT_PANEL_KEYS = {
    unlockedHeader: 'ui.academy.achv.panel.unlocked',
    lockedHeader: 'ui.academy.achv.panel.locked',
    progress: 'ui.academy.achv.panel.progress',
} as const;

const GRADE_RANK: Readonly<Record<AcademyGrade, number>> = { C: 1, B: 2, A: 3, S: 4 };
const FALLBACK_LOCALE: AcademyAchievementLang = 'zh-TW';

function uniqueCount(ids: readonly string[] | undefined): number {
    return new Set(ids ?? []).size;
}

function flag(on: boolean | undefined): number {
    return on === true ? 1 : 0;
}

/**
 * 單一條件的進度。record 缺失時回傳 current 0。
 * 數值型條件 target 即 min；評級與旗標型條件 target 為 1，達成時 current 為 1。
 */
export function academyAchievementProgressOf(
    condition: AcademyAchievementCondition,
    record?: AcademyAchievementRecord,
): AcademyAchievementProgress {
    switch (condition.type) {
        case 'totalGraduations':
            return { current: record?.totalGraduations ?? 0, target: condition.min };
        case 'colorCircleLinks':
            return { current: record?.colorCircleLinks ?? 0, target: condition.min };
        case 'mentorBond':
            return { current: record?.mentorBondMax ?? 0, target: condition.min };
        case 'graduatedSchools':
            return { current: uniqueCount(record?.graduatedSchoolIds), target: condition.min };
        case 'sGradeSchools':
            return { current: uniqueCount(record?.sGradeSchoolIds), target: condition.min };
        case 'runCounter':
            return { current: record?.runCounters?.[condition.counter] ?? 0, target: condition.min };
        case 'grade':
            return { current: flag(record?.grade === condition.grade), target: 1 };
        case 'gradeAtLeast':
            return { current: flag(record !== undefined && GRADE_RANK[record.grade] >= GRADE_RANK[condition.grade]), target: 1 };
        case 'academyGrade':
            return {
                current: flag(record?.academyId === condition.academyId && record.grade === condition.grade),
                target: 1,
            };
        case 'midtermPerfect':
            return { current: flag(record?.midtermPerfect), target: 1 };
        case 'flawlessYear':
            return { current: flag(record?.flawlessYear), target: 1 };
        default:
            return { current: 0, target: 1 };
    }
}

function pickText(map: Readonly<Record<AcademyAchievementLang, string>>, locale: AcademyAchievementLang): string {
    const hit = map[locale];
    return typeof hit === 'string' && hit.trim().length > 0 ? hit : map[FALLBACK_LOCALE];
}

function fillArgs(template: string, ...args: string[]): string {
    return args.reduce((text, value, index) => text.split(`{${index}}`).join(value), template);
}

/**
 * 把設定檔轉成圖鑑的兩組列。順序沿用設定檔（已解鎖與未解鎖各自保持原順序）。
 * unlocked 以存檔 id 為準；未列在存檔中的成就一律歸為未解鎖。
 */
export function buildAcademyAchievementPanelModel(input: AcademyAchievementPanelInput): AcademyAchievementPanelModel {
    const config = input.config ?? ACADEMY_ACHIEVEMENT_CONFIG;
    const done = new Set(input.unlockedIds);
    const unlocked: AcademyAchievementPanelRow[] = [];
    const locked: AcademyAchievementPanelRow[] = [];

    for (const entry of config.achievements) {
        const isUnlocked = done.has(entry.id);
        const progress = academyAchievementProgressOf(entry.condition, input.record);
        const shownCurrent = isUnlocked ? progress.target : Math.min(progress.current, progress.target);
        const ratio = progress.target > 0 ? Math.max(0, Math.min(1, progress.current / progress.target)) : 0;
        const row: AcademyAchievementPanelRow = {
            id: entry.id,
            name: pickText(entry.name, input.locale),
            desc: pickText(entry.desc, input.locale),
            unlocked: isUnlocked,
            progressCurrent: shownCurrent,
            progressTarget: progress.target,
            progressRatio: isUnlocked ? 1 : ratio,
            progressLabel: fillArgs(input.t(ACADEMY_ACHIEVEMENT_PANEL_KEYS.progress), `${shownCurrent}`, `${progress.target}`),
        };
        (isUnlocked ? unlocked : locked).push(row);
    }

    return {
        unlockedHeader: fillArgs(input.t(ACADEMY_ACHIEVEMENT_PANEL_KEYS.unlockedHeader), `${unlocked.length}`),
        lockedHeader: fillArgs(input.t(ACADEMY_ACHIEVEMENT_PANEL_KEYS.lockedHeader), `${locked.length}`),
        unlocked,
        locked,
    };
}
