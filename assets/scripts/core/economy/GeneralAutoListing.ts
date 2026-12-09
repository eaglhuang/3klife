/**
 * GeneralAutoListing — 武將季末自動掛單（生活經濟落差表第 5 項，PROG-2-10854，純函式）
 *
 * 規則（provisional，門檻數值由 general-auto-listing.provisional.json 注入）：
 *   - 沿用 GeneralTradeDecision.planTrades 的 list 意圖（食物預設換糧、非食物依個性機率），不重寫判定。
 *   - 庫存數量低於 minCount 的成品不上架；被剔除的掛單若已被採買意圖指向，該採買意圖一併略過（不遞補）。
 *   - 掛單 id = `${generalId}:${productId}:s${season}`；與既有掛單 id 重複者略過。
 *   - 只產生武將掛單；商人與 NPC 補位掛單（npcListings）不寫入掛單表。
 *
 * 約束：
 *   - 不依賴 cc，不讀檔、不寫存檔、不扣庫存；掛單寫入與扣庫存由呼叫端處理。
 *   - 不接畫面、不接季末 tick（另卡處理）。
 *   - 亂數一律由呼叫端注入；同種子同結果。
 */
import type { MarketListing } from '../shared-base/SharedBaseTypes';
import { createListing, ListingRefuseReason } from './MarketListingModel';
import { planTrades, TradeContext, TradeDecisionParams, TradeGeneral, TradePlan } from './GeneralTradeDecision';

export interface AutoListingParams {
    schema: 'general-auto-listing.v1';
    provisional: boolean;
    /** 庫存數量低於此值的成品不自動上架。 */
    minCount: number;
}

export type AutoListingSkipReason = 'below-min-count' | 'duplicate-id' | ListingRefuseReason;

export interface AutoListingSkip {
    generalId: string;
    productId: string;
    reason: AutoListingSkipReason;
}

export interface SeasonEndAutoListingResult {
    /** 本季新增的武將掛單（未成交）。 */
    listings: MarketListing[];
    /** 經門檻過濾後的規劃結果；list 意圖與採買意圖與 listings 一致。 */
    plan: TradePlan;
    skipped: AutoListingSkip[];
}

/** 解析並檢查參數；缺欄位或型別錯誤直接丟錯，不靜默補值。 */
export function parseAutoListingParams(raw: unknown): AutoListingParams {
    const r = raw as Record<string, any> | null;
    if (!r || typeof r !== 'object') throw new Error('general-auto-listing: 設定必須為物件');
    if (r.schema !== 'general-auto-listing.v1') throw new Error('general-auto-listing: schema 不符');
    if (typeof r.minCount !== 'number' || !Number.isInteger(r.minCount) || r.minCount < 1) {
        throw new Error('general-auto-listing: minCount 必須為 1 以上整數');
    }
    return { schema: r.schema, provisional: r.provisional === true, minCount: r.minCount };
}

/** 季報一行：本季新增掛單筆數；0 筆時不產生（不佔季報版面）。t 為 i18n 查詢。 */
export function seasonEndListingLines(added: number, t: (key: string, ...args: string[]) => string): string[] {
    return added > 0 ? [t('ui.listing.season.added', String(added))] : [];
}

/** 掛單 id 規則（同季同武將同成品唯一）。 */
export function autoListingId(generalId: string, productId: string, season: number): string {
    return `${generalId}:${productId}:s${season}`;
}

/**
 * 季末規劃武將自動掛單。輸出掛單與過濾後的規劃，不修改任何輸入。
 */
export function planSeasonEndAutoListing(
    generals: readonly TradeGeneral[],
    ctx: TradeContext,
    tradeParams: TradeDecisionParams,
    autoParams: AutoListingParams,
    rng: () => number,
): SeasonEndAutoListingResult {
    const raw = planTrades(generals, ctx, tradeParams, rng);
    const skipped: AutoListingSkip[] = [];

    // planTrades 的採買池 id 為 `${generalId}:${productId}`，與掛單 id 不同，這裡以池 id 追蹤被剔除者。
    const droppedPoolIds = new Set<string>();
    const intents = raw.intents.filter((intent) => {
        if (intent.kind !== 'list') return true;
        if (intent.count >= autoParams.minCount) return true;
        droppedPoolIds.add(`${intent.generalId}:${intent.productId}`);
        skipped.push({ generalId: intent.generalId, productId: intent.productId, reason: 'below-min-count' });
        return false;
    }).filter((intent) => intent.kind !== 'buy' || !droppedPoolIds.has(intent.listingId));

    const existingIds = new Set(ctx.listings.map((listing) => listing.id));
    const listings: MarketListing[] = [];
    for (const intent of intents) {
        if (intent.kind !== 'list') continue;
        const id = autoListingId(intent.generalId, intent.productId, ctx.season);
        if (existingIds.has(id)) {
            skipped.push({ generalId: intent.generalId, productId: intent.productId, reason: 'duplicate-id' });
            continue;
        }
        const made = createListing({
            id,
            sellerId: intent.generalId,
            itemId: intent.itemId,
            count: intent.count,
            unitPriceGold: intent.unitPriceGold,
            createdSeason: ctx.season,
        });
        if (!made.ok) {
            skipped.push({ generalId: intent.generalId, productId: intent.productId, reason: made.reason });
            continue;
        }
        existingIds.add(id);
        listings.push(made.listing);
    }

    return { listings, plan: { ...raw, intents }, skipped };
}
