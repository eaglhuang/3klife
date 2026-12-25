/**
 * PlayerMarketListing — 玩家掛單上架與府庫黃金買進（PROG-2-12510）
 *
 * 純函式，不寫存檔、不扣物品。呼叫端（GameSession）負責：
 *   - 上架：先 item.consume 扣庫房貨，成功才寫入掛單表。
 *   - 買進：先 item.grant 入庫，成功才寫入府庫與掛單表。
 * 規則：
 *   - 玩家賣家 id 固定為 PLAYER_SELLER_ID（'player'），與武將 id 不衝突。
 *   - 玩家買進以府庫黃金全額付給賣家（賣家個人錢包＋全額；府庫扣全額），不走八二分帳。
 *   - 玩家不能買自己的掛單。
 */
import type { EconomySaveSlice, MarketListing } from '../shared-base/SharedBaseTypes';
import { createListing } from './MarketListingModel';
import { buildSaleDeltas } from './EconomyWalletModel';

export const PLAYER_SELLER_ID = 'player';

export type PlayerListRefuse = 'bad-count' | 'bad-price' | 'no-stock' | 'bad-season' | 'missing-field';

export interface PlayerListInput {
    listingId: string;
    itemId: string;
    count: number;
    unitPriceGold: number;
    /** 上架季數（寫入 createdSeason）。 */
    season: number;
    /** 庫房現有數量。 */
    stock: number;
}

export type PlayerListResult =
    | { ok: true; listing: MarketListing }
    | { ok: false; reason: PlayerListRefuse };

/** 玩家上架：檢查庫存與欄位，產生掛單（未成交）。 */
export function planPlayerListing(input: PlayerListInput): PlayerListResult {
    if (!Number.isInteger(input.count) || input.count <= 0) return { ok: false, reason: 'bad-count' };
    if (input.stock < input.count) return { ok: false, reason: 'no-stock' };
    const created = createListing({
        id: input.listingId,
        sellerId: PLAYER_SELLER_ID,
        itemId: input.itemId,
        count: input.count,
        unitPriceGold: input.unitPriceGold,
        createdSeason: input.season,
    });
    if (created.ok === false) {
        if (created.reason === 'bad-price') return { ok: false, reason: 'bad-price' };
        if (created.reason === 'bad-season') return { ok: false, reason: 'bad-season' };
        if (created.reason === 'bad-count') return { ok: false, reason: 'bad-count' };
        return { ok: false, reason: 'missing-field' };
    }
    return { ok: true, listing: created.listing };
}

export type PlayerDelistRefuse = 'not-found' | 'not-yours' | 'already-settled';

export type PlayerDelistResult =
    | { ok: true; listings: MarketListing[]; removed: MarketListing[]; itemId: string; count: number }
    | { ok: false; reason: PlayerDelistRefuse };

/** 分季拆單的原掛單 id（去掉 ~n）。 */
export function listingRootId(id: string): string {
    return id.split('~')[0];
}

/**
 * 玩家下架：同一次上架（含分季拆出的 ~n）的未成交筆全部移除，退回件數＝這些筆的件數和。
 * 已成交的筆保留不退。不收費、不動府庫。
 */
export function planPlayerDelist(listings: readonly MarketListing[], listingId: string): PlayerDelistResult {
    const target = listings.find((l) => l.id === listingId);
    if (!target) return { ok: false, reason: 'not-found' };
    if (target.sellerId !== PLAYER_SELLER_ID) return { ok: false, reason: 'not-yours' };
    if (target.settledAt !== null || target.buyerId !== null) return { ok: false, reason: 'already-settled' };
    const root = listingRootId(target.id);
    const inLot = (l: MarketListing): boolean => l.sellerId === PLAYER_SELLER_ID && l.settledAt === null && l.buyerId === null
        && listingRootId(l.id) === root && l.itemId === target.itemId
        && l.createdSeason === target.createdSeason && l.unitPriceGold === target.unitPriceGold;
    const removed = listings.filter(inLot);
    return {
        ok: true,
        listings: listings.filter((l) => !inLot(l)),
        removed,
        itemId: target.itemId,
        count: removed.reduce((sum, l) => sum + l.count, 0),
    };
}

export type PlayerBuyRefuse =
    | 'not-found'
    | 'already-settled'
    | 'self-listing'
    | 'no-treasury'
    | 'insufficient-gold';

export type PlayerBuyResult =
    | { ok: true; listings: MarketListing[]; economy: EconomySaveSlice; price: number; itemId: string; count: number }
    | { ok: false; reason: PlayerBuyRefuse };

/**
 * 府庫黃金買進一筆掛單：府庫扣全額、賣家錢包加全額，掛單標記為玩家買進成交。
 * 守恆：府庫減少量 = 賣家增加量 = 價格。失敗時回傳原因，呼叫端保留原狀態。
 */
export function planTreasuryPurchase(input: {
    listings: readonly MarketListing[];
    economy: EconomySaveSlice | null;
    listingId: string;
    settledSeason: number;
}): PlayerBuyResult {
    const target = input.listings.find((listing) => listing.id === input.listingId);
    if (!target) return { ok: false, reason: 'not-found' };
    if (target.settledAt !== null || target.buyerId !== null) return { ok: false, reason: 'already-settled' };
    if (target.sellerId === PLAYER_SELLER_ID) return { ok: false, reason: 'self-listing' };
    if (!input.economy) return { ok: false, reason: 'no-treasury' };
    const price = target.count * target.unitPriceGold;
    if (input.economy.treasury.gold < price) return { ok: false, reason: 'insufficient-gold' };

    const listings = input.listings.map((listing) =>
        listing.id === input.listingId
            ? { ...listing, buyerId: PLAYER_SELLER_ID, settledAt: input.settledSeason }
            : { ...listing },
    );
    const sellerGold = input.economy.personalGold[target.sellerId] ?? 0;
    const economy: EconomySaveSlice = {
        ...input.economy,
        treasury: { ...input.economy.treasury, gold: input.economy.treasury.gold - price },
        personalGold: { ...input.economy.personalGold, [target.sellerId]: sellerGold + price },
    };
    return { ok: true, listings, economy, price, itemId: target.itemId, count: target.count };
}

/**
 * 玩家寄售成交的實際分帳合計：與成交時同一支 buildSaleDeltas，逐筆算。
 * NPC 買家（npc:）不收交易稅，武將買家收 marketTaxRate（同 sellMarketListing／runMarketTradeSlot）。
 */
export function playerSaleSplit(
    sales: readonly { price: number; buyerId: string | null }[],
    treasuryShare: number,
    taxRate: number,
): { count: number; treasury: number; seller: number } {
    const total = { count: 0, treasury: 0, seller: 0 };
    for (const sale of sales) {
        const buyerId = sale.buyerId ?? '';
        const split = buildSaleDeltas({
            eventId: 'preview', buyerId, sellerId: PLAYER_SELLER_ID, price: sale.price, timestamp: 0,
            treasuryShare, taxRate: buyerId.startsWith('npc:') ? 0 : taxRate, itemLabel: '',
        });
        if (split.ok !== true) continue;
        total.count += 1;
        total.treasury += split.treasuryPart;
        total.seller += split.sellerPart;
    }
    return total;
}
