/**
 * AcademyFinalAllocation.ts — 學府期末加點與奧義（PROG-2-12507）
 *
 * 結業前最後一次分配：剩餘技能點＋知識點合併成「期末點」，1 點＝1 屬性，
 * 五維自由分配，單項上限 +30。畢業評級 A 以上解鎖 1 個奧義：
 * 有固有技能就升級固有技能，否則給專屬技能。數值由 PM 定。
 *
 * 純函式、不改存檔格式；呼叫端在結業時把 finalize 的結果套到武將上。
 */
import type { AcademyStatKey, AcademyStats } from './AcademyTypes';
import type { AcademyGrade } from './AcademyGraduation';

/** 1 期末點換 1 屬性（PM 定） */
export const FINAL_ALLOC_POINT_TO_STAT = 1;
/** 單項加點上限（PM 定） */
export const FINAL_ALLOC_PER_STAT_CAP = 30;
/** 解鎖奧義所需最低評級（PM 定） */
export const FINAL_ALLOC_OUGI_MIN_GRADE: AcademyGrade = 'A';

export const FINAL_ALLOC_STAT_KEYS: readonly AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];

const GRADE_RANK: Readonly<Record<AcademyGrade, number>> = { C: 1, B: 2, A: 3, S: 4 };

export interface AcademyFinalAllocInput {
    /** 剩餘技能點 */
    readonly skillPoints: number;
    /** 剩餘知識點 */
    readonly knowledgePoints: number;
}

export interface AcademyFinalAllocState {
    /** 期末點總數 */
    readonly totalPoints: number;
    /** 各項已分配點數 */
    readonly alloc: Readonly<Record<AcademyStatKey, number>>;
}

function toCount(v: number): number {
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function zeroAlloc(): Record<AcademyStatKey, number> {
    return { str: 0, lea: 0, int: 0, pol: 0, cha: 0 };
}

export function createFinalAllocState(input: AcademyFinalAllocInput): AcademyFinalAllocState {
    return { totalPoints: toCount(input.skillPoints) + toCount(input.knowledgePoints), alloc: zeroAlloc() };
}

export function usedPointsOf(state: AcademyFinalAllocState): number {
    return FINAL_ALLOC_STAT_KEYS.reduce((s, k) => s + state.alloc[k], 0);
}

export function remainingPointsOf(state: AcademyFinalAllocState): number {
    return state.totalPoints - usedPointsOf(state);
}

export function canAddPoint(state: AcademyFinalAllocState, key: AcademyStatKey): boolean {
    return remainingPointsOf(state) > 0 && state.alloc[key] * FINAL_ALLOC_POINT_TO_STAT < FINAL_ALLOC_PER_STAT_CAP;
}

export function canRemovePoint(state: AcademyFinalAllocState, key: AcademyStatKey): boolean {
    return state.alloc[key] > 0;
}

/** 調整某項點數（正加負減），超出可用或上限的部分自動截掉 */
export function adjustFinalAlloc(state: AcademyFinalAllocState, key: AcademyStatKey, delta: number): AcademyFinalAllocState {
    const d = Math.trunc(delta);
    if (!d) return state;
    const cur = state.alloc[key];
    const capPoints = Math.floor(FINAL_ALLOC_PER_STAT_CAP / FINAL_ALLOC_POINT_TO_STAT);
    const next = d > 0
        ? Math.min(cur + d, capPoints, cur + remainingPointsOf(state))
        : Math.max(0, cur + d);
    if (next === cur) return state;
    return { totalPoints: state.totalPoints, alloc: { ...state.alloc, [key]: next } };
}

export function resetFinalAlloc(state: AcademyFinalAllocState): AcademyFinalAllocState {
    return { totalPoints: state.totalPoints, alloc: zeroAlloc() };
}

/** 加點後的五維 */
export function applyFinalAlloc(stats: AcademyStats, state: AcademyFinalAllocState): AcademyStats {
    const out = { ...stats };
    for (const k of FINAL_ALLOC_STAT_KEYS) out[k] = (out[k] ?? 0) + state.alloc[k] * FINAL_ALLOC_POINT_TO_STAT;
    return out;
}

export type AcademyOugiKind = 'innate_upgrade' | 'exclusive_skill';

export interface AcademyOugiInput {
    readonly grade: AcademyGrade;
    /** 武將固有技能 id（沒有專屬奧義時才升級） */
    readonly innateSkillId?: string | null;
    /** 專屬奧義 id；有就直接送專屬奧義（總PM 12/22 裁定） */
    readonly exclusiveSkillId?: string | null;
}

export interface AcademyOugiResult {
    readonly unlocked: boolean;
    readonly kind: AcademyOugiKind | null;
    readonly skillId: string | null;
    /** 未解鎖原因 */
    readonly reason: 'grade_too_low' | 'no_skill' | null;
}

/** 評級是否達到結業送奧義的門檻 */
export function ougiGrantAllowed(grade: AcademyGrade): boolean {
    return (GRADE_RANK[grade] ?? 0) >= GRADE_RANK[FINAL_ALLOC_OUGI_MIN_GRADE];
}

export function resolveAcademyOugi(input: AcademyOugiInput): AcademyOugiResult {
    if (!ougiGrantAllowed(input.grade)) {
        return { unlocked: false, kind: null, skillId: null, reason: 'grade_too_low' };
    }
    if (input.exclusiveSkillId) {
        return { unlocked: true, kind: 'exclusive_skill', skillId: input.exclusiveSkillId, reason: null };
    }
    if (input.innateSkillId) {
        return { unlocked: true, kind: 'innate_upgrade', skillId: input.innateSkillId, reason: null };
    }
    return { unlocked: false, kind: null, skillId: null, reason: 'no_skill' };
}
