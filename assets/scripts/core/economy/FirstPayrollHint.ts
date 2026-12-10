// @spec-source → 首年目標清單 PROG-2-10062 的新手引導（12/08 衝刺第 8 題：首次欠薪白話說明）
/**
 * FirstPayrollHint — 第一次季末發薪時要不要顯示「欠薪會掉忠誠」的白話說明（純邏輯，不依賴 cc）。
 *
 * 規則：玩家第一次收到發薪結算（不論有沒有人欠薪）就給一句說明，之後不再出現。
 * 「已顯示」旗標由呼叫端保存（存檔欄位），本函式只做判斷，不寫存檔。
 */
import type { SeasonPayrollReport } from './SeasonPayrollRule';

/** 白話說明文字的 i18n key（分檔 parts/T08.*.json） */
export const FIRST_PAYROLL_HINT_KEY = 'year1.payroll.first_hint';

/** 這次結算要不要出說明：有發薪報告、而且還沒出過 */
export function shouldShowFirstPayrollHint(report: SeasonPayrollReport | null | undefined, alreadyShown: boolean): boolean {
    return !alreadyShown && report !== null && report !== undefined;
}
