import { normalizeGachaPity, normalizeGachaPityBook, type GachaPityState } from './GachaDraw';

/**
 * 傳承卡轉蛋接線（純函式，不依賴 cc）。
 *
 * - 抽券：任務成就給抽券（lineageTickets），抽一次扣一張；不足不可抽。
 * - 保底：沿用共用轉蛋的保底表 gachaPity（GachaDraw 的 GachaPityBook），以專屬池 id 記帳，不另造一套計數。
 *   舊存檔若 gachaPity 缺此池，退回 1.2.0 補的 lineageGachaPity（同樣經 normalizeGachaPity 正規化）。
 * - 抽卡本身的池子內容、價格與抽率尚未定（PM 裁定），本模組只做「抽券與保底計數」，不決定抓到哪張卡。
 */

/** 傳承卡專屬池在共用保底表中的 id */
export const LINEAGE_CARD_POOL_ID = 'lineage-card';

export interface LineageCardGachaSave {
    gachaPity?: unknown;
    lineageGachaPity?: unknown;
    lineageTickets?: unknown;
}

function count(value: unknown): number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}

/** 目前抽券數（舊檔缺欄位視為 0） */
export function lineageTicketCount(save: LineageCardGachaSave): number {
    return count(save.lineageTickets);
}

/** 任務成就給抽券：只增不減，n 非正整數則不變 */
export function grantLineageTickets<T extends LineageCardGachaSave>(save: T, n: number): T {
    if (!Number.isInteger(n) || n <= 0) return save;
    return { ...save, lineageTickets: lineageTicketCount(save) + n };
}

/** 抽一次：扣一張券並把傳承卡池保底 +1；券不足回傳 null（不改存檔） */
export function spendLineageTicketForPull<T extends LineageCardGachaSave>(save: T): T | null {
    const tickets = lineageTicketCount(save);
    if (tickets <= 0) return null;
    const book = normalizeGachaPityBook(save.gachaPity);
    const current = lineageGachaPityState(save);
    const nextState: GachaPityState = { ...current, pullCount: current.pullCount + 1 };
    return {
        ...save,
        lineageTickets: tickets - 1,
        gachaPity: { ...book, [LINEAGE_CARD_POOL_ID]: nextState },
    };
}

/** 傳承卡池目前的保底狀態：共用保底表有就用它，沒有才退回 lineageGachaPity（皆經共用正規化） */
export function lineageGachaPityState(save: LineageCardGachaSave): GachaPityState {
    const book = normalizeGachaPityBook(save.gachaPity);
    if (book[LINEAGE_CARD_POOL_ID] !== undefined) return normalizeGachaPity(book[LINEAGE_CARD_POOL_ID]);
    return normalizeGachaPity(save.lineageGachaPity ?? { pullCount: 0 });
}

/** 一張傳承卡在池中的權重（池內容未定前由呼叫端傳入；空池＝不能抽） */
export interface LineageCardPoolEntry {
    readonly cardId: string;
    readonly weight: number;
}

export type LineageCardPullResult<T> =
    | { readonly ok: true; readonly save: T; readonly cardId: string }
    | { readonly ok: false; readonly reason: 'NO_TICKET' | 'POOL_EMPTY' };

/** 任務成就給抽券：每個新解鎖成就給 perAchievement 張（非正整數視為 1）。回傳要加的張數，不改存檔。 */
export function ticketsForNewAchievements(newAchievementIds: readonly string[], perAchievement = 1): number {
    const per = Number.isInteger(perAchievement) && perAchievement > 0 ? perAchievement : 1;
    return newAchievementIds.length * per;
}

/**
 * 抽一次傳承卡：先檢查池與券（池空或沒券都不扣、不計保底），再扣券、保底 +1，依權重抽出一張。
 * rng 回傳 [0,1)；權重非正的條目不會被抽到。
 */
export function pullLineageCard<T extends LineageCardGachaSave>(
    save: T,
    pool: readonly LineageCardPoolEntry[],
    rng: () => number,
): LineageCardPullResult<T> {
    const weighted = pool.filter((e) => Number.isFinite(e.weight) && e.weight > 0);
    if (weighted.length === 0) return { ok: false, reason: 'POOL_EMPTY' };
    const next = spendLineageTicketForPull(save);
    if (next === null) return { ok: false, reason: 'NO_TICKET' };
    const total = weighted.reduce((sum, e) => sum + e.weight, 0);
    let roll = Math.min(Math.max(rng(), 0), 0.999999999) * total;
    for (const entry of weighted) {
        roll -= entry.weight;
        if (roll < 0) return { ok: true, save: next, cardId: entry.cardId };
    }
    return { ok: true, save: next, cardId: weighted[weighted.length - 1].cardId };
}

/**
 * 成就給券的獨立入口（PM 12/18 裁定：LobbyScene 只由直屏組改，本模組只提供函式）。
 * 呼叫點請求：結業後解鎖成就處呼叫一行，把 `newAchievementIds`（settleAcademyAchievements 的回傳）傳入並寫回存檔。
 * 空陣列回傳原存檔（同一物件）；否則回傳加上抽券的新物件。
 */
export function grantLineageTicketOnAchievement<T extends LineageCardGachaSave>(save: T, newAchievementIds: readonly string[], perAchievement = 1): T {
    const n = ticketsForNewAchievements(newAchievementIds, perAchievement);
    return n > 0 ? grantLineageTickets(save, n) : save;
}
