/**
 * GeneralTradeDecision — 武將市場買賣決策（包23 M2，PROG-2-10628，純函式）
 *
 * 規則（全部 provisional，數值由 general-trade-decision.provisional.json 注入）：
 *   - 武將依個性自主決定上架與採買，使用「自己的個人錢包」（personalGold）。
 *   - 食物成品每項有預設處置（換糧草／上架）；府庫糧草不足時自動改換糧草。
 *   - 玩家可逐項覆寫「保留／出售」，覆寫優先於缺糧與預設。
 *   - NPC 只在武將人數少時少量補位，人數越多補位越少，到 0 為止。
 *   - 各城商人供應在地特產（不檢查武將技能，任何人都買得到），城市係數由城市 profile 注入。
 *   - 同種子同結果：亂數一律由呼叫端注入 `() => number`；提供 createSeededRng 作為確定性來源。
 *
 * 約束：
 *   - 不依賴 cc，不讀檔、不寫存檔；不修改 MarketListingModel 與 SeasonPayrollRule。
 *   - 本模組只輸出「意圖」（intent）；實際扣款與掛單由呼叫端經 matchListing／applyWalletDeltas 套用。
 *   - 金＝國家府庫，糧＝府庫糧草，銀兩＝家族（不在本模組）。
 */
import type { GeneralPersonalityType } from '../models/GeneralUnit';
import type { MarketListing } from '../shared-base/SharedBaseTypes';
import { seededUnit } from './PriceFormula';

export type FoodDisposition = 'grain' | 'list';
/** 玩家覆寫：保留或出售（出售＝上架）。 */
export type PlayerOverride = 'keep' | 'sell';
export type ProductAction = 'keep' | 'grain' | 'list';

export interface TradeProduct {
    productId: string;
    itemId: string;
    kind: 'food' | 'other';
    category: string;
    count: number;
    /** 武將上架時的基準單價（金，整數）。 */
    unitPriceGold: number;
    /** 有值即為生活作品：成交時由呼叫端觸發街頭稱讚（可選）。 */
    work?: { workId: string; skillId: string; rarity: 'common' | 'fine' | 'rare' | 'legendary' };
}

export interface TradeGeneral {
    generalId: string;
    personality: GeneralPersonalityType;
    /** 個人錢包金額（整數，不得為負）。 */
    personalGold: number;
    products: readonly TradeProduct[];
}

export interface TradeGoodRef {
    itemId: string;
    category: string;
    basePrice: number;
}

/** 城市 profile 注入：在地特產與城市價格係數（依商品分類）。 */
export interface TradeCityProfile {
    cityId: string;
    specialties: readonly string[];
    priceOffset: Readonly<Record<string, number>>;
}

export interface PersonalityTradeParams {
    /** 非食物成品每次決策的上架機率（0～1）。 */
    listChance: number;
    /** 每位武將每輪採買的機率（0～1）。 */
    buyChance: number;
    /** 單筆採買最多可花個人錢包的比例（0～1）。 */
    maxSpendShare: number;
}

export interface TradeDecisionParams {
    schema: 'general-trade-decision.v1';
    provisional: boolean;
    /** 食物成品預設處置，鍵為 itemId。 */
    foodDefaults: Readonly<Record<string, FoodDisposition>>;
    /** 未列於 foodDefaults 的食物預設處置。 */
    foodDefaultFallback: FoodDisposition;
    /** 府庫糧草低於此值即視為缺糧。 */
    grainShortageThreshold: number;
    personality: Readonly<Record<GeneralPersonalityType, PersonalityTradeParams>>;
    npcSupplement: {
        /** 武將人數為 0 時的 NPC 補位掛單數。 */
        baseCount: number;
        /** 武將人數達此值以上，NPC 補位為 0。 */
        generalCap: number;
    };
    /** 每項在地特產的商人常備數量。 */
    merchantStockPerSpecialty: number;
}

export interface TradeContext {
    season: number;
    treasuryGrain: number;
    /** 玩家覆寫，鍵為 productId。 */
    overrides: Readonly<Record<string, PlayerOverride>>;
    /** 既有掛單表（未成交者會被納入採買池）。 */
    listings: readonly MarketListing[];
    city: TradeCityProfile;
    goods: readonly TradeGoodRef[];
    /** 已被掛單表或成交紀錄用過的掛單編號；商人新單會避開。 */
    usedListingIds?: ReadonlySet<string>;
    /** 商人／NPC 補位的單價（缺省＝基準價乘城市係數；市場價格浮動由呼叫端注入）。 */
    unitPriceOf?: (good: TradeGoodRef) => number;
}

export interface TradeListingOffer {
    id: string;
    sellerId: string;
    itemId: string;
    count: number;
    unitPriceGold: number;
}

