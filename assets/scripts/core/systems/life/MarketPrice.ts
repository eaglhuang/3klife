/**
 * MarketPrice — 生活經濟市場物價（每季）的純邏輯，零依賴、不 import cc。
 *
 * 與既有模組的關係（只補缺口，不重做）：
 *   - 季節係數、供需係數、確定性小波動、全域上下限、單季漲跌上限：沿用 core/economy/SeasonalPriceDrift.ts
 *     的 computeSeasonalPrice（同城市｜季｜商品 同結果）。
 *   - 本檔新增：
 *     1. 季節事件：每季依 seed 確定性地決定哪些事件發生，事件乘數後再夾回上下限。
 *     2. 電腦武將買賣加權：AI 參與的成交依 aiTradeWeight 計入供需（玩家與 NPC 掛單仍各計 1）。
 *     3. 存讀檔正規化：讀檔時只保留合法的季序與價格，壞值丟棄（不補值）。
 *
 * 季序約定：season 取 %4，0 春、1 夏、2 秋、3 冬（與 SeasonalPriceDrift 一致）。
 * 數值全部由 assets/resources/data/life/market-price-tuning.json 注入（暫定，待 PM 裁決）。
 */
import { computeSeasonalPrice } from '../../economy/SeasonalPriceDrift';
import type { SeasonalPriceConfig, PriceTrend } from '../../economy/SeasonalPriceDrift';
import { clampTo, seededUnit } from '../../economy/PriceFormula';
import type { MarketListing } from '../../shared-base/SharedBaseTypes';

export const MARKET_PRICE_TUNING_SCHEMA = 'market-price-tuning.v1';

export interface SeasonEventDef {
    readonly id: string;
    /** 發生的季節（0 春、1 夏、2 秋、3 冬） */
    readonly season: number;
    /** 每季發生機率（0～1），以 seed 確定性判定 */
    readonly chance: number;
    /** 事件乘數，會再被 eventMultiplierBounds 夾住 */
    readonly multiplier: number;
}

export interface MarketPriceTuning {
    readonly schema: string;
    readonly provisional: boolean;
    readonly seasonEvents: readonly SeasonEventDef[];
    readonly eventMultiplierBounds: { readonly min: number; readonly max: number };
    /** 成交雙方 id 以這些前綴開頭即視為電腦武將（例如 npc:） */
    readonly aiPartyPrefixes: readonly string[];
    /** AI 參與的成交計入供需的權重；1 = 與玩家成交相同 */
    readonly aiTradeWeight: number;
}

export interface MarketPriceInput {
    readonly goodId: string;
    readonly cityId: string;
    /** 基準價（金，正整數） */
    readonly basePrice: number;
    /** 絕對季序（year*4+season） */
    readonly season: number;
    /** 掛單表（含已成交與未成交），供計算近期成交加權 */
    readonly listings: readonly MarketListing[];
    /** 上一季價格；null／未給表示首次報價 */
    readonly prevPrice?: number | null;
    /** 存檔種子，決定本季哪些事件發生；同種子同結果 */
    readonly saveSeed: string;
}

export interface MarketPriceQuote {
    readonly price: number;
    readonly trend: PriceTrend;
    readonly arrow: string;
    readonly activeEventIds: readonly string[];
    readonly factors: {
        readonly seasonal: number;
        readonly demand: number;
        readonly fluctuation: number;
        readonly event: number;
        /** AI 加權後的近期成交數（非整數也可） */
        readonly recentSold: number;
    };
}

export interface MarketPriceState {
    /** 最後一次定價的絕對季序；無則 null */
    readonly lastSeason: number | null;
    /** goodId → 上一季價格（正整數） */
    readonly prices: Readonly<Record<string, number>>;
}

const ARROW: Record<PriceTrend, string> = { up: '▲', down: '▼', flat: '–' };

function need(ok: boolean, msg: string): void {
    if (!ok) throw new Error(`market-price: ${msg}`);
}

