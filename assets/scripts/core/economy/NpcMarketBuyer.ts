/**
 * NpcMarketBuyer — NPC 買家每季採購掛單（生活經濟循環，PROG-2-10914，純函式）
 *
 * 規則（數值由 npc-market-buyer.provisional.json 注入，全部暫定）：
 *   - 候選：未成交、非 NPC 自買、數量為正、單價 × priceFactor 不超過 maxUnitPriceGold。
 *   - 排序：單價低者先買；同價依上架季早者先賣；仍同則依 id。
 *   - 上限：每季最多 maxPurchasesPerSeason 筆；件數上限 min(maxUnitsPerSeason, baseUnits + unitsPerCitizen × 市民數)；
 *     金額上限 budgetPerSeasonGold。整筆掛單成交或不買，不拆件。
 *   - 輸出只是採購清單；成交一律經 market.list.sell 結算（呼叫端負責），本模組不寫存檔、不扣錢。
 *
 * 約束：不依賴 cc，不接畫面；亂數不使用（同輸入同結果）。
 */
import type { MarketListing } from '../shared-base/SharedBaseTypes';
import { listingRootId, PLAYER_SELLER_ID } from './PlayerMarketListing';

export interface NpcMarketBuyParams {
    schema: 'npc-market-buyer.v1';
    provisional: boolean;
    /** NPC 買方代號（掛單賣方不得與之相同）。 */
    buyerId: string;
    baseUnitsPerSeason: number;
    unitsPerCitizen: number;
    maxUnitsPerSeason: number;
    maxPurchasesPerSeason: number;
    budgetPerSeasonGold: number;
    maxUnitPriceGold: number;
    priceFactor: number;
    defaultCitizenCount: number;
}

export interface NpcPurchase {
    listingId: string;
    sellerId: string;
    itemId: string;
    count: number;
    unitPriceGold: number;
    /** 成交金額（count × unitPriceGold，與 market.list.sell 的成交價一致）。 */
    priceGold: number;
}

export interface NpcPurchasePlan {
    purchases: NpcPurchase[];
    units: number;
    spentGold: number;
    /** 本季件數上限（已套用市民數）。 */
    unitCap: number;
}

export interface NpcPurchaseInput {
    citizenCount: number;
    priceFactor: number;
    /** 玩家寄售本季剩餘可成交件數（playerUnitsLeft）；省略＝不限。 */
    playerUnitsLeft?: number;
    /** 本季件數上限中已被收藏家用掉的件數。 */
    reservedUnits?: number;
}

/** 收藏家買家代號：成交掛單的 buyerId 記這個值，「本季買過沒」由掛單表判定（不加存檔欄位）。 */
export const COLLECTOR_BUYER_ID = 'npc:collector';

export interface CollectorPlan {
    /** 掛單表（整批多於 1 件時已拆出 1 件）。 */
    listings: MarketListing[];
    purchase: NpcPurchase;
}

/**
 * 收藏家每季最多買 1 件高價成品：品項基準價與標價都超過一般 NPC 單價上限、且標價不超過基準價（不改價）。
 * 上架季早者先買、同季依 id。沒有可買的回 null。不修改輸入。
 */