export type TradeIntent =
    | { kind: 'grain'; generalId: string; productId: string; itemId: string; count: number }
    | { kind: 'list'; generalId: string; productId: string; itemId: string; count: number; unitPriceGold: number }
    | { kind: 'buy'; generalId: string; listingId: string; price: number };

export interface TradePlan {
    intents: TradeIntent[];
    /** 本輪商人與 NPC 補位掛單（sellerId 為 npc:<cityId>）。 */
    npcListings: TradeListingOffer[];
    npcSupplementCount: number;
    grainShortage: boolean;
}

/** 解析並檢查參數；缺欄位或型別錯誤直接丟錯，不靜默補值。 */
export function parseTradeDecisionParams(raw: unknown): TradeDecisionParams {
    const r = raw as Record<string, any> | null;
    if (!r || typeof r !== 'object') throw new Error('general-trade-decision: 設定必須為物件');
    if (r.schema !== 'general-trade-decision.v1') throw new Error('general-trade-decision: schema 不符');
    const num = (v: unknown, path: string): number => {
        if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`general-trade-decision: ${path} 必須為有限數字`);
        return v;
    };
    const disp = (v: unknown, path: string): FoodDisposition => {
        if (v !== 'grain' && v !== 'list') throw new Error(`general-trade-decision: ${path} 必須為 grain 或 list`);
        return v;
    };
    const personality = {} as Record<GeneralPersonalityType, PersonalityTradeParams>;
    for (const type of ['Loyal', 'Brave', 'Wise', 'Playful'] as const) {
        const p = r.personality?.[type];
        personality[type] = {
            listChance: num(p?.listChance, `personality.${type}.listChance`),
            buyChance: num(p?.buyChance, `personality.${type}.buyChance`),
            maxSpendShare: num(p?.maxSpendShare, `personality.${type}.maxSpendShare`),
        };
    }
    const foodDefaults: Record<string, FoodDisposition> = {};
    for (const [itemId, value] of Object.entries(r.foodDefaults ?? {})) {
        foodDefaults[itemId] = disp(value, `foodDefaults.${itemId}`);
    }
    return {
        schema: r.schema,
        provisional: r.provisional === true,
        foodDefaults,
        foodDefaultFallback: disp(r.foodDefaultFallback, 'foodDefaultFallback'),
        grainShortageThreshold: num(r.grainShortageThreshold, 'grainShortageThreshold'),
        personality,
        npcSupplement: {
            baseCount: num(r.npcSupplement?.baseCount, 'npcSupplement.baseCount'),
            generalCap: num(r.npcSupplement?.generalCap, 'npcSupplement.generalCap'),
        },
        merchantStockPerSpecialty: num(r.merchantStockPerSpecialty, 'merchantStockPerSpecialty'),
    };
}

/** 確定性亂數：以種子字串產生 [0, 1) 序列（mulberry32）。同種子同序列。 */
export function createSeededRng(seed: string): () => number {
    let state = Math.floor(seededUnit(seed) * 0x100000000) >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
    };
}

/** 府庫糧草是否不足。 */
export function isGrainShortage(treasuryGrain: number, params: TradeDecisionParams): boolean {
    return treasuryGrain < params.grainShortageThreshold;
}

/** NPC 補位掛單數：武將越多越少，達 generalCap 為 0。 */
export function npcSupplementCount(generalCount: number, params: TradeDecisionParams): number {
    const { baseCount, generalCap } = params.npcSupplement;
    if (generalCap <= 0 || baseCount <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, 1 - Math.max(0, generalCount) / generalCap));
    return Math.max(0, Math.floor(baseCount * ratio));
}

/**
 * 單一成品的處置。優先序：玩家覆寫 > 缺糧（食物強制換糧） > 食物預設。
 * 非食物未覆寫時回傳 null，由呼叫端依個性機率決定是否上架。
 */
export function decideFixedAction(
    product: TradeProduct,
    override: PlayerOverride | undefined,
    grainShortage: boolean,
    params: TradeDecisionParams,
): ProductAction | null {
    if (override === 'keep') return 'keep';
    if (override === 'sell') return 'list';
    if (product.kind !== 'food') return null;
    if (grainShortage) return 'grain';
    const preset = params.foodDefaults[product.itemId] ?? params.foodDefaultFallback;
    return preset === 'grain' ? 'grain' : 'list';
}

/** 商人單價：基準價 × 城市分類係數（缺係數視為 1），至少 1。 */
export function merchantUnitPrice(good: TradeGoodRef, city: TradeCityProfile): number {
    const offset = city.priceOffset[good.category] ?? 1;
    return Math.max(1, Math.round(good.basePrice * offset));
}

