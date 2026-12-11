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
    const clamped = Math.min(config.maxMultiplier, Math.max(config.minMultiplier, raw));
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
    return Math.max(1, Math.round(basePrice * multiplier));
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
