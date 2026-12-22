/**
 * 掛單撮合純模型（P23-E02，包 23 M2）
 *
 * 範圍：掛單建立、買單撮合、成交結算的純函式。不做存檔寫入（由 IMarketPort／ISaveSlicePort 呼叫端負責），
 * 不做背包扣貨（IInventoryPort）與 NPC 補位（N06）。
 *
 * 規則（provisional）：
 *   - 買賣雙方皆為武將（個人錢包）；賣方與買方不得相同。
 *   - 成交價 = 數量 × 單價（金，整數）。
 *   - 分帳委託 E01 的 buildSaleDeltas：府庫分成 saleTreasuryShare（預設 0.8＝府庫八成、賣家兩成，12/03 PM 裁決；測試涵蓋 1.0）。
 *   - 未成交的掛單 buyerId、settledAt 為 null。
 *   - 金＝國家府庫黃金，銀兩＝家族，不在本模型。
 */
import type { MarketListing } from '../shared-base/SharedBaseTypes';
import { buildSaleDeltas, WalletDelta } from './EconomyWalletModel';

export type ListingRefuseReason =
    | 'missing-field'
    | 'bad-count'
    | 'bad-price'
    | 'duplicate-id'
    | 'listing-not-found'
    | 'already-settled'
    | 'self-trade'
    | 'empty-buyer'
    | 'bad-season'
    | 'bad-params';

export interface NewListingInput {
    id: string;
    sellerId: string;
    itemId: string;
    count: number;
    unitPriceGold: number;
    createdSeason: number;
}

/** 建立掛單：未成交欄位（buyerId、settledAt）固定為 null。 */
export function createListing(input: NewListingInput): { ok: true; listing: MarketListing } | { ok: false; reason: ListingRefuseReason } {
    if (!input.id || !input.sellerId || !input.itemId) return { ok: false, reason: 'missing-field' };
    if (!Number.isInteger(input.count) || input.count <= 0) return { ok: false, reason: 'bad-count' };
    if (!Number.isInteger(input.unitPriceGold) || input.unitPriceGold <= 0) return { ok: false, reason: 'bad-price' };
    if (!Number.isInteger(input.createdSeason) || input.createdSeason < 0) return { ok: false, reason: 'bad-season' };
    return {
        ok: true,
        listing: {
            id: input.id,
            sellerId: input.sellerId,
            itemId: input.itemId,
            count: input.count,
            unitPriceGold: input.unitPriceGold,
            buyerId: null,
            createdSeason: input.createdSeason,
            settledAt: null,
        },
    };
}

/** 掛單成交總價（金）。 */
export function listingPrice(listing: MarketListing): number {
    return listing.count * listing.unitPriceGold;
}

export interface MatchInput {
    listings: readonly MarketListing[];
    listingId: string;
    buyerId: string;
    settledSeason: number;
    eventId: string;
    timestamp: number;
    /** 府庫分成比例（取自 EconomyWalletParams.saleTreasuryShare，0～1）。 */
    treasuryShare: number;
    /** 市場交易稅率（0～1）；省略視為 0。NPC 掛單呼叫端傳 0（全額入府庫、不收稅）。 */
    taxRate?: number;
}

export type MatchResult =
    | { ok: true; listings: MarketListing[]; matched: MarketListing; price: number; batch: WalletDelta[]; treasuryPart: number; sellerPart: number; taxPart: number }
    | { ok: false; reason: ListingRefuseReason };

/**
 * 撮合一筆掛單：回傳更新後的掛單表（不修改輸入）、成交價與錢包分錄。
 * 分錄須交由 applyWalletDeltas 原子套用；餘額不足由該函式拒絕，本函式不改狀態。
 */
export function matchListing(input: MatchInput): MatchResult {
    if (!input.buyerId) return { ok: false, reason: 'empty-buyer' };
    if (!Number.isInteger(input.settledSeason) || input.settledSeason < 0) return { ok: false, reason: 'bad-season' };
    const index = input.listings.findIndex((item) => item.id === input.listingId);
    if (index < 0) return { ok: false, reason: 'listing-not-found' };
    const target = input.listings[index];
    if (target.settledAt !== null) return { ok: false, reason: 'already-settled' };
    if (target.sellerId === input.buyerId) return { ok: false, reason: 'self-trade' };

    const price = listingPrice(target);
    const split = buildSaleDeltas({
        eventId: input.eventId,
        buyerId: input.buyerId,
        sellerId: target.sellerId,
        price,
        timestamp: input.timestamp,
        treasuryShare: input.treasuryShare,
        taxRate: input.taxRate,
        itemLabel: `${target.itemId} × ${target.count}`,
    });
    if (!split.ok) return { ok: false, reason: 'bad-params' };

    const matched: MarketListing = { ...target, buyerId: input.buyerId, settledAt: input.settledSeason };
    const listings = input.listings.map((item, i) => (i === index ? matched : item));
    return { ok: true, listings, matched, price, batch: split.batch, treasuryPart: split.treasuryPart, sellerPart: split.sellerPart, taxPart: split.taxPart };
}
