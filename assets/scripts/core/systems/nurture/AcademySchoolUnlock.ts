/**
 * 學府開放判定（純邏輯，不依賴 cc，不接畫面、Flow 或 LobbyScene）。
 *
 * 輸入玩家進度（第幾年、名聲、已結業屆數），回傳每所學府是否開放，以及還差哪些條件。
 * 門檻數值來自 assets/resources/data/academy-school-unlock.json（PM 暫定，待校準）。
 * 本檔只提供判定，不改 AcademyFlowView 的 ACADEMY_ORDER 開放旗標。
 */
import schoolUnlockJson from '../../../../resources/data/academy-school-unlock.json';
import { AcademyId } from './AcademyTypes';

export interface AcademySchoolUnlockRule {
    /** 最早開放的年份（第幾年，1 起算；潁川為 0 代表永遠可用） */
    minYear: number;
    /** 名聲下限 */
    minFame: number;
    /** 已結業屆數下限 */
    minGraduated: number;
}

export interface AcademySchoolUnlockProgress {
    /** 目前第幾年 */
    year: number;
    /** 目前名聲 */
    fame: number;
    /** 已結業屆數 */
    graduatedCount: number;
}

export type AcademyUnlockGapKind = 'year' | 'fame' | 'graduated';

export interface AcademyUnlockGap {
    kind: AcademyUnlockGapKind;
    /** 需要的數值 */
    required: number;
    /** 目前的數值 */
    current: number;
    /** 還差多少（必為正數） */
    shortBy: number;
}

export interface AcademySchoolUnlockStatus {
    academyId: AcademyId;
    open: boolean;
    /** 尚未達成的條件；已開放時為空陣列 */
    gaps: AcademyUnlockGap[];
}

/** 學府顯示順序，與 AcademyFlowView 的 ACADEMY_ORDER 一致 */
export const ACADEMY_SCHOOL_UNLOCK_ORDER: readonly AcademyId[] = [
    AcademyId.YINGCHUAN,
    AcademyId.YOUZHOU,
    AcademyId.JIANGDONG,
    AcademyId.LUOYANG,
    AcademyId.LONGZHONG,
];

export type AcademySchoolUnlockRules = Readonly<Partial<Record<AcademyId, AcademySchoolUnlockRule>>>;

function nonNegInt(v: unknown, fallback: number): number {
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;
}

/**
 * 把 JSON（或任何原始物件）整理成門檻表。
 * 缺少的學府不會出現在結果中，判定時視為未開放且無可列出的缺口（資料測試會擋這種狀況）。
 */
export function parseAcademySchoolUnlockRules(raw: unknown): AcademySchoolUnlockRules {
    const out: Partial<Record<AcademyId, AcademySchoolUnlockRule>> = {};
    const schools = (raw && typeof raw === 'object' ? (raw as { schools?: unknown }).schools : undefined) as
        | Record<string, Partial<AcademySchoolUnlockRule> | undefined>
        | undefined;
    if (!schools) return out;
    for (const id of ACADEMY_SCHOOL_UNLOCK_ORDER) {
        const entry = schools[id];
        if (!entry || typeof entry !== 'object') continue;
        out[id] = {
            minYear: nonNegInt(entry.minYear, 0),
            minFame: nonNegInt(entry.minFame, 0),
            minGraduated: nonNegInt(entry.minGraduated, 0),
        };
    }
    return out;
}

/** 內建門檻表，來自 academy-school-unlock.json（PM 暫定）。 */
export const ACADEMY_SCHOOL_UNLOCK_RULES: AcademySchoolUnlockRules = parseAcademySchoolUnlockRules(schoolUnlockJson);

function sanitizeProgress(progress: AcademySchoolUnlockProgress): AcademySchoolUnlockProgress {
    return {
        year: nonNegInt(progress.year, 0),
        fame: nonNegInt(progress.fame, 0),
        graduatedCount: nonNegInt(progress.graduatedCount, 0),
    };
}

/** 判定單一學府：回傳是否開放與尚缺條件。 */
export function evaluateAcademySchoolUnlock(
    academyId: AcademyId,
    progress: AcademySchoolUnlockProgress,
    rules: AcademySchoolUnlockRules = ACADEMY_SCHOOL_UNLOCK_RULES,
): AcademySchoolUnlockStatus {
    const rule = rules[academyId];
    if (!rule) return { academyId, open: false, gaps: [] };
    const p = sanitizeProgress(progress);
    const gaps: AcademyUnlockGap[] = [];
    const checks: [AcademyUnlockGapKind, number, number][] = [
        ['year', rule.minYear, p.year],
        ['fame', rule.minFame, p.fame],
        ['graduated', rule.minGraduated, p.graduatedCount],
    ];
    for (const [kind, required, current] of checks) {
        if (current < required) {
            gaps.push({ kind, required, current, shortBy: required - current });
        }
    }
    return { academyId, open: gaps.length === 0, gaps };
}

/** 判定全部五所學府，依 ACADEMY_SCHOOL_UNLOCK_ORDER 排序。 */
export function evaluateAllAcademySchoolUnlocks(
    progress: AcademySchoolUnlockProgress,
    rules: AcademySchoolUnlockRules = ACADEMY_SCHOOL_UNLOCK_RULES,
): AcademySchoolUnlockStatus[] {
    return ACADEMY_SCHOOL_UNLOCK_ORDER.map((id) => evaluateAcademySchoolUnlock(id, progress, rules));
}
