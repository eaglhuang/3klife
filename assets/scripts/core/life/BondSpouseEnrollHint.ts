/**
 * BondSpouseEnrollHint.ts — 結緣提親成功後，結果頁主句依「納入家眷」的原因決定（r46-d / r47）
 *
 * 好感不足（affinity-low）：主句改用新鍵 ui.bonding.proposal.result.enrollAffinity_r47（只講好感，「好感還不夠」），不提家族名額、不說「住不下」（r47）。
 * 名額已滿（cap-reached）及其餘原因：沿用呼叫端既有主句（「家裡現在住不下，改天再說吧。」），不改。
 * 好感句為 r47 新鍵，申請檔 i18n-requests/PROG-r47-bond-spouse.json。
 */

export const BOND_SPOUSE_AFFINITY_LINE_KEY = 'ui.bonding.proposal.result.enrollAffinity_r47';
export const BOND_SPOUSE_AFFINITY_LINE_FALLBACK = '{0}點頭了，但好感還不夠，暫時不能納入家眷';

export type BondSpouseEnrollTr = (key: string, fallback: string, ...args: string[]) => string;

/** 提親成功時的結果頁主句：好感不足改說好感句，其餘回傳呼叫端既有主句 */
export function bondSpouseSuccessLine(
    reason: string | undefined,
    name: string,
    tr: BondSpouseEnrollTr,
    existingLine: string,
): string {
    if (reason !== 'affinity-low') return existingLine;
    return tr(BOND_SPOUSE_AFFINITY_LINE_KEY, BOND_SPOUSE_AFFINITY_LINE_FALLBACK, name);
}
