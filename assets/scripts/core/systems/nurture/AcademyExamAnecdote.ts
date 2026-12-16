/**
 * AcademyExamAnecdote — 學府考場趣聞：考試結算時依學府、成績等級與亂數種子挑一則（純函式，不依賴 cc）。
 *
 * 資料：resources/data/academy-exam-anecdotes.json（每間學府 6 則，gradeFit 為適合的成績等級）。
 * 文字：resources/i18n/parts/ACADEXAM.<語系>.json，本模組只回傳鍵。
 *
 * 規則：
 *   - 學府不存在或沒有趣聞 → null。
 *   - 先取 gradeFit 含該等級的則數；沒有符合者退回整池。
 *   - 以 seed 取整後對池大小取模（負數與非有限值一律安全處理），同一 seed 結果固定。
 */
import examAnecdoteData from '../../../../resources/data/academy-exam-anecdotes.json';

export type AcademyExamGrade = 'S' | 'A' | 'B' | 'C';

export interface AcademyExamAnecdoteEntry {
    readonly key: string;
    readonly gradeFit: readonly string[];
}

export interface AcademyExamAnecdoteData {
    readonly schools: Readonly<Record<string, { readonly anecdotes: readonly AcademyExamAnecdoteEntry[] }>>;
}

export const ACADEMY_EXAM_ANECDOTE_DATA: AcademyExamAnecdoteData = examAnecdoteData as AcademyExamAnecdoteData;

/**
 * 回傳一則趣聞的 i18n 鍵；無可用趣聞時回傳 null。
 * @param schoolId 學府鍵，例如 "ACAD_YOUZHOU"
 * @param grade 成績等級 S／A／B／C
 * @param seed 亂數種子（呼叫端傳入既有的隨機來源結果）
 * @param data 趣聞資料，預設為內建 JSON（測試可注入）
 */
export function pickAcademyExamAnecdoteKey(
    schoolId: string,
    grade: AcademyExamGrade | string,
    seed: number,
    data: AcademyExamAnecdoteData = ACADEMY_EXAM_ANECDOTE_DATA,
): string | null {
    const school = Object.prototype.hasOwnProperty.call(data.schools, schoolId) ? data.schools[schoolId] : undefined;
    if (!school || school.anecdotes.length === 0) return null;

    const fitting = school.anecdotes.filter((entry) => entry.gradeFit.indexOf(grade) >= 0);
    const pool = fitting.length > 0 ? fitting : school.anecdotes;

    const s = Number.isFinite(seed) ? Math.floor(seed) : 0;
    const idx = ((s % pool.length) + pool.length) % pool.length;
    return pool[idx].key;
}
