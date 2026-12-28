/**
 * 學府先生補位（老死觸發人選）— 純函式，不依賴 cc，不讀寫存檔、不讀寫本機儲存、無副作用。
 *
 * 唯一觸發原因：退役武將教官老死。戰死、被俘、投奔、調職、退役等其他原因不在本模組處理。
 * 人選來源：
 *   （a）目前沒在帶課的轉蛋教官卡（kind: gacha_card）
 *   （b）退役武將教官（kind: retired_general）
 * 現役武將（active_general）不列入。最多回 3 位；沒有人選時回空陣列與 NO_CANDIDATE，由呼叫端走代課。
 *
 * 排序（確定性，不用亂數）：先轉蛋教官卡，再退役教官；同類內依 id 字典序。
 * 年事已高：退役教官 age ≥ GeneralAging 的 elder 成長階段起點（LIFE_GROWTH_STAGE_STARTS 內 'elder' 那筆）時 isNearOld = true。
 */
import { LIFE_GROWTH_STAGE_STARTS } from '../GeneralAging';

export type ReplacementCandidateInput =
    | {
        id: string;
        kind: 'gacha_card';
        /** 是否正在帶課 */
        isTeachingNow: boolean;
    }
    | {
        id: string;
        kind: 'retired_general';
        isTeachingNow: boolean;
        age: number;
        specialty: string;
    }
    | {
        id: string;
        kind: 'active_general';
        isTeachingNow: boolean;
    };

export interface AcademyReplacementInput {
    /** 可用教官清單（可含重複 id、現役武將；本函式會篩選與去重） */
    candidates: ReadonlyArray<ReplacementCandidateInput>;
    /** 離任教官（老死者）的 id；此 id 不可再列為人選（可選） */
    departedTeacherId?: string;
}

/** 卡片年齡顯示的 kind 標記（畫面顯示「年歲不詳」） */
export const REPLACEMENT_AGE_MARK_UNKNOWN = 'unknown_age' as const;
/** 卡片小字的 kind 標記（畫面顯示「容貌如昔」） */
export const REPLACEMENT_CAPTION_MARK_STEADY = 'steady_looks' as const;

export interface GachaReplacementTeacher {
    kind: 'gacha_card';
    id: string;
    ageMark: typeof REPLACEMENT_AGE_MARK_UNKNOWN;
    captionMark: typeof REPLACEMENT_CAPTION_MARK_STEADY;
}

export interface RetiredReplacementTeacher {
    kind: 'retired_general';
    id: string;
    age: number;
    specialty: string;
    isNearOld: boolean;
}

export type ReplacementTeacher = GachaReplacementTeacher | RetiredReplacementTeacher;

export type AcademyReplacementReason = 'OK' | 'NO_CANDIDATE';

export interface AcademyReplacementResult {
    teachers: ReplacementTeacher[];
    reason: AcademyReplacementReason;
}

/** 最多回傳人選數 */
export const REPLACEMENT_TEACHER_MAX = 3;

/** 年事已高門檻：直接取 GeneralAging 的 elder 成長階段起點（值 55），不另訂 */
const ELDER_AGE_THRESHOLD: number = (() => {
    const hit = LIFE_GROWTH_STAGE_STARTS.find(([stage]) => stage === 'elder');
    if (!hit) throw new Error('GeneralAging 缺少 elder 成長階段起點');
    return hit[1];
})();

function compareById(a: { id: string }, b: { id: string }): number {
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function isGachaCandidate(c: ReplacementCandidateInput): c is Extract<ReplacementCandidateInput, { kind: 'gacha_card' }> {
    return c.kind === 'gacha_card';
}

function isRetiredCandidate(c: ReplacementCandidateInput): c is Extract<ReplacementCandidateInput, { kind: 'retired_general' }> {
    return c.kind === 'retired_general';
}

/**
 * 挑選學府先生補位人選。
 * - 同一 id 重複出現時只保留第一筆（依輸入順序）。
 * - 現役武將、帶課中的教官、離任者本人不列入。
 */
export function pickAcademyReplacementTeachers(input: AcademyReplacementInput): AcademyReplacementResult {
    const seen = new Set<string>();
    const unique: ReplacementCandidateInput[] = [];
    for (const c of input.candidates) {
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        unique.push(c);
    }

    const eligible = unique.filter(c => !c.isTeachingNow && c.id !== input.departedTeacherId);

    const gacha: GachaReplacementTeacher[] = eligible
        .filter(isGachaCandidate)
        .sort(compareById)
        .map(c => ({
            kind: 'gacha_card',
            id: c.id,
            ageMark: REPLACEMENT_AGE_MARK_UNKNOWN,
            captionMark: REPLACEMENT_CAPTION_MARK_STEADY,
        }));

    const retired: RetiredReplacementTeacher[] = eligible
        .filter(isRetiredCandidate)
        .sort(compareById)
        .map(c => ({
            kind: 'retired_general',
            id: c.id,
            age: c.age,
            specialty: c.specialty,
            isNearOld: c.age >= ELDER_AGE_THRESHOLD,
        }));

    const teachers: ReplacementTeacher[] = [...gacha, ...retired].slice(0, REPLACEMENT_TEACHER_MAX);

    if (teachers.length === 0) {
        return { teachers: [], reason: 'NO_CANDIDATE' };
    }
    return { teachers, reason: 'OK' };
}
