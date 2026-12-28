// @spec-source → 總PM 2026-12-26 成年閘門；12/27 23:20 第 4 件；12/28 11:41／12:34 提親雙方滿 20、另一方選 A（PROG-2-12717）
/**
 * AdultAge — 成年判定的共用規則（客戶端 AdultGate 與伺服器命令裁決共用同一份）。
 * 喝酒、單挑、浪漫類（提親與所有婚配）都是滿 18（使用者 12/28 21:04 定案）。年齡不明一律不算。
 * Unity 對照：像放在共用 asmdef 的靜態規則類，客戶端與伺服器編同一份。
 */
import type { CommandRecord } from './api/ServerProtocol';
import { API_ERRORS } from './api/ApiErrors';

export const ADULT_ONLY_AGE = 18;
/** 浪漫類（提親、所有婚配）的年齡：雙方滿 18（使用者 12/28 21:04 定案，取代總PM 的 20） */
export const ROMANCE_AGE = 18;

const knownAge = (age: unknown): age is number => typeof age === 'number' && Number.isFinite(age);

export function isAdultAge(age: unknown): boolean {
    return knownAge(age) && age >= ADULT_ONLY_AGE;
}

export function isRomanceAge(age: unknown): boolean {
    return knownAge(age) && age >= ROMANCE_AGE;
}

/** 判定提親要的事實：查不到的欄位就是不知道，不知道不擋 */
export interface SpouseFacts {
    age?: number;
    /** 父母 id（名冊 fatherId／motherId 或家族紀錄 parentIds） */
    parentIds?: readonly string[];
    /** 已婚（已是家族配偶等） */
    married?: boolean;
}

/** 親屬：一方是另一方的父母，或兩人有同一位父母 */
export function isKin(aId: string, a: SpouseFacts | undefined, bId: string, b: SpouseFacts | undefined): boolean {
    const pa = a?.parentIds ?? [];
    const pb = b?.parentIds ?? [];
    return pa.includes(bId) || pb.includes(aId) || pa.some((p) => p && pb.includes(p));
}

/**
 * 伺服器裁決提親命令：結緣（bond）納配偶。對象年齡已知且未滿 18 → E364（FAMILY_SPOUSE_NOT_ELIGIBLE）。
 * 多帶另一方（partnerId，當家以外的我方武將）時，另一方也要滿 18、雙方未婚、不是親屬、不是同一人。
 * 年齡不明不擋（舊存檔可能沒上傳名冊；客戶端本來就把不明當未成年）。其他來源的配偶由規則生成，不在這裡判。
 */
export function spouseAgeRejectCode(record: CommandRecord, factsOf: (generalId: string) => SpouseFacts | undefined): string | undefined {
    if (record.name !== 'family.enrollSpouse') return undefined;
    const args = (record.args ?? {}) as Record<string, unknown>;
    if (args.source !== 'bond' || typeof args.generalId !== 'string') return undefined;
    const reject = API_ERRORS.FAMILY_SPOUSE_NOT_ELIGIBLE.code;
    const target = factsOf(args.generalId);
    if (knownAge(target?.age) && !isRomanceAge(target?.age)) return reject;
    if (!('partnerId' in args) || args.partnerId === undefined) return undefined;
    const partnerId = args.partnerId;
    if (typeof partnerId !== 'string' || !partnerId || partnerId === args.generalId) return reject;
    const partner = factsOf(partnerId);
    if (knownAge(partner?.age) && !isRomanceAge(partner?.age)) return reject;
    if (target?.married || partner?.married) return reject;
    return isKin(args.generalId, target, partnerId, partner) ? reject : undefined;
}
