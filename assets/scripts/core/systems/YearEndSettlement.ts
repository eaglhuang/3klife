/**
 * YearEndSettlement — 年終賞賜在歲末結算當下就入帳，典禮只負責顯示（賞賜不可消失）。
 * 入帳仍走 grantKey 防重領；這裡只把本次結果放在模組層，畫面重建後典禮補開、顯示同一份金額。
 * 不進存檔：關掉遊戲後錢已入帳，只是不重播典禮。
 */
import type { YearEndRankingResult } from './YearEndRankingService';
import type { YearEndClaimOutcome } from './YearEndCeremonyReward';

export type YearEndCredit = (result: YearEndRankingResult) => Promise<YearEndClaimOutcome>;

export interface YearEndSettlement {
    readonly year: number;
    readonly result: YearEndRankingResult;
    claim: Promise<YearEndClaimOutcome>;
    /** 典禮已經播完（或跳過），重建畫面後不再重播 */
    watched: boolean;
}

/** 以家族識別分開，開新局不會串到上一局 */
const byGame = new Map<string, YearEndSettlement>();

/** 每次歲末結算都重算、重送（讀回舊檔重跑同一年也要發；沒回滾的話 grantKey 會擋掉重複） */
export function settleYearEnd(gameId: string, year: number, build: () => YearEndRankingResult, credit: YearEndCredit): YearEndSettlement {
    const result = build();
    const entry: YearEndSettlement = { year, result, claim: credit(result), watched: false };
    byGame.set(gameId, entry);
    return entry;
}

export function yearEndSettlementOf(gameId: string): YearEndSettlement | null {
    return byGame.get(gameId) ?? null;
}

/** 還沒看完典禮的年份；沒有回 0 */
export function unwatchedCeremonyYear(gameId: string): number {
    const held = byGame.get(gameId);
    return held && !held.watched ? held.year : 0;
}

/**
 * 典禮沒走完就被關掉的年份（沒有回 0）：上一年有典禮分數、榮譽牆卻沒歸檔（歸檔在典禮播完才做）。
 * 只看上一年，更早缺的不補。
 */
export function unfinishedCeremonyYear(
    record: { readonly year: number } | null,
    currentYear: number,
    archivedYears: readonly number[],
): number {
    return record && record.year === currentYear - 1 && archivedYears.indexOf(record.year) < 0 ? record.year : 0;
}

/** 重啟後已經補發成功（或確認領過）的年份，同一次執行不再重送 */
const confirmed = new Set<string>();

/**
 * 歲末入帳失敗又沒按「收下」時，下次進大廳再試一次（grantKey 不會重發）。
 * 同一次執行：拿手上的結果重送。關過遊戲：用存檔裡上一次典禮的年份與分數重算名次，只補前一年；
 * 沒有典禮分數的舊存檔不補；發放紀錄已滿、無法確認有沒有發過時也不補。黑馬獎要比更早一年的分數，重啟後無從重算，不在補發範圍。
 */
export async function retryYearEndCredit(
    gameId: string,
    record: { readonly year: number; readonly score: number } | null,
    currentYear: number,
    rebuild: (year: number, score: number) => YearEndRankingResult,
    credit: YearEndCredit,
    mayResend: (year: number) => boolean = () => true,
): Promise<void> {
    const held = byGame.get(gameId);
    if (held && held.year === record?.year) {
        held.claim = collectYearEndOutcome(held, held.result, credit);
        await held.claim;
        return;
    }
    if (!record || record.year !== currentYear - 1) return;
    const key = `${gameId}:${record.year}`;
    if (confirmed.has(key) || !mayResend(record.year)) return;
    if ((await credit(rebuild(record.year, record.score))).ok) confirmed.add(key);
}

/** 「收下賞賜」要顯示的結果：先用結算當下那次；那次沒全部入帳就再領一次（grantKey 不會重發），金額合併 */
export async function collectYearEndOutcome(entry: YearEndSettlement | null, result: YearEndRankingResult, credit: YearEndCredit): Promise<YearEndClaimOutcome> {
    const first = entry && entry.year === result.year ? await entry.claim : null;
    if (first?.ok) return first;
    const retry = await credit(result);
    return first ? { ...retry, alreadyClaimed: false, silver: first.silver + retry.silver, gems: first.gems + retry.gems } : retry;
}
