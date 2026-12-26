/**
 * MarketTradeTick — 生活圈市場一個時段的武將買賣推進（純函式，不依賴 cc）。
 *
 * 串接：GeneralTradeDecision.planTrades（決策意圖）→ MarketListingModel（掛單／撮合）
 *       → EconomyWalletModel.applyWalletDeltas（府庫與個人錢包原子套用）。
 *
 * 規則：
 *   - 只有「買」會成交；成交價全部經 applyWalletDeltas 守恆檢查，餘額不足即拒絕（不改狀態）。
 *   - NPC 掛單（sellerId 為 npc:<cityId>）全額入府庫（treasuryShare 1.0），不另開 NPC 錢包。
 *   - 武將上架的掛單只在本函式內建立；扣背包（IInventoryPort）由呼叫端負責，本函式不做。
 *   - 糧草意圖（grain）本函式不套用（需背包扣貨與兌換），只回報 grainPending 數量。
 *   - 成交紀錄（MarketTradeRecord）累積在 records，供物價波動的「近期賣出數」使用（見 recentSoldCount）。
 */
import type { EconomySaveSlice, MarketListing, MarketTradeRecord } from '../shared-base/SharedBaseTypes';
import { applyWalletDeltas } from './EconomyWalletModel';
import { merchantUnitPrice, planTrades } from './GeneralTradeDecision';
import type { TradeCityProfile, TradeDecisionParams, TradeGeneral, TradeGoodRef, TradeProduct } from './GeneralTradeDecision';
import { createListing, matchListing } from './MarketListingModel';
import { PLAYER_SELLER_ID } from './PlayerMarketListing';
import { computeSeasonalPrice } from './SeasonalPriceDrift';
import type { SeasonalPriceConfig } from './SeasonalPriceDrift';

/** 市場價格浮動設定（季節＋近期賣出數）；未給則 NPC 掛單維持基準價。 */
export interface MarketPriceDrift {
    config: SeasonalPriceConfig;
    cityId: string;
}

/** 成交紀錄與掛單表的保留上限（超過即丟棄最舊的）。 */
export const MARKET_RECORD_CAP = 200;
export const MARKET_LISTING_CAP = 120;

/** 生活作品賣出事件（供街頭稱讚使用）。 */
export interface WorkSoldEvent {
    sellerId: string;
    skillId: string;
    workId: string;
    rarity: 'common' | 'fine' | 'rare' | 'legendary';
}

export interface MarketTradeInput {
    season: number;
    timestamp: number;
    economy: EconomySaveSlice;
    /** 既有掛單表（已結算與未結算都會保留）。 */
    listings: readonly MarketListing[];
    records: readonly MarketTradeRecord[];
    /** 本時段在市場的武將（personalGold 需已由呼叫端從 economy.personalGold 帶入）。 */
    generals: readonly TradeGeneral[];
    city: TradeCityProfile;
    goods: readonly TradeGoodRef[];
    treasuryGrain: number;
    overrides?: Readonly<Record<string, 'keep' | 'sell'>>;
    params: TradeDecisionParams;
    /** 府庫分成比例（取自 EconomyWalletParams.saleTreasuryShare）。 */
    treasuryShare: number;
    /** 市場交易稅率（取自 EconomyWalletParams.marketTaxRate）；省略視為 0。NPC 掛單不收稅。 */
    taxRate?: number;
    /** 市場價格浮動（季節、近期賣出數）：注入後 NPC 掛單的單價每時段重算。 */
    priceDrift?: MarketPriceDrift;
    /** 玩家寄售本季剩餘可成交件數；省略＝不限。 */
    playerUnitsLeft?: number;
    rng: () => number;
}

export interface MarketTradeReport {
    bought: number;
    listed: number;
    rejected: number;
    grainPending: number;
}

export interface MarketTradeOutput {
    economy: EconomySaveSlice;
    listings: MarketListing[];
    records: MarketTradeRecord[];
    /** 本時段新增的成交紀錄（records 的尾端）。 */
    newRecords: MarketTradeRecord[];
    /** 本時段成交的生活作品（僅作品掛單才有）。 */
    soldWorks: WorkSoldEvent[];
    report: MarketTradeReport;
}

function capTail<T>(items: T[], cap: number): T[] {
    return items.length > cap ? items.slice(items.length - cap) : items;
}

/** 近期賣出數：指定商品在最近 windowSeasons 季內的成交數量總和（供物價波動使用）。 */
export function recentSoldCount(records: readonly MarketTradeRecord[], itemId: string, season: number, windowSeasons = 1): number {
    let total = 0;
    for (const r of records) {
        if (r.itemId !== itemId) continue;
        if (r.season > season || r.season <= season - windowSeasons) continue;
        total += r.count;
    }
    return total;
}

/**
 * NPC 掛單單價的計算器：有 priceDrift 時，單價＝城市基準價經 computeSeasonalPrice 浮動
 * （季節係數、近期賣出數 recentSoldCount、單季漲跌上限以上一時段 NPC 單價為準）；沒有則回傳 undefined（維持基準價）。
 */
export function makeNpcUnitPricer(input: Pick<MarketTradeInput, 'season' | 'records' | 'listings' | 'city' | 'priceDrift'>): ((good: TradeGoodRef) => number) | undefined {
    const drift = input.priceDrift;
    if (!drift) return undefined;
    const prevByItem = new Map<string, number>();
    for (const l of input.listings) {
        if (l.settledAt === null && l.sellerId.startsWith('npc:')) prevByItem.set(l.itemId, l.unitPriceGold);
    }
    return (good: TradeGoodRef): number => computeSeasonalPrice({
        goodId: good.itemId,
        cityId: drift.cityId,
        basePrice: merchantUnitPrice(good, input.city),
        season: input.season,
        recentSold: recentSoldCount(input.records, good.itemId, input.season, drift.config.demand.window),
        prevPrice: prevByItem.get(good.itemId) ?? null,
    }, drift.config).price;
}

