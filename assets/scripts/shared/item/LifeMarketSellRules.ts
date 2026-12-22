// @spec-source → 生活經濟循環第一刀（12/06）：庫房成品賣雜貨鋪換銀兩；物品庫存 base（doc_spec_1184）與共用框架總綱（doc_spec_1182）；PROG-2-10823；售價走物價波動 quote（PROG-2-10834）
/**
 * LifeMarketSellRules — 雜貨鋪收購價表與出售報價（零依賴純函式，不 import cc）。
 *
 * 只有收購表列出的物品收得進來；價格只在這裡查，客戶端不送價格。
 * 數值寫在 assets/resources/data/life-market-sell.json，這裡的 DEFAULT_LIFE_MARKET_SELL 是 JSON 缺檔時的後備，
 * 兩者內容必須一致（測試鎖定）。
 *
 * Unity 對照：像 ScriptableObject 的收購價表，只讀、不存檔。
 */

import {
    classifyPriceBand, DEFAULT_MARKET_PRICE_CONFIG, priceMultiplier, quote,
    type MarketPriceBand, type MarketPriceConfig,
} from '../economy/MarketPriceFluctuation';

export const LIFE_MARKET_SELL_JSON = 'data/life-market-sell';
export const MARKET_PRICE_FLUCTUATION_JSON = 'data/market-price-fluctuation';
export const LIFE_MARKET_SELL_SCHEMA = 'life-market-sell.v1';
export const LIFE_MARKET_CURRENCY = 'silver';

export interface MarketSellPriceV1 {
    itemId: string;
    /** 收購基價（銀兩）。沒有 shopSellSilver 的物品（店裡沒賣）直接用它，不打折。 */
    silver: number;
    /** 選填：店鋪賣給玩家的價（銀兩）。有填就代表店裡有賣，收購基價改為 shopSellSilver × buybackRatio（至少 1）。 */
    shopSellSilver?: number;
}

export interface LifeMarketSellConfigV1 {
    schema: typeof LIFE_MARKET_SELL_SCHEMA;
    currency: string;
    /** 店鋪收購價占賣價的比例（12/22 使用者裁定價差 40% → 0.6）；只套用在有 shopSellSilver 的物品。 */
    buybackRatio: number;
    prices: MarketSellPriceV1[];
}

/** 收購比例後備值（JSON 缺欄位時使用；與 life-market-sell.json 一致）。 */
export const DEFAULT_BUYBACK_RATIO = 0.6;

export const DEFAULT_LIFE_MARKET_SELL: LifeMarketSellConfigV1 = Object.freeze({
    schema: LIFE_MARKET_SELL_SCHEMA,
    currency: LIFE_MARKET_CURRENCY,
    buybackRatio: DEFAULT_BUYBACK_RATIO,
    prices: Object.freeze([
        Object.freeze({ itemId: 'ITEM_SHOP_STEEL_BLADE', silver: 24 }),
        Object.freeze({ itemId: 'ITEM_SHOP_SILK_BOLT', silver: 20 }),
        Object.freeze({ itemId: 'ITEM_SHOP_SNACK_BOX', silver: 14 }),
        Object.freeze({ itemId: 'ITEM_SHOP_RARE_BOOK', silver: 30 }),
        Object.freeze({ itemId: 'ITEM_SHOP_TEA_LEAF', silver: 18 }),
        Object.freeze({ itemId: 'ITEM_SHOP_BASKET', silver: 12 }),
    ]) as MarketSellPriceV1[],
}) as LifeMarketSellConfigV1;

/** 讀設定：非物件或幣別不對回預設；壞列丟掉（itemId 空、單價非正整數、重複 id 只留第一筆）。 */
export function normalizeLifeMarketSellConfig(raw: unknown): LifeMarketSellConfigV1 {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return DEFAULT_LIFE_MARKET_SELL;
    const src = raw as Record<string, unknown>;
    if (src.currency !== LIFE_MARKET_CURRENCY || !Array.isArray(src.prices)) return DEFAULT_LIFE_MARKET_SELL;
    const seen = new Set<string>();
    const prices: MarketSellPriceV1[] = [];
    for (const row of src.prices) {
        if (!row || typeof row !== 'object') continue;
        const r = row as Record<string, unknown>;
        if (typeof r.itemId !== 'string' || r.itemId.length === 0) continue;
        if (typeof r.silver !== 'number' || !Number.isInteger(r.silver) || r.silver <= 0) continue;
        if (seen.has(r.itemId)) continue;
        seen.add(r.itemId);
        const shop = r.shopSellSilver;
        if (shop !== undefined && (typeof shop !== 'number' || !Number.isInteger(shop) || shop <= 0)) continue;
        prices.push(shop === undefined ? { itemId: r.itemId, silver: r.silver } : { itemId: r.itemId, silver: r.silver, shopSellSilver: shop });
    }
    const ratio = typeof src.buybackRatio === 'number' && Number.isFinite(src.buybackRatio) && src.buybackRatio > 0 && src.buybackRatio <= 1
        ? src.buybackRatio : DEFAULT_BUYBACK_RATIO;
    return { schema: LIFE_MARKET_SELL_SCHEMA, currency: LIFE_MARKET_CURRENCY, buybackRatio: ratio, prices };
}

