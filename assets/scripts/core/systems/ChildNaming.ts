/**
 * ChildNaming — 玩家幫新生兒取名（PROG-2-12429，不依賴 cc）
 *
 * 規則：2 到 4 個字、要跟著父或母的姓（血脈配對看姓）、不可含擋字；空白＝用預設名。每個孩子只取一次。
 * 存檔只多一個可省略欄位 namedByPlayer，舊存檔沒有就當還沒取過。
 */
import namesData from '../../../resources/data/beauty-contest/beauty-contest-names.json';
import { surnameOf } from './VirtualAncestorGenerator';

export const CHILD_NAME_MIN = 2;
export const CHILD_NAME_MAX = 4;

const BLOCKED = (namesData as unknown as { blockedSubstrings: string[] }).blockedSubstrings;
const UNKNOWN_SURNAME = '某';
const GIVEN: Readonly<Record<'男' | '女', readonly string[]>> = {
    男: ['彥', '衡', '昭', '霖', '謙', '朗', '小虎', '承志'],
    女: ['蘭', '婉', '瑤', '芷', '嫻', '容', '小荷', '若英'],
};

export type ChildNameError = 'tooShort' | 'tooLong' | 'surname' | 'blocked';

export interface ChildNameContext {
    childId: string;
    gender: string | undefined;
    fatherName?: string;
    motherName?: string;
}

/** 可以跟的姓（父在前）；父母都沒有可辨的姓就不限 */
export function childSurnames(ctx: ChildNameContext): string[] {
    const list = [ctx.fatherName, ctx.motherName].map((n) => surnameOf(n)).filter((s) => s && s !== UNKNOWN_SURNAME);
    return Array.from(new Set(list));
}

/** 第 turn 個建議名（turn 0＝預設名）；同一個孩子每次算出來一樣 */
export function suggestChildName(ctx: ChildNameContext, turn = 0): string {
    const pool = GIVEN[ctx.gender === '女' ? '女' : '男'];
    let seed = 0;
    for (const ch of ctx.childId) seed = (seed * 31 + ch.charCodeAt(0)) % 9973;
    const surname = childSurnames(ctx)[0] ?? '';
    const given = pool[(seed + turn) % pool.length];
    // 沒有可用的姓時補成兩個字以上
    return surname ? `${surname}${given}` : `阿${given}`;
}

export function resolveChildName(input: string, ctx: ChildNameContext): { ok: true; name: string } | { ok: false; reason: ChildNameError } {
    const name = (input ?? '').replace(/\s+/g, '');
    if (!name) return { ok: true, name: suggestChildName(ctx) };
    const length = Array.from(name).length;
    if (length < CHILD_NAME_MIN) return { ok: false, reason: 'tooShort' };
    if (length > CHILD_NAME_MAX) return { ok: false, reason: 'tooLong' };
    if (BLOCKED.some((b) => name.includes(b))) return { ok: false, reason: 'blocked' };
    const surnames = childSurnames(ctx);
    if (surnames.length > 0 && !surnames.some((s) => name.startsWith(s) && name.length > s.length)) return { ok: false, reason: 'surname' };
    return { ok: true, name };
}
