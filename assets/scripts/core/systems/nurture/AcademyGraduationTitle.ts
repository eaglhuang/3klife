/**
 * AcademyGraduationTitle — 學府結業稱號（純邏輯，不依賴 cc）。
 *
 * 每個學府、每個結業評級（S/A/B/C）各對應一個稱號 id，例如潁川書院 S＝「潁水清談魁首」。
 * 稱號表在 assets/resources/data/academy-graduation-titles.json，名稱存 i18n 鍵，不存地化字串。
 * 只提供查表函式；寫進武將與道場傳承的接線在 AcademyGraduationSettle。
 */
import rawConfig from '../../../../resources/data/academy-graduation-titles.json';
import type { AcademyGrade } from './AcademyGraduation';

export interface AcademyGraduationTitleEntry {
    readonly id: string;
    readonly academyId: string;
    readonly grade: AcademyGrade;
    readonly nameKey: string;
}

export interface AcademyGraduationTitleConfig {
    readonly schemaVersion: number;
    readonly titles: readonly AcademyGraduationTitleEntry[];
}

export const ACADEMY_GRADUATION_TITLE_CONFIG = rawConfig as AcademyGraduationTitleConfig;

/**
 * 由評級與學府取稱號 id；學府或評級不在表內回傳 null（不拋錯）。
 * 純函式：同輸入永遠得到同輸出。
 */
export function graduationTitleIdOf(
    grade: AcademyGrade,
    academyId: string,
    config: AcademyGraduationTitleConfig = ACADEMY_GRADUATION_TITLE_CONFIG,
): string | null {
    const hit = config.titles.find((t) => t.academyId === academyId && t.grade === grade);
    return hit ? hit.id : null;
}

/** 稱號 id 對應的 i18n 鍵；找不到回傳 null */
export function graduationTitleNameKeyOf(
    titleId: string,
    config: AcademyGraduationTitleConfig = ACADEMY_GRADUATION_TITLE_CONFIG,
): string | null {
    const hit = config.titles.find((t) => t.id === titleId);
    return hit ? hit.nameKey : null;
}
