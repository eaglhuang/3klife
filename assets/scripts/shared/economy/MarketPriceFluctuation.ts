// @spec-source → 生活經濟循環（使用者 12/03 口述）：市場物價波動；數值全部在 assets/resources/data/market-price-fluctuation.json（暫定，待 PM 裁決）
/**
 * MarketPriceFluctuation — 市場物價波動的純邏輯（零依賴，不 import cc）。
 *
 * 組成：季節係數 × 同季同物品的確定性波動 × 事件加成，最後夾在上下限之間。
 * - 同一存檔、同一季、同一物品、同一 seed → 結果固定（可存檔重現，不會每次開啟變價）。
 * - seed 由呼叫端決定；建議用「存檔種子｜年份」，讓每一年的波動不同但同年同季固定。
 * - 數值只來自 MarketPriceConfig；DEFAULT_MARKET_PRICE_CONFIG 是 JSON 缺檔時的後備，
 *   內容必須與 market-price-fluctuation.json 一致（測試鎖定）。
 * - 玩家看到的行情字樣放在資料檔 playerText，這裡只回傳分級結果（high / low / normal）。
 *
 * d07 接線（成品入庫出售，一行）：shop.sell 結算售價時改為
 *   quote(basePrice, itemId, seasonIndex, `${saveSeed}|${year}`, { categoryKey, eventId })
 * 目前尚未接入任何畫面或 shop.sell；本模組只提供計算與文字分級。
 *
 * Unity 對照：像 ScriptableObject 的市價曲線表，執行期只讀，不存檔；倍率計算集中在一個入口。
 */

import { computeSeasonalPrice } from '../../core/economy/SeasonalPriceDrift';
import type { SeasonalPriceConfig, PriceTrend } from '../../core/economy/SeasonalPriceDrift';
import { clampTo, seededUnit } from '../../core/economy/PriceFormula';
import { capPriceMultiplier, capPriceRise } from './PriceRiseCap';
import type { MarketListing } from '../../core/shared-base/SharedBaseTypes';

export interface MarketPriceConfig {
    /** 季節係數，索引即季節 index（0 起算）；長度即一年的季數 */
    readonly seasonCoefficients: readonly number[];
    /** 同季同物品隨機波動的半幅，0.15 = 上下各 15% */
    readonly fluctuationBand: number;
    /** 最終倍率下限與上限 */
    readonly minMultiplier: number;
    readonly maxMultiplier: number;
    /** 事件 id → 倍率；不在表內的事件視為 1 */
    readonly eventMultipliers: Readonly<Record<string, number>>;
    /** 品類 key → 波動半幅的縮放；不在表內視為 1 */
    readonly categoryBandScale: Readonly<Record<string, number>>;
    /** 行情分級門檻：倍率 ≥ high 為偏高，≤ low 為偏低，其餘為平穩 */
    readonly priceBandThresholds: { readonly high: number; readonly low: number };
    /** 玩家可見行情字樣（白話繁中） */
    readonly playerText: { readonly high: string; readonly low: string; readonly normal: string };
}

export interface MarketQuoteOptions {
    /** 品類 key，用來縮放波動幅度（例如 food／tool／luxury） */
    readonly categoryKey?: string;
    /** 當期事件 id（例如 famine、harvest），沒有就不傳 */
    readonly eventId?: string;
}

export type MarketPriceBand = 'high' | 'low' | 'normal';

export const DEFAULT_MARKET_PRICE_CONFIG: MarketPriceConfig = Object.freeze({
    seasonCoefficients: Object.freeze([0.95, 1.0, 1.05, 1.1]),
    fluctuationBand: 0.15,
    minMultiplier: 0.6,
    maxMultiplier: 1.6,
    eventMultipliers: Object.freeze({ famine: 1.3, harvest: 0.85, festival: 1.15 }),
    categoryBandScale: Object.freeze({ food: 1.0, tool: 0.6, luxury: 1.4 }),
    priceBandThresholds: Object.freeze({ high: 1.08, low: 0.92 }),
    playerText: Object.freeze({ high: '今日行情偏高', low: '今日行情偏低', normal: '今日行情平穩' }),
});

