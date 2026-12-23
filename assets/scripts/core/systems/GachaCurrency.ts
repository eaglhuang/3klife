// @spec-source → 轉蛋系統.md §貨幣系統、§單抗 / 10 連 UI 流程、§I 名詞（靈玉 / 銅錢符 / 求籤令）；PROG-2-0336（WBS GCH-04）
/**
 * GachaCurrency — 轉蛋貨幣分流與扣款規則（純邏輯，不依賴 cc）
 *
 * 規則：
 *   - 靈玉（付費）：三國名將池、支援卡池、限定池皆可用（限定池為暫定，見 PROG-2-0336）。
 *   - 銅錢符（免費）：僅常設池可用，限定池不支援。
 *   - 求籤令：定向道具，不作為抽卡幣；指定一位 SSR，最多 100 抽內必出該角色。
 *   - 單抽 150、十連九折 1350（靈玉與銅錢符都一樣，使用者 2026-12-20 裁定，PROG-2-12540）；餘額不足直接拒絕（不自動補款）。
 *
 * 本檔只定義規則，不碰錢包；錢包接線見 GachaFlowCoordinator（PROG-2-1094）。
 *
 * Unity 對照：像 ScriptableObject 的 Shop 規則表——先查「這個幣能不能買這個櫃」，
 * 再查「錢夠不夠」，兩關都過才扣款。
 */

export type GachaCurrencyType = 'SPIRIT_JADE' | 'BRONZE_CHARM';
export type GachaPoolKind = 'HERO' | 'SUPPORT' | 'LIMITED';

export const GACHA_SINGLE_PULL_COST = 150;
/** 十連九折（靈玉與銅錢符相同，使用者 2026-12-20 裁定）；與 gacha-main-pools.json 的 tenCost、gacha-reward-pools.json 的 price.gems.ten 一致 */
export const GACHA_TEN_PULL_COST = 1350;
/** 求籤令定向保底：最多 100 抽內必出目標 SSR */
export const DIRECTED_PITY_CAP = 100;

const POOL_ACCEPTS: Readonly<Record<GachaCurrencyType, Readonly<Record<GachaPoolKind, boolean>>>> = Object.freeze({
    SPIRIT_JADE: { HERO: true, SUPPORT: true, LIMITED: true },
    BRONZE_CHARM: { HERO: true, SUPPORT: true, LIMITED: false },
});

export function isPoolAcceptingCurrency(currency: GachaCurrencyType, pool: GachaPoolKind): boolean {
    return POOL_ACCEPTS[currency][pool];
}

/** 單抽 ×1 = 150；十連 1350（九折，靈玉與銅錢符相同）；其他次數依單抽價計。currency 保留給日後兩種貨幣分開定價 */
export function quoteGachaCost(drawCount: number, currency: GachaCurrencyType = 'BRONZE_CHARM'): number {
    void currency;
    const count = Math.max(0, Math.floor(Number.isFinite(drawCount) ? drawCount : 0));
    if (count === 10) return GACHA_TEN_PULL_COST;
    return count * GACHA_SINGLE_PULL_COST;
}

/**
 * 十連裡用券抵掉幾抽後，剩下抽數的靈玉價：每抽＝十連價 ÷ 10（135），用幾張券就少付幾抽（使用者 2026-12-22 裁定）。
 * 與伺服器 poolPriceOf(…, tenPull=true) 同一條算式。
 */
export function quoteTenPullRest(restCount: number, tenCost: number = GACHA_TEN_PULL_COST): number {
    return Math.ceil((tenCost * Math.max(0, restCount)) / 10);
}

export type GachaSpendRejectReason = 'POOL_NOT_ALLOWED' | 'INSUFFICIENT';

export interface GachaSpendCheck {
    ok: boolean;
    reason?: GachaSpendRejectReason;
    /** 不足時的差額 */
    shortfall: number;
}

export function checkGachaSpend(
    currency: GachaCurrencyType,
    pool: GachaPoolKind,
    drawCount: number,
    balance: number,
): GachaSpendCheck {
    if (!isPoolAcceptingCurrency(currency, pool)) {
        return { ok: false, reason: 'POOL_NOT_ALLOWED', shortfall: 0 };
    }
    const cost = quoteGachaCost(drawCount, currency);
    const have = Number.isFinite(balance) ? Math.max(0, balance) : 0;
    if (have < cost) {
        return { ok: false, reason: 'INSUFFICIENT', shortfall: cost - have };
    }
    return { ok: true, shortfall: 0 };
}