/** 推進一個市場時段：回傳新的經濟分區、掛單表與成交紀錄；輸入不被修改。 */
export function runMarketTradeSlot(input: MarketTradeInput): MarketTradeOutput {
    let playerLeft = input.playerUnitsLeft ?? Number.POSITIVE_INFINITY;
    const plan = planTrades(
        input.generals,
        {
            season: input.season,
            unitPriceOf: makeNpcUnitPricer(input),
            treasuryGrain: input.treasuryGrain,
            overrides: input.overrides ?? {},
            // 超過本季剩餘需求的玩家掛單不進採買池
            listings: input.listings.filter((l) => l.settledAt === null && !l.sellerId.startsWith('npc:')
                && (l.sellerId !== PLAYER_SELLER_ID || l.count <= playerLeft)),
            city: input.city,
            goods: input.goods,
            // 未成交的舊商人單本時段會整批換掉，不算用過
            usedListingIds: new Set([
                ...input.listings.filter((l) => l.settledAt !== null).map((l) => l.id),
                ...input.records.map((r) => r.listingId),
            ]),
        },
        input.params,
        input.rng,
    );

    // 先清掉上一時段的 NPC 掛單（商人每時段重新補貨），再加入本時段的 NPC 掛單。
    let table: MarketListing[] = input.listings
        .filter((l) => !(l.settledAt === null && l.sellerId.startsWith('npc:')))
        .map((l) => ({ ...l }));

    // 作品掛單對照：listingId → 作品資訊（成交時回報稱讚事件）。
    const productById = new Map<string, TradeProduct>();
    for (const general of input.generals) {
        for (const product of general.products) productById.set(`${general.generalId}:${product.productId}`, product);
    }

    let economy = input.economy;
    const records: MarketTradeRecord[] = input.records.map((r) => ({ ...r }));
    const newRecords: MarketTradeRecord[] = [];
    const soldWorks: WorkSoldEvent[] = [];
    const report: MarketTradeReport = { bought: 0, listed: 0, rejected: 0, grainPending: 0 };

    // 1. 武將上架：建立掛單（不扣背包，由呼叫端處理）。
    for (const intent of plan.intents) {
        if (intent.kind === 'grain') { report.grainPending++; continue; }
        if (intent.kind !== 'list') continue;
        const created = createListing({
            id: `${intent.generalId}:${intent.productId}`,
            sellerId: intent.generalId,
            itemId: intent.itemId,
            count: intent.count,
            unitPriceGold: intent.unitPriceGold,
            createdSeason: input.season,
        });
        if (!created.ok) { report.rejected++; continue; }
        table.push(created.listing);
        report.listed++;
    }

    // 2. NPC 補位與特產掛單加入表。
    table = [
        ...table,
        ...plan.npcListings.map((l): MarketListing => ({ ...l, buyerId: null, settledAt: null, createdSeason: input.season })),
    ];

    // 3. 武將採買：逐筆撮合並原子套用錢包分錄。
    let buyIndex = 0;
    for (const intent of plan.intents) {
        if (intent.kind !== 'buy') continue;
        buyIndex++;
        const listing = table.find((l) => l.id === intent.listingId);
        const isNpc = listing !== undefined && listing.sellerId.startsWith('npc:');
        // 同一時段多位武將合計也不得超過剩餘需求
        if (listing?.sellerId === PLAYER_SELLER_ID && listing.count > playerLeft) { report.rejected++; continue; }
        const matched = matchListing({
            listings: table,
            listingId: intent.listingId,
            buyerId: intent.generalId,
            settledSeason: input.season,
            eventId: `market:${input.season}:${input.timestamp}:${buyIndex}`,
            timestamp: input.timestamp,
            treasuryShare: isNpc ? 1 : input.treasuryShare,
            taxRate: isNpc ? 0 : input.taxRate,
        });
        if (!matched.ok) { report.rejected++; continue; }
        const applied = applyWalletDeltas(economy, matched.batch);
        if (!applied.ok) { report.rejected++; continue; }
        economy = applied.state;
        table = matched.listings;
        report.bought++;
        if (matched.matched.sellerId === PLAYER_SELLER_ID) playerLeft -= matched.matched.count;
        const record: MarketTradeRecord = {
            season: input.season,
            timestamp: input.timestamp,
            listingId: matched.matched.id,
            sellerId: matched.matched.sellerId,
            buyerId: intent.generalId,
            itemId: matched.matched.itemId,
            count: matched.matched.count,
            price: matched.price,
        };
        records.push(record);
        newRecords.push(record);
        const product = productById.get(matched.matched.id);
        if (product?.work) {
            soldWorks.push({ sellerId: matched.matched.sellerId, skillId: product.work.skillId, workId: product.work.workId, rarity: product.work.rarity });
        }
    }

    return {
        economy: { ...economy, marketListings: capTail(table, MARKET_LISTING_CAP), marketRecords: capTail(records, MARKET_RECORD_CAP) },
        listings: capTail(table, MARKET_LISTING_CAP),
        records: capTail(records, MARKET_RECORD_CAP),
        newRecords,
        soldWorks,
        report,
    };
}