function seasonIndex(season: number): number {
    return ((Math.floor(season) % 4) + 4) % 4;
}

/** 驗證季節事件設定（缺欄位或數值不合理直接丟錯，不靜默補值）。 */
export function parseMarketPriceTuning(raw: unknown): MarketPriceTuning {
    const r = raw as Record<string, any> | null;
    need(!!r && typeof r === 'object', '設定必須為物件');
    need(r!.schema === MARKET_PRICE_TUNING_SCHEMA, 'schema 不符');
    const num = (v: unknown, path: string): number => {
        need(typeof v === 'number' && Number.isFinite(v), `${path} 必須為有限數字`);
        return v as number;
    };
    need(Array.isArray(r!.seasonEvents), 'seasonEvents 需為陣列');
    const seen = new Set<string>();
    const seasonEvents: SeasonEventDef[] = (r!.seasonEvents as any[]).map((e, i) => {
        need(typeof e?.id === 'string' && e.id.length > 0, `seasonEvents[${i}].id 必填`);
        need(!seen.has(e.id), `seasonEvents 事件 id 重複：${e.id}`);
        seen.add(e.id);
        const season = num(e.season, `seasonEvents[${i}].season`);
        need(Number.isInteger(season) && season >= 0 && season <= 3, `seasonEvents[${i}].season 需為 0～3`);
        const chance = num(e.chance, `seasonEvents[${i}].chance`);
        need(chance >= 0 && chance <= 1, `seasonEvents[${i}].chance 需在 0～1`);
        const multiplier = num(e.multiplier, `seasonEvents[${i}].multiplier`);
        need(multiplier > 0, `seasonEvents[${i}].multiplier 需為正數`);
        return { id: e.id, season, chance, multiplier };
    });
    const bMin = num(r!.eventMultiplierBounds?.min, 'eventMultiplierBounds.min');
    const bMax = num(r!.eventMultiplierBounds?.max, 'eventMultiplierBounds.max');
    need(bMin > 0 && bMin <= 1 && bMax >= 1, 'eventMultiplierBounds 需包住 1');
    need(Array.isArray(r!.aiPartyPrefixes) && (r!.aiPartyPrefixes as unknown[]).every((p) => typeof p === 'string'), 'aiPartyPrefixes 需為字串陣列');
    const aiTradeWeight = num(r!.aiTradeWeight, 'aiTradeWeight');
    need(aiTradeWeight >= 0 && aiTradeWeight <= 5, 'aiTradeWeight 需在 0～5');
    return {
        schema: r!.schema,
        provisional: r!.provisional === true,
        seasonEvents,
        eventMultiplierBounds: { min: bMin, max: bMax },
        aiPartyPrefixes: [...(r!.aiPartyPrefixes as string[])],
        aiTradeWeight,
    };
}

/** 本季會發生的事件 id（確定性：同 seed、同季、同事件 → 同結果）。 */
export function rollSeasonEvents(tuning: MarketPriceTuning, saveSeed: string, season: number): string[] {
    const idx = seasonIndex(season);
    return tuning.seasonEvents
        .filter((e) => e.season === idx)
        .filter((e) => seededUnit(`${saveSeed}|${season}|event|${e.id}`) < e.chance)
        .map((e) => e.id);
}

/** 本季事件乘數：發生事件的乘積，夾在 eventMultiplierBounds 之內；沒有事件為 1。 */
export function seasonEventMultiplier(tuning: MarketPriceTuning, activeEventIds: readonly string[]): number {
    if (activeEventIds.length === 0) return 1;
    let m = 1;
    for (const id of activeEventIds) {
        const def = tuning.seasonEvents.find((e) => e.id === id);
        if (def) m *= def.multiplier;
    }
    return clampTo(m, tuning.eventMultiplierBounds.min, tuning.eventMultiplierBounds.max);
}