export function planCollectorPurchase(
    listings: readonly MarketListing[],
    params: NpcMarketBuyParams,
    input: { season: number; playerUnitsLeft: number; basePriceOf: (itemId: string) => number | undefined },
): CollectorPlan | null {
    if (listings.some((l) => l.buyerId === COLLECTOR_BUYER_ID && l.settledAt === input.season)) return null;
    const above = (price: number): boolean => price * params.priceFactor > params.maxUnitPriceGold;
    const target = listings
        .filter((l) => {
            const base = input.basePriceOf(l.itemId);
            return l.settledAt === null && !l.sellerId.startsWith('npc:') && l.count > 0
                && base !== undefined && above(base) && above(l.unitPriceGold) && l.unitPriceGold <= base
                && (l.sellerId !== PLAYER_SELLER_ID || input.playerUnitsLeft >= 1);
        })
        .sort((a, b) => a.createdSeason - b.createdSeason || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
    if (!target) return null;

    const out = listings.map((l) => ({ ...l }));
    let listingId = target.id;
    if (target.count > 1) {
        const used = new Set(listings.map((l) => l.id));
        let n = 2;
        while (used.has(`${listingRootId(target.id)}~${n}`)) n++;
        listingId = `${listingRootId(target.id)}~${n}`;
        const at = out.findIndex((l) => l.id === target.id);
        out[at] = { ...target, count: target.count - 1 };
        out.splice(at + 1, 0, { ...target, id: listingId, count: 1 });
    }
    return {
        listings: out,
        purchase: {
            listingId,
            sellerId: target.sellerId,
            itemId: target.itemId,
            count: 1,
            unitPriceGold: target.unitPriceGold,
            priceGold: target.unitPriceGold,
        },
    };
}

const POSITIVE_INT_FIELDS = [
    'baseUnitsPerSeason',
    'maxUnitsPerSeason',
    'maxPurchasesPerSeason',
    'budgetPerSeasonGold',
    'maxUnitPriceGold',
] as const;

/** 解析並檢查參數；缺欄位或型別錯誤直接丟錯，不靜默補值。 */
export function parseNpcMarketBuyParams(raw: unknown): NpcMarketBuyParams {
    const r = raw as Record<string, any> | null;
    if (!r || typeof r !== 'object') throw new Error('npc-market-buyer: 設定必須為物件');
    if (r.schema !== 'npc-market-buyer.v1') throw new Error('npc-market-buyer: schema 不符');
    if (typeof r.buyerId !== 'string' || r.buyerId.length === 0) throw new Error('npc-market-buyer: buyerId 必須為非空字串');
    for (const key of POSITIVE_INT_FIELDS) {
        if (typeof r[key] !== 'number' || !Number.isInteger(r[key]) || r[key] < 0) {
            throw new Error(`npc-market-buyer: ${key} 必須為非負整數`);
        }
    }
    for (const key of ['unitsPerCitizen', 'defaultCitizenCount'] as const) {
        if (typeof r[key] !== 'number' || !Number.isInteger(r[key]) || r[key] < 0) {
            throw new Error(`npc-market-buyer: ${key} 必須為非負整數`);
        }
    }
    if (typeof r.priceFactor !== 'number' || !(r.priceFactor > 0)) {
        throw new Error('npc-market-buyer: priceFactor 必須為正數');
    }
    return {
        schema: r.schema,
        provisional: r.provisional === true,
        buyerId: r.buyerId,
        baseUnitsPerSeason: r.baseUnitsPerSeason,
        unitsPerCitizen: r.unitsPerCitizen,
        maxUnitsPerSeason: r.maxUnitsPerSeason,
        maxPurchasesPerSeason: r.maxPurchasesPerSeason,
        budgetPerSeasonGold: r.budgetPerSeasonGold,
        maxUnitPriceGold: r.maxUnitPriceGold,
        priceFactor: r.priceFactor,
        defaultCitizenCount: r.defaultCitizenCount,
    };
}

/** 本季市集需求件數：min(maxUnitsPerSeason, baseUnits + unitsPerCitizen × 市民數)。 */
export function marketSeasonUnitCap(params: NpcMarketBuyParams, citizenCount: number = params.defaultCitizenCount): number {
    const citizens = Math.max(0, Math.trunc(citizenCount));
    return Math.min(params.maxUnitsPerSeason, params.baseUnitsPerSeason + params.unitsPerCitizen * citizens);
}

/** 玩家寄售本季剩餘可成交件數：需求件數減掉本季已賣出的玩家掛單件數（NPC 與武將買家共用）。 */
export function playerUnitsLeft(
    listings: readonly MarketListing[],
    season: number,
    params: NpcMarketBuyParams,
    citizenCount: number = params.defaultCitizenCount,
): number {
    const sold = listings
        .filter((l) => l.sellerId === PLAYER_SELLER_ID && l.settledAt === season)
        .reduce((sum, l) => sum + l.count, 0);
    return Math.max(0, marketSeasonUnitCap(params, citizenCount) - sold);
}

/**
 * 超過單季可成交量的未成交玩家掛單拆成多筆（原 id 保留第一筆，其餘加 ~n），才能分季賣完；總件數與單價不變。
 * 每筆上限＝min(每季需求件數, 預算買得起的件數)；單價高於預算時只看需求件數。不需拆時回傳原內容。
 */
export function splitPlayerLots(listings: readonly MarketListing[], params: NpcMarketBuyParams): MarketListing[] {
    const cap = marketSeasonUnitCap(params);
    const used = new Set(listings.map((l) => l.id));
    const out: MarketListing[] = [];
    for (const l of listings) {
        const size = Math.max(1, Math.min(cap, Math.floor(params.budgetPerSeasonGold / l.unitPriceGold) || cap));
        if (l.sellerId !== PLAYER_SELLER_ID || l.settledAt !== null || l.count <= size) {
            out.push(l);
            continue;
        }
        out.push({ ...l, count: size });
        let n = 2;
        for (let rest = l.count - size; rest > 0; rest -= size) {
            while (used.has(`${l.id}~${n}`)) n++;
            const id = `${l.id}~${n}`;
            used.add(id);
            out.push({ ...l, id, count: Math.min(size, rest) });
        }
    }
    return out;
}

/** 規劃本季 NPC 採購。不修改輸入掛單表。 */
export function planNpcMarketPurchases(
    listings: readonly MarketListing[],
    params: NpcMarketBuyParams,
    input: NpcPurchaseInput,
): NpcPurchasePlan {
    const unitCap = marketSeasonUnitCap(params, input.citizenCount);
    const openCap = unitCap - (input.reservedUnits ?? 0);
    let playerLeft = input.playerUnitsLeft ?? Number.POSITIVE_INFINITY;

    const candidates = listings
        .filter((listing) => listing.settledAt === null)
        .filter((listing) => listing.sellerId !== params.buyerId)
        .filter((listing) => !listing.sellerId.startsWith('npc:')) // NPC 商人掛單不被 NPC 買家買走（PROG-2-12534，避免空轉累積黃金）
        .filter((listing) => listing.count > 0 && listing.unitPriceGold > 0)
        .filter((listing) => listing.unitPriceGold * input.priceFactor <= params.maxUnitPriceGold)
        .slice()
        .sort((a, b) => {
            if (a.unitPriceGold !== b.unitPriceGold) return a.unitPriceGold - b.unitPriceGold;
            if (a.createdSeason !== b.createdSeason) return a.createdSeason - b.createdSeason;
            return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
        });

    const purchases: NpcPurchase[] = [];
    let units = 0;
    let spentGold = 0;
    for (const listing of candidates) {
        if (purchases.length >= params.maxPurchasesPerSeason) break;
        if (units + listing.count > openCap) continue;
        const priceGold = listing.count * listing.unitPriceGold;
        if (spentGold + priceGold > params.budgetPerSeasonGold) continue;
        if (listing.sellerId === PLAYER_SELLER_ID) {
            if (listing.count > playerLeft) continue;
            playerLeft -= listing.count;
        }
        purchases.push({
            listingId: listing.id,
            sellerId: listing.sellerId,
            itemId: listing.itemId,
            count: listing.count,
            unitPriceGold: listing.unitPriceGold,
            priceGold,
        });
        units += listing.count;
        spentGold += priceGold;
    }
    return { purchases, units, spentGold, unitCap };
}

/** 季報一行：本季 NPC 採購筆數與金額；0 筆時不產生。t 為 i18n 查詢。 */
export function seasonEndNpcBuyLines(bought: number, gold: number, t: (key: string, ...args: string[]) => string): string[] {
    return bought > 0 ? [t('ui.listing.npcBuy', String(bought), String(gold))] : [];
}
