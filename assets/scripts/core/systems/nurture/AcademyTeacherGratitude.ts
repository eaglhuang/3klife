/**
 * AcademyTeacherGratitude — 結業「師恩」：羈絆最高的那位教官（純邏輯，不依賴 cc）。
 *
 * 結業時從各教官的羈絆中挑出最高者，記成師恩：只存教官 id 與羈絆值。
 * - 羈絆相同時取 mentorId 字典序最前的，確保同輸入同輸出。
 * - 沒有任何教官，或最高羈絆為 0，回傳 null（沒有師恩）。
 * 存進 GameAcademySaveStore 的紀錄欄位 teacherGratitude；舊存檔缺欄位讀回 null。
 */

import { BOND_HARD_MAX } from './AcademyMentorGratitude';

export interface AcademyTeacherGratitude {
    /** 師恩教官 id */
    readonly mentorId: string;
    /** 結業時的羈絆值（0～100 整數） */
    readonly bond: number;
}

/** 教官羈絆一筆（與 AcademyMentorGratitude 的 entries 同形） */
export interface AcademyTeacherBondEntry {
    readonly mentorId: string;
    readonly bond: number;
}

function cleanBond(value: unknown): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(BOND_HARD_MAX, Math.floor(value)));
}

/** 由教官羈絆挑出師恩：羈絆最高者；同分取 mentorId 最小者；全為 0 或沒有教官回傳 null。輸入不被改動。 */
export function pickTeacherGratitude(entries: readonly AcademyTeacherBondEntry[]): AcademyTeacherGratitude | null {
    let best: AcademyTeacherGratitude | null = null;
    for (const e of entries) {
        if (!e || typeof e.mentorId !== 'string' || e.mentorId === '') continue;
        const bond = cleanBond(e.bond);
        if (bond <= 0) continue;
        if (!best || bond > best.bond || (bond === best.bond && e.mentorId < best.mentorId)) {
            best = { mentorId: e.mentorId, bond };
        }
    }
    return best;
}

/** 讀回存檔的師恩欄位：缺值或格式壞掉回傳 null（舊存檔即為空） */
export function readTeacherGratitude(raw: unknown): AcademyTeacherGratitude | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.mentorId !== 'string' || r.mentorId === '') return null;
    const bond = cleanBond(r.bond);
    return bond > 0 ? { mentorId: r.mentorId, bond } : null;
}