/** 本城商人與 NPC 補位掛單（不檢查武將技能）。 */
export function buildNpcListings(
    generalCount: number,
    ctx: TradeContext,
    params: TradeDecisionParams,
): { listings: TradeListingOffer[]; supplementCount: number } {
    const sellerId = `npc:${ctx.city.cityId}`;
    const goodsById = new Map(ctx.goods.map((g) => [g.itemId, g] as const));
    const specialties = ctx.city.specialties.filter((id) => goodsById.has(id));
    const listings: TradeListingOffer[] = [];
    const unitPriceOf = (good: TradeGoodRef): number => ctx.unitPriceOf ? ctx.unitPriceOf(good) : merchantUnitPrice(good, ctx.city);
    // 商人掛單編號帶季數；同季已用過（成交單仍在表內或紀錄內）就加序號，不重用。
    const freshId = (base: string): string => {
        const first = `${base}:s${ctx.season}`;
        let id = first;
        for (let n = 2; ctx.usedListingIds?.has(id); n++) id = `${first}.${n}`;
        return id;
    };
    for (const itemId of specialties) {
        const good = goodsById.get(itemId)!;
        listings.push({
            id: freshId(`${sellerId}:${itemId}`),
            sellerId,
            itemId,
            count: params.merchantStockPerSpecialty,
            unitPriceGold: unitPriceOf(good),
        });
    }
    const supplementCount = npcSupplementCount(generalCount, params);
    if (specialties.length > 0) {
        for (let i = 0; i < supplementCount; i++) {
            const itemId = specialties[i % specialties.length];
            listings.push({
                id: freshId(`${sellerId}:supp:${i}`),
                sellerId,
                itemId,
                count: params.merchantStockPerSpecialty,
                unitPriceGold: unitPriceOf(goodsById.get(itemId)!),
            });
        }
    }
    return { listings, supplementCount };
}

/**
 * 規劃一輪武將買賣。輸出意圖，不修改任何輸入。
 * 亂數消耗順序固定：武將依 generalId 排序，逐項商品（依 productId 排序）消耗一次，再消耗一次採買判定。
 */
export function planTrades(
    generals: readonly TradeGeneral[],
    ctx: TradeContext,
    params: TradeDecisionParams,
    rng: () => number,
): TradePlan {
    const sortedGenerals = [...generals].sort((a, b) => (a.generalId < b.generalId ? -1 : a.generalId > b.generalId ? 1 : 0));
    const grainShortage = isGrainShortage(ctx.treasuryGrain, params);
    const { listings: npcListings, supplementCount } = buildNpcListings(generals.length, ctx, params);
    const intents: TradeIntent[] = [];
    const pool: TradeListingOffer[] = [];

    for (const general of sortedGenerals) {
        const products = [...general.products].sort((a, b) => (a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0));
        for (const product of products) {
            if (product.count <= 0) continue;
            const override = ctx.overrides[product.productId];
            let action = decideFixedAction(product, override, grainShortage, params);
            if (action === null) {
                action = rng() < params.personality[general.personality].listChance ? 'list' : 'keep';
            }
            if (action === 'grain') {
                intents.push({ kind: 'grain', generalId: general.generalId, productId: product.productId, itemId: product.itemId, count: product.count });
            } else if (action === 'list') {
                intents.push({
                    kind: 'list',
                    generalId: general.generalId,
                    productId: product.productId,
                    itemId: product.itemId,
                    count: product.count,
                    unitPriceGold: product.unitPriceGold,
                });
                pool.push({
                    id: `${general.generalId}:${product.productId}`,
                    sellerId: general.generalId,
                    itemId: product.itemId,
                    count: product.count,
                    unitPriceGold: product.unitPriceGold,
                });
            }
        }
    }

    const openListings: TradeListingOffer[] = [
        ...ctx.listings
            .filter((l) => l.settledAt === null)
            .map((l) => ({ id: l.id, sellerId: l.sellerId, itemId: l.itemId, count: l.count, unitPriceGold: l.unitPriceGold })),
        ...pool,
        ...npcListings,
    ].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    const taken = new Set<string>();
    for (const general of sortedGenerals) {
        const wantsToBuy = rng() < params.personality[general.personality].buyChance;
        if (!wantsToBuy) continue;
        const budget = Math.floor(general.personalGold * params.personality[general.personality].maxSpendShare);
        const pick = openListings.find((l) => {
            if (taken.has(l.id) || l.sellerId === general.generalId) return false;
            const price = l.count * l.unitPriceGold;
            return price > 0 && price <= budget && price <= general.personalGold;
        });
        if (!pick) continue;
        taken.add(pick.id);
        intents.push({ kind: 'buy', generalId: general.generalId, listingId: pick.id, price: pick.count * pick.unitPriceGold });
    }

    return { intents, npcListings, npcSupplementCount: supplementCount, grainShortage };
}