/** 字串 → [0,1) 的確定性數值（FNV-1a 32 位元＋尾端混合），同輸入永遠同輸出。 */
export function hashToUnit(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    return (h >>> 0) / 0x100000000;
}

/** 季節 index 正規化：非有限數字視為第 0 季，超出範圍則循環（負數也循環）。 */
export function normalizeSeasonIndex(seasonIndex: number, seasonCount: number): number {
    if (!Number.isFinite(seasonIndex) || seasonCount <= 0) return 0;
    const n = Math.floor(seasonIndex);
    return ((n % seasonCount) + seasonCount) % seasonCount;
}

/**
 * 物價倍率（已夾上下限、四捨五入到小數 4 位，確保存檔比對穩定）。
 * 同 itemId／seasonIndex／seed／options → 同結果。
 */
export function priceMultiplier(
    itemId: string,
    seasonIndex: number,
    seed: number | string,
    options: MarketQuoteOptions = {},
    config: MarketPriceConfig = DEFAULT_MARKET_PRICE_CONFIG,
): number {
    const seasons = config.seasonCoefficients;
    const season = normalizeSeasonIndex(seasonIndex, seasons.length);
    const seasonal = seasons[season] ?? 1;

    const noise = hashToUnit(`${String(seed)}|${itemId}|${season}`); // [0,1)
    const scale = (options.categoryKey !== undefined ? config.categoryBandScale[options.categoryKey] : undefined) ?? 1;
    const band = config.fluctuationBand * scale;
    const jitter = (noise * 2 - 1) * band; // [-band, band)

    const event = (options.eventId !== undefined ? config.eventMultipliers[options.eventId] : undefined) ?? 1;

    const raw = seasonal * (1 + jitter) * event;
    const clamped = capPriceMultiplier(Math.min(config.maxMultiplier, Math.max(config.minMultiplier, raw)));
    return Math.round(clamped * 10000) / 10000;
}

/**
 * 實際售價：basePrice × 倍率，四捨五入為整數。
 * basePrice 非正或非有限數字回 0；正的基價最低回 1，避免整數四捨五入後變 0。
 */
export function quote(
    basePrice: number,
    itemId: string,
    seasonIndex: number,
    seed: number | string,
    options: MarketQuoteOptions = {},
    config: MarketPriceConfig = DEFAULT_MARKET_PRICE_CONFIG,
): number {
    if (!Number.isFinite(basePrice) || basePrice <= 0) return 0;
    const multiplier = priceMultiplier(itemId, seasonIndex, seed, options, config);
    // 取整後再套漲幅上限（≤ 基價 1.35 倍，且至少為基價本身）
    return capPriceRise(basePrice, Math.max(1, Math.round(basePrice * multiplier)));
}

/** 倍率分級：偏高／偏低／平穩。 */
export function classifyPriceBand(multiplier: number, config: MarketPriceConfig = DEFAULT_MARKET_PRICE_CONFIG): MarketPriceBand {
    if (!Number.isFinite(multiplier)) return 'normal';
    if (multiplier >= config.priceBandThresholds.high) return 'high';
    if (multiplier <= config.priceBandThresholds.low) return 'low';
    return 'normal';
}

/** 玩家可見的行情字樣（取自資料檔 playerText）。 */
export function describePriceBand(multiplier: number, config: MarketPriceConfig = DEFAULT_MARKET_PRICE_CONFIG): string {
    return config.playerText[classifyPriceBand(multiplier, config)];
}

// ---- 季節事件、AI 買賣權重、讀檔正規化（併入自 core/systems/life/MarketPrice，12/11 裁決合併）----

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
    // 最後一步才套本上限（舊存檔的高價也會被壓回來）；跌幅不受影響
    price = Math.max(1, capPriceRise(input.basePrice, price));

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
