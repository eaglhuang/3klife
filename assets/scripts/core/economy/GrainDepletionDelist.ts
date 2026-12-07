/**
 * GrainDepletionDelist — 赤字安全閥：糧草見底時強制下架未成交食材（純函式，PROG-2-10980）
 *
 * 規格依據：生活經濟閉環規格書_包18.md §四「赤字安全閥」—「糧草見底時，強制將市場未成交食材下架轉為糧草」。
 *
 * 規則（provisional，數值注入自 grain-depletion-delist.provisional.json）：
 *   - 觸發條件：府庫糧草 ≤ triggerGrainAtOrBelow（預設 0，即見底）。未觸發時回傳原狀態。
 *   - 下架對象：未成交（buyerId、settledAt 皆為 null）且為食物類（isFood 為 true）的掛單。
 *   - 兌換：每筆下架掛單的 count × 兌換率 = 府庫糧草入帳；兌換率沿用 resolveFoodGrainRate
 *     （品目 grainValue 優先，否則退回全域 foodToGrainRatePerUnit），分錄由 convertFoodToGrain 產生。
 *   - 掛單已在上架時由呼叫端扣過背包（見 GeneralAutoListing：扣庫存由呼叫端處理），
 *     因此本函式不產生背包扣貨（不回傳 inventoryChange）。
 *   - 非食物、已成交的掛單保留原樣。
 *
 * 約束：不依賴 cc，不讀檔、不寫存檔、不接畫面。分錄經 applyWalletDeltas 原子套用，守恆由其保證。
 */
import type { EconomySaveSlice, MarketListing } from '../shared-base/SharedBaseTypes';
import { applyWalletDeltas, convertFoodToGrain, resolveFoodGrainRate } from './EconomyWalletModel';
import type { WalletDelta } from './EconomyWalletModel';

export const GRAIN_DEPLETION_DELIST_SCHEMA = 'grain-depletion-delist.v1';

export interface GrainDepletionParams {
    schema: typeof GRAIN_DEPLETION_DELIST_SCHEMA;
    provisional: boolean;
    /** 府庫糧草 ≤ 此值即視為見底。 */
    triggerGrainAtOrBelow: number;
}

/** 驗證資料檔參數；格式不符回傳 null（呼叫端應拒絕啟用，不得以預設值硬補）。 */
export function parseGrainDepletionParams(raw: unknown): GrainDepletionParams | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const src = raw as Record<string, unknown>;
    if (src.schema !== GRAIN_DEPLETION_DELIST_SCHEMA) return null;
    if (typeof src.provisional !== 'boolean') return null;
    if (typeof src.triggerGrainAtOrBelow !== 'number' || !Number.isInteger(src.triggerGrainAtOrBelow) || src.triggerGrainAtOrBelow < 0) return null;
    return {
        schema: GRAIN_DEPLETION_DELIST_SCHEMA,
        provisional: src.provisional,
        triggerGrainAtOrBelow: src.triggerGrainAtOrBelow,
    };
}

export interface GrainDepletionInput {
    eventId: string;
    timestamp: number;
    economy: EconomySaveSlice;
    listings: readonly MarketListing[];
    params: GrainDepletionParams;
    /** 此品目是否為食物類成品（非食物不下架）。 */
    isFood: (itemId: string) => boolean;
    /** 品目自身的糧草兌換值（grainValue）；未設定回傳 undefined，退回全域兌換率。 */
    itemGrainValue: (itemId: string) => number | undefined;
    /** 全域食物兌換率（EconomyWalletParams.foodToGrainRatePerUnit）。 */
    fallbackRate: number;
}

export interface DelistedListing {
    listingId: string;
    itemId: string;
    count: number;
    grainGained: number;
}

export type GrainDepletionResult =
    | {
        ok: true;
        triggered: boolean;
        listings: MarketListing[];
        economy: EconomySaveSlice;
        delisted: DelistedListing[];
        grainGained: number;
        ledger: WalletDelta[];
    }
    | { ok: false; reason: string };

/**
 * 糧草見底時下架未成交食材並轉為府庫糧草。回傳新掛單表與新經濟狀態；不修改輸入。
 * 任一分錄不合法或套用失敗時整批拒絕，呼叫端保留原狀態。
 */
export function applyGrainDepletionDelist(input: GrainDepletionInput): GrainDepletionResult {
    if (!input.eventId) return { ok: false, reason: 'missing-event-id' };
    const keep = input.listings.map((item) => ({ ...item }));
    if (input.economy.treasury.grain > input.params.triggerGrainAtOrBelow) {
        return { ok: true, triggered: false, listings: keep, economy: input.economy, delisted: [], grainGained: 0, ledger: [] };
    }

    const batch: WalletDelta[] = [];
    const delisted: DelistedListing[] = [];
    const removedIds = new Set<string>();
    let grainGained = 0;

    for (const listing of input.listings) {
        if (listing.settledAt !== null || listing.buyerId !== null) continue;
        if (!input.isFood(listing.itemId)) continue;
        const rate = resolveFoodGrainRate(input.itemGrainValue(listing.itemId), input.fallbackRate);
        const conv = convertFoodToGrain({
            eventId: `${input.eventId}:delist:${listing.id}`,
            product: { kind: 'food', itemId: listing.itemId },
            count: listing.count,
            rate,
            timestamp: input.timestamp,
        });
        if ('reason' in conv) return { ok: false, reason: conv.reason };
        batch.push(...conv.batch);
        grainGained += conv.grainGained;
        removedIds.add(listing.id);
        delisted.push({ listingId: listing.id, itemId: listing.itemId, count: listing.count, grainGained: conv.grainGained });
    }

    if (batch.length === 0) {
        return { ok: true, triggered: true, listings: keep, economy: input.economy, delisted, grainGained, ledger: [] };
    }

    const applied = applyWalletDeltas(input.economy, batch);
    if (!applied.ok) return { ok: false, reason: applied.reason };

    return {
        ok: true,
        triggered: true,
        listings: keep.filter((item) => !removedIds.has(item.id)),
        economy: applied.state,
        delisted,
        grainGained,
        ledger: applied.ledger,
    };
}