function isAiParty(id: string | null, tuning: MarketPriceTuning): boolean {
    if (id === null) return false;
    return tuning.aiPartyPrefixes.some((p) => id.startsWith(p));
}

/**
 * 近期成交加權數：視窗內 (season-window, season] 已成交的掛單，
 * 任一方為 AI 即乘 aiTradeWeight，否則乘 1。
 */
export function weightedRecentSold(
    listings: readonly MarketListing[],
    itemId: string,
    season: number,
    window: number,
    tuning: MarketPriceTuning,
): number {
    let total = 0;
    for (const l of listings) {
        if (l.itemId !== itemId || l.settledAt === null) continue;
        if (!(l.settledAt <= season && l.settledAt > season - window)) continue;
        const ai = isAiParty(l.sellerId, tuning) || isAiParty(l.buyerId, tuning);
        total += ai ? tuning.aiTradeWeight : 1;
    }
    return total;
}

/**
 * 計算單一商品本季市價。
 * 流程：季節×供需×小波動（SeasonalPriceDrift）→ 乘季節事件 → 再夾回全域上下限與單季上限。
 */
export function quoteMarketPrice(
    input: MarketPriceInput,
    drift: SeasonalPriceConfig,
    tuning: MarketPriceTuning,
): MarketPriceQuote {
    const recentSold = weightedRecentSold(input.listings, input.goodId, input.season, drift.demand.window, tuning);
    const base = computeSeasonalPrice(
        {
            goodId: input.goodId,
            cityId: input.cityId,
            basePrice: input.basePrice,
            season: input.season,
            recentSold,
            prevPrice: input.prevPrice ?? null,
        },
        drift,
    );

    const activeEventIds = rollSeasonEvents(tuning, input.saveSeed, input.season);
    const event = seasonEventMultiplier(tuning, activeEventIds);

    const lo = Math.ceil(input.basePrice * drift.bounds.min);
    const hi = Math.floor(input.basePrice * drift.bounds.max);
    let price = clampTo(Math.round(base.price * event), lo, hi);
    const prev = input.prevPrice;
    if (prev !== null && prev !== undefined && prev > 0) {
        const cap = drift.maxSeasonChange;
        price = clampTo(price, Math.ceil(prev * (1 - cap)), Math.floor(prev * (1 + cap)));
        price = clampTo(price, lo, hi);
    }
    price = Math.max(1, price);

    const ref = prev !== null && prev !== undefined && prev > 0 ? prev : input.basePrice;
    const ratio = price / ref - 1;
    const trend: PriceTrend = ratio > drift.trendThreshold ? 'up' : ratio < -drift.trendThreshold ? 'down' : 'flat';

    return {
        price,
        trend,
        arrow: ARROW[trend],
        activeEventIds,
        factors: {
            seasonal: base.factors.seasonal,
            demand: base.factors.demand,
            fluctuation: base.factors.fluctuation,
            event,
            recentSold,
        },
    };
}

/** 讀檔正規化：季序非有限數 → null；價格只保留正整數，其餘丟棄（不補值）。 */
export function normalizeMarketPriceState(raw: unknown): MarketPriceState {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const lastSeason =
        typeof r.lastSeason === 'number' && Number.isInteger(r.lastSeason) ? r.lastSeason : null;
    const prices: Record<string, number> = {};
    const src = r.prices && typeof r.prices === 'object' && !Array.isArray(r.prices) ? (r.prices as Record<string, unknown>) : {};
    for (const key of Object.keys(src)) {
        const v = src[key];
        if (typeof v === 'number' && Number.isInteger(v) && v > 0) prices[key] = v;
    }
    return { lastSeason, prices };
}

/** 把本季報價寫回狀態（供下一季當 prevPrice）。 */
export function applyQuoteToState(state: MarketPriceState, goodId: string, season: number, quote: MarketPriceQuote): MarketPriceState {
    return {
        lastSeason: season,
        prices: { ...state.prices, [goodId]: quote.price },
    };
}
