/**
 * OutingParty — 出巡組隊（PROG-2-12591，純邏輯，不 import 'cc'）
 *
 * 規則（混合版定案 1220）：
 * - 該種任務完成 5 次升 2 人、15 次升 3 人（4、5 人預留，門檻待補）。
 * - 次數由呼叫端從既有任務完成紀錄算出傳入，不新增存檔欄位。
 * - 每位隊員貢獻 1 張專長卡；每段選項數 = 人數 + 2，上限 5。
 * - 隊上最高智力 >= 看穿門檻（草案 80）時，可先看穿下一張卡。
 */
export const PARTY_UNLOCK_TIERS: Array<{ size: number; completions: number }> = [
    { size: 2, completions: 5 },
    { size: 3, completions: 15 },
];
export const PARTY_HARD_MAX = 5;
export const MAX_OPTIONS = 5;
export const FORESIGHT_INT = 80;

export interface PartyMember { name: string; int: number; specialtyCardId?: string }

/** 完成次數可帶的人數上限（1～3；4、5 人預留） */
export function maxPartySize(completions: number): number {
    let size = 1;
    for (const t of PARTY_UNLOCK_TIERS) if (completions >= t.completions) size = t.size;
    return Math.min(size, PARTY_HARD_MAX);
}

/** 實際編隊：超過上限的隊員截掉（保留前面的人），至少 1 人 */
export function formParty(members: PartyMember[], completions: number): PartyMember[] {
    return members.slice(0, Math.max(1, maxPartySize(completions)));
}

/** 每段選項數 = 人數 + 2，上限 5 */
export function optionCount(partySize: number): number {
    return Math.min(MAX_OPTIONS, Math.max(1, partySize) + 2);
}

/** 專長卡：每位隊員 1 張（沒有就略過） */
export function specialtyCards(party: PartyMember[]): string[] {
    return party.filter(m => !!m.specialtyCardId).map(m => m.specialtyCardId as string);
}

/** 看穿下一張卡：隊上最高智力達門檻 */
export function canForesee(party: PartyMember[], threshold: number = FORESIGHT_INT): boolean {
    return party.some(m => m.int >= threshold);
}

/** 距離下一個人數門檻還差幾次（已滿回 0） */
export function completionsToNextTier(completions: number): number {
    for (const t of PARTY_UNLOCK_TIERS) if (completions < t.completions) return t.completions - completions;
    return 0;
}