/** 收購基價；不在收購表的物品回 null（＝收不進來）。店裡有賣的物品＝店鋪賣價 × buybackRatio（至少 1），沒賣的維持表內收購價。 */
export function findSellPrice(config: LifeMarketSellConfigV1, itemId: string): number | null {
    const row = config.prices.find((p) => p.itemId === itemId);
    if (!row) return null;
    if (row.shopSellSilver === undefined) return row.silver;
    // 正數半進位取整：floor(x + 0.5)（determinism 檢查禁用 Math.round，見 tools_node/check-battle-determinism.js）
    return Math.max(1, Math.floor(row.shopSellSilver * config.buybackRatio + 0.5));
}

/** 行情上下文：季節 index 與行情種子（呼叫端組成「存檔種子｜年份」）。 */
export interface MarketSellContext {
    readonly seasonIndex: number;
    readonly seed: string;
}

export const DEFAULT_MARKET_SELL_CONTEXT: MarketSellContext = Object.freeze({ seasonIndex: 0, seed: 'default' });

/** 行情設定讀入：缺檔或結構不對回內建預設；其餘欄位沿用預設。 */
export function normalizeMarketPriceConfig(raw: unknown): MarketPriceConfig {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return DEFAULT_MARKET_PRICE_CONFIG;
    const r = raw as Partial<MarketPriceConfig>;
    if (!Array.isArray(r.seasonCoefficients) || r.seasonCoefficients.length === 0) return DEFAULT_MARKET_PRICE_CONFIG;
    return { ...DEFAULT_MARKET_PRICE_CONFIG, ...r } as MarketPriceConfig;
}

/** 單價：收購表基價經行情 quote 換算；不在收購表回 null。 */
export function sellUnitSilver(
    config: LifeMarketSellConfigV1,
    itemId: string,
    ctx: MarketSellContext = DEFAULT_MARKET_SELL_CONTEXT,
    market: MarketPriceConfig = DEFAULT_MARKET_PRICE_CONFIG,
): number | null {
    const base = findSellPrice(config, itemId);
    if (base === null) return null;
    return quote(base, itemId, ctx.seasonIndex, ctx.seed, {}, market);
}

/** 該物品今日行情分級（偏高／偏低／平穩），給面板顯示用。 */
export function sellPriceBand(
    itemId: string,
    ctx: MarketSellContext = DEFAULT_MARKET_SELL_CONTEXT,
    market: MarketPriceConfig = DEFAULT_MARKET_PRICE_CONFIG,
): MarketPriceBand {
    return classifyPriceBand(priceMultiplier(itemId, ctx.seasonIndex, ctx.seed, {}, market), market);
}

export type SellRejectReason = 'INVALID_QTY' | 'NOT_SELLABLE' | 'INSUFFICIENT';

export type SellQuote =
    | { ok: true; unitSilver: number; total: number; left: number }
    | { ok: false; reason: SellRejectReason; have: number };

/** 出售報價：qty 必須是正整數、物品在收購表內、持有量足夠；全部通過才算錢。單價走行情 quote。 */
export function sellQuote(
    config: LifeMarketSellConfigV1,
    itemId: string,
    qty: number,
    have: number,
    ctx: MarketSellContext = DEFAULT_MARKET_SELL_CONTEXT,
    market: MarketPriceConfig = DEFAULT_MARKET_PRICE_CONFIG,
): SellQuote {
    if (!Number.isInteger(qty) || qty <= 0) return { ok: false, reason: 'INVALID_QTY', have };
    const unit = sellUnitSilver(config, itemId, ctx, market);
    if (unit === null) return { ok: false, reason: 'NOT_SELLABLE', have };
    if (have < qty) return { ok: false, reason: 'INSUFFICIENT', have };
    return { ok: true, unitSilver: unit, total: unit * qty, left: have - qty };
}
