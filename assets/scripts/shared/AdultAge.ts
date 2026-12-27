// @spec-source → 總PM 2026-12-26 成年閘門；12/27 23:20 第 4 件：提親未滿 18 歲在共用規則與伺服器都擋（PROG-2-12717）
/**
 * AdultAge — 成年判定的共用規則（客戶端 AdultGate 與伺服器命令裁決共用同一份）。
 * 未滿 18＝未成年；年齡不明一律不算成年。
 * Unity 對照：像放在共用 asmdef 的靜態規則類，客戶端與伺服器編同一份。
 */
import type { CommandRecord } from './api/ServerProtocol';
import { API_ERRORS } from './api/ApiErrors';

export const ADULT_ONLY_AGE = 18;

export function isAdultAge(age: unknown): boolean {
    return typeof age === 'number' && Number.isFinite(age) && age >= ADULT_ONLY_AGE;
}

/**
 * 伺服器裁決提親命令：結緣（bond）納配偶、對象年齡已知且未滿 18 → 回 E364（FAMILY_SPOUSE_NOT_ELIGIBLE）。
 * 年齡不明不擋（舊存檔可能沒上傳名冊；客戶端本來就把不明當未成年）。其他來源的配偶由規則生成，不在這裡判。
 */
export function spouseAgeRejectCode(record: CommandRecord, ageOf: (generalId: string) => number | undefined): string | undefined {
    if (record.name !== 'family.enrollSpouse') return undefined;
    const args = (record.args ?? {}) as Record<string, unknown>;
    if (args.source !== 'bond' || typeof args.generalId !== 'string') return undefined;
    const age = ageOf(args.generalId);
    if (age === undefined) return undefined;
    return isAdultAge(age) ? undefined : API_ERRORS.FAMILY_SPOUSE_NOT_ELIGIBLE.code;
}