/** 求籤令定向保底狀態：目前鎖定的目標 SSR 與其之後已抽次數 */
export interface DirectedPityState {
    targetId: string | null;
    pullsSinceTarget: number;
}

export function createDirectedPity(): DirectedPityState {
    return { targetId: null, pullsSinceTarget: 0 };
}

/** 使用一張求籤令鎖定目標；已有目標時改鎖新目標並重新計數 */
export function activateDirectedPity(targetId: string): DirectedPityState {
    if (!targetId) throw new Error('[GachaCurrency] 求籤令目標不可為空');
    return { targetId, pullsSinceTarget: 0 };
}

/** 下一抽是否必須出目標（已抽滿 100 抽仍未出，則下一抽保底） */
export function isDirectedPityDue(state: DirectedPityState): boolean {
    return state.targetId !== null && state.pullsSinceTarget + 1 >= DIRECTED_PITY_CAP;
}

/** 一抽結束後推進定向保底計數；抽到目標即清空（回到無目標） */
export function advanceDirectedPity(state: DirectedPityState, pulledId: string): DirectedPityState {
    if (state.targetId === null) return state;
    if (pulledId === state.targetId) return createDirectedPity();
    return { targetId: state.targetId, pullsSinceTarget: state.pullsSinceTarget + 1 };
}

/** 錢包裡的抽卡幣：靈玉存在 gems、銅錢符存在 bronze */
export type GachaWalletCoin = 'gems' | 'bronze';

/**
 * 選扣款幣別（PROG-2-1094）：池子收銅錢符且夠付時先扣免費的銅錢符，否則扣靈玉；
 * 兩者都不夠回傳 null，呼叫端提示不足、不扣款。
 */
export function pickGachaCurrency(
    pool: GachaPoolKind,
    drawCount: number,
    wallet: { readonly gems: number; readonly bronze: number },
): { coin: GachaWalletCoin; cost: number } | null {
    if (checkGachaSpend('BRONZE_CHARM', pool, drawCount, wallet.bronze).ok) return { coin: 'bronze', cost: quoteGachaCost(drawCount, 'BRONZE_CHARM') };
    if (checkGachaSpend('SPIRIT_JADE', pool, drawCount, wallet.gems).ok) return { coin: 'gems', cost: quoteGachaCost(drawCount, 'SPIRIT_JADE') };
    return null;
}

export interface RedFacePayment {
    /** 召喚券張數（一抽一張） */
    readonly tickets: number;
    /** 靈玉數（十連剩下的抽數每抽 135；單抽 150） */
    readonly gems: number;
}

/**
 * 紅顏池扣款拆分（12/09 PM 裁定）：有幾張券先用幾張，不足的抽數用靈玉補。
 * 例：十連只有 3 張券 → 扣 3 張券＋靈玉 945（7 抽 × 135）。靈玉不夠回 null。
 */
export function pickRedFaceCurrency(
    drawCount: number,
    wallet: { readonly tickets: number; readonly gems: number },
): RedFacePayment | null {
    const count = Math.max(0, Math.floor(Number.isFinite(drawCount) ? drawCount : 0));
    const tickets = Math.min(Math.max(0, wallet.tickets ?? 0), count);
    const gems = count === 10 ? quoteTenPullRest(count - tickets) : quoteGachaCost(count - tickets, 'SPIRIT_JADE');
    if ((wallet.gems ?? 0) < gems) return null;
    return { tickets, gems };
}

/** 扣款前確認文字：寫清楚各扣多少（只列用到的貨幣） */
export function describeRedFacePayment(drawCount: number, payment: RedFacePayment): string {
    const parts: string[] = [];
    if (payment.tickets > 0) parts.push(`召喚券 ${payment.tickets} 張`);
    if (payment.gems > 0) parts.push(`靈玉 ${payment.gems}`);
    return `本次 ${drawCount} 抽將扣：${parts.join('＋') || '無'}`;
}