/** 季末赤字安全閥的輸入：府庫糧草以 food（軍糧）為準，經濟槽的 treasury.grain 只作為本函式的轉帳暫存，結束後原值保留。 */
export interface SeasonEndGrainDelistInput extends Omit<GrainDepletionInput, 'economy'> {
    /** 軍糧（GameSession._military.food），即實際的府庫糧草。 */
    food: number;
    economy: EconomySaveSlice;
}

export type SeasonEndGrainDelistResult =
    | {
        ok: true;
        /** 結算後的軍糧（府庫糧草）。 */
        food: number;
        economy: EconomySaveSlice;
        listings: MarketListing[];
        delisted: DelistedListing[];
        grainGained: number;
    }
    | { ok: false; reason: string };

/**
 * 季末赤字安全閥（接線用）：把軍糧當作府庫糧草套入 applyGrainDepletionDelist，回收入帳後的糧草為新軍糧。
 * 觸發判定已由呼叫端以 shouldDelistForGrain 完成，因此此處門檻固定放行（不再以糧草 ≤ 門檻判斷）。
 * 府庫黃金、個人錢包與其他欄位原樣保留。不修改輸入。
 */
export function settleSeasonEndGrainDelist(input: SeasonEndGrainDelistInput): SeasonEndGrainDelistResult {
    const economyWithFood: EconomySaveSlice = { ...input.economy, treasury: { gold: input.economy.treasury.gold, grain: input.food } };
    const result = applyGrainDepletionDelist({
        eventId: input.eventId,
        timestamp: input.timestamp,
        economy: economyWithFood,
        listings: input.listings,
        params: { ...input.params, triggerGrainAtOrBelow: Number.MAX_SAFE_INTEGER },
        isFood: input.isFood,
        itemGrainValue: input.itemGrainValue,
        fallbackRate: input.fallbackRate,
    });
    if (!result.ok) return result;
    return {
        ok: true,
        food: result.economy.treasury.grain,
        economy: { ...result.economy, treasury: { gold: result.economy.treasury.gold, grain: input.economy.treasury.grain } },
        listings: result.listings,
        delisted: result.delisted,
        grainGained: result.grainGained,
    };
}

/** 季報一行（有下架才顯示）。 */
export function seasonEndGrainDelistLines(delistedCount: number, t: (key: string, ...args: string[]) => string): string[] {
    return delistedCount > 0 ? [t('ui.listing.grainDelist', String(delistedCount))] : [];
}

/**
 * 赤字安全閥的跨季狀態（存檔欄位 grainDelist）。
 * armed：可觸發；觸發後解除，糧草回升到 > 0 時重新武裝。lastFood：上一季結算後的軍糧，null 表示尚無紀錄。
 */
export interface GrainDelistState {
    armed: boolean;
    lastFood: number | null;
}

export function createGrainDelistState(): GrainDelistState {
    return { armed: true, lastFood: null };
}

/** 讀存檔欄位；缺欄或格式不符視為新狀態（舊存檔不會誤觸發，因 lastFood 為 null）。 */
export function normalizeGrainDelistState(value: unknown): GrainDelistState {
    if (typeof value !== 'object' || value === null) return createGrainDelistState();
    const raw = value as { armed?: unknown; lastFood?: unknown };
    const lastFood = typeof raw.lastFood === 'number' && Number.isFinite(raw.lastFood) ? Math.floor(raw.lastFood) : null;
    return { armed: raw.armed !== false, lastFood };
}

export interface GrainDelistDecisionInput {
    /** 結算時的累計季數（GameClock.totalSeasonsElapsed）。 */
    seasonsElapsed: number;
    /** 每年季數；第一年（累計季數 ≤ 此值）不觸發。 */
    seasonsPerYear: number;
    /** 目前軍糧（府庫糧草），已扣除本季發薪。 */
    food: number;
    /** 下一季預估糧草消耗（武將糧薪合計）。 */
    estimatedConsumption: number;
    state: GrainDelistState;
}

/**
 * 糧草見底判定：過了第一年、已武裝、糧草低於下一季預估消耗，且較上季下降（負成長）。
 * 新局與第一年不觸發。
 */
export function shouldDelistForGrain(input: GrainDelistDecisionInput): boolean {
    if (input.seasonsElapsed <= input.seasonsPerYear) return false;
    if (!input.state.armed) return false;
    if (input.state.lastFood === null) return false;
    return input.food < input.estimatedConsumption && input.food < input.state.lastFood;
}

/**
 * 季末結算後的新狀態。fired 為本季實際下架（有掛單被下架）時解除武裝；
 * 否則糧草 > 0 即保持或重新武裝。lastFood 記錄結算後（下架後）的軍糧。
 */
export function nextGrainDelistState(state: GrainDelistState, foodAfter: number, fired: boolean): GrainDelistState {
    return { armed: fired ? false : (state.armed || foodAfter > 0), lastFood: foodAfter };
}
