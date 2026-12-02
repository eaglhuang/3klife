// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §11 名師與年末榜（PROG-2-10597，provisional）
/**
 * LineageTitles — 傳承師每年傳承上限與累計名師稱號純邏輯（不依賴 cc）
 *
 * 規則要點：
 * - 每位傳承師每年最多被傳承 TEACH_LIMIT_PER_YEAR（3）次。
 * - 家主與生父母擔任親生子預設傳承師時不計入上限，且不因上限被擋下（豁免）。
 * - 累計被傳承稱號：1「師父」、5「名師」、15「宗師」；未達 1 為 none。
 * - 不讀存檔、不做 UI；計數由呼叫端傳入。年末榜不在本模組（規格 §11 第二階段）。
 * - provisional：上限與門檻數值為暫定值，待 PM 確認。
 * - 豁免次數是否計入累計稱號，規格未明寫；本模組的稱號判定只吃呼叫端給的累計數，由呼叫端決定。
 */

/** 每位傳承師每年被傳承次數上限（provisional） */
export const TEACH_LIMIT_PER_YEAR = 3;

/** 累計被傳承稱號門檻（provisional） */
export const TITLE_THRESHOLDS = {
    shifu: 1,
    famous: 5,
    grandmaster: 15,
} as const;

export type TeacherTitleId = 'none' | 'shifu' | 'famous' | 'grandmaster';

export type TeachQuotaReason = 'ok' | 'exemptDefaultTeacher' | 'yearlyLimitReached';

export interface TeachQuotaInput {
    /** 該傳承師本年度已計入上限的傳承次數 */
    teachesThisYear: number;
    /** 是否為家主或生父母擔任親生子的預設傳承師 */
    isDefaultParentTeacher: boolean;
}

export interface TeachQuotaResult {
    /** 本次傳承是否可進行 */
    allowed: boolean;
    /** 本次傳承是否計入每年上限次數 */
    countsTowardLimit: boolean;
    /** 判定原因碼，供 UI 或紀錄使用 */
    reason: TeachQuotaReason;
}

/** 非有限數或負數視為 0；小數無條件捨去。 */
function normalizeCount(value: number): number {
    const n = Math.floor(Number(value));
    return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * 判定某傳承師本次能否被傳承。
 * 預設傳承（家主／生父母擔任親生子）豁免：永遠允許，且不計次數。
 */
export function evaluateTeachQuota(input: TeachQuotaInput): TeachQuotaResult {
    if (input.isDefaultParentTeacher) {
        return { allowed: true, countsTowardLimit: false, reason: 'exemptDefaultTeacher' };
    }
    if (normalizeCount(input.teachesThisYear) >= TEACH_LIMIT_PER_YEAR) {
        return { allowed: false, countsTowardLimit: true, reason: 'yearlyLimitReached' };
    }
    return { allowed: true, countsTowardLimit: true, reason: 'ok' };
}

/** 依累計被傳承次數回傳名師稱號。 */
export function resolveTeacherTitle(lifetimeTaughtCount: number): TeacherTitleId {
    const n = normalizeCount(lifetimeTaughtCount);
    if (n >= TITLE_THRESHOLDS.grandmaster) return 'grandmaster';
    if (n >= TITLE_THRESHOLDS.famous) return 'famous';
    if (n >= TITLE_THRESHOLDS.shifu) return 'shifu';
    return 'none';
}
