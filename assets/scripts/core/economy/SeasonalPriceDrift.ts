/**
 * SeasonalPriceDrift — 市場作品價格浮動（季節＋近期賣出數＋小幅確定性波動，純函式）
 *
 * 價格 ＝ basePrice × 季節係數 × 供需係數 × 小波動，
 *   - 季節係數：依季序 season%4 查表（春夏秋冬），秋收便宜、冬季較貴。
 *   - 供需係數：近期成交筆數（視窗內，由呼叫端用 countRecentSales 算）高於參考值則上揚，低於則下跌，受 clamp。
 *   - 小波動：以「城市｜季｜商品」為種子，同種子同結果。
 *   - 全域上下限：相對 basePrice 的 bounds；單季變動上限：相對上一季價格 maxSeasonChange（預設 ±25%）。
 *
 * 回歸：價格只由「當季季節＋當季近期賣出數」決定，賣出數回到參考值後價格自然回到錨點，
 *       不累積漂移，因此不會一路漲或一路跌。
 * 約束：不依賴 cc，不讀檔、不寫存檔；係數全部由 seasonal-price-drift.provisional.json 注入。
 *       金＝國家府庫，本模組只輸出金價（整數，最低 1）。
 */
import type { MarketListing } from '../shared-base/SharedBaseTypes';
import { clampTo, seededUnit } from './PriceFormula';
import { capPriceRise } from '../../shared/economy/PriceRiseCap';

export interface SeasonalPriceConfig {
    readonly schema: string;
    readonly provisional: boolean;
    readonly seasonalFactor: readonly number[];
    readonly demand: {
        readonly referenceSold: number;
        readonly sensitivity: number;
        readonly window: number;
        readonly min: number;
        readonly max: number;
    };
    readonly fluctuation: { readonly amplitude: number };
    readonly bounds: { readonly min: number; readonly max: number };
    readonly maxSeasonChange: number;
    readonly trendThreshold: number;
}

export interface SeasonalPriceInput {
    readonly goodId: string;
    readonly cityId: string;
    /** 基準價（金，正整數）；價格以此為錨 */
    readonly basePrice: number;
    /** 絕對季序（year*4+season） */
    readonly season: number;
    /** 近期成交筆數（視窗內，見 countRecentSales） */
    readonly recentSold: number;
    /** 上一季的價格；提供時套用單季變動上限，未提供表示首次報價 */
    readonly prevPrice?: number | null;
}

export type PriceTrend = 'up' | 'down' | 'flat';

export interface SeasonalPriceQuote {
    /** 最終金價（整數，最低 1） */
    readonly price: number;
    /** 未套單季上限與取整前的錨點價格，供測試與除錯 */
    readonly anchorPrice: number;
    readonly trend: PriceTrend;
    /** 漲跌箭頭：▲ 漲、▼ 跌、– 持平（相對上一季價格，無則相對基準價） */
    readonly arrow: string;
    readonly factors: { readonly seasonal: number; readonly demand: number; readonly fluctuation: number };
}

const ARROW: Record<PriceTrend, string> = { up: '▲', down: '▼', flat: '–' };

function need(ok: boolean, msg: string): void {
    if (!ok) throw new Error(`seasonal-price-drift: ${msg}`);
}

/** 驗證注入的係數設定（缺欄位或數值不合理直接丟錯，不靜默補值）。 */
export function parseSeasonalPriceConfig(raw: unknown): SeasonalPriceConfig {
    const r = raw as Record<string, any> | null;
    need(!!r && typeof r === 'object', '設定必須為物件');
    need(r!.schema === 'seasonal-price-drift.v1', 'schema 不符');
    const num = (v: unknown, path: string): number => {
        need(typeof v === 'number' && Number.isFinite(v), `${path} 必須為有限數字`);
        return v as number;
    };
    need(Array.isArray(r!.seasonalFactor) && r!.seasonalFactor.length === 4, 'seasonalFactor 需為四季（4 筆）');
    const seasonal = (r!.seasonalFactor as unknown[]).map((v, i) => {
        const x = num(v, `seasonalFactor[${i}]`);
        need(x > 0, `seasonalFactor[${i}] 必須為正數`);
        return x;
    });
    const demand = {
        referenceSold: num(r!.demand?.referenceSold, 'demand.referenceSold'),
        sensitivity: num(r!.demand?.sensitivity, 'demand.sensitivity'),
        window: num(r!.demand?.window, 'demand.window'),
        min: num(r!.demand?.min, 'demand.min'),
        max: num(r!.demand?.max, 'demand.max'),
    };
    need(demand.referenceSold > 0 && demand.sensitivity >= 0 && demand.window >= 1, 'demand 參數');
    need(demand.min > 0 && demand.min <= 1 && demand.max >= 1, 'demand 上下限需包住 1');
    const amplitude = num(r!.fluctuation?.amplitude, 'fluctuation.amplitude');
    need(amplitude >= 0 && amplitude <= 0.1, 'fluctuation.amplitude 需在 0～0.1');
    const bounds = { min: num(r!.bounds?.min, 'bounds.min'), max: num(r!.bounds?.max, 'bounds.max') };
    need(bounds.min > 0 && bounds.min <= 1 && bounds.max >= 1, 'bounds 上下限需包住 1');
    const maxSeasonChange = num(r!.maxSeasonChange, 'maxSeasonChange');
    need(maxSeasonChange > 0 && maxSeasonChange <= 1, 'maxSeasonChange 需在 (0,1]');
    const trendThreshold = num(r!.trendThreshold, 'trendThreshold');
    need(trendThreshold >= 0 && trendThreshold < 1, 'trendThreshold 需在 [0,1)');
    return {
        schema: r!.schema,
        provisional: r!.provisional === true,
        seasonalFactor: seasonal,
        demand,
        fluctuation: { amplitude },
        bounds,
        maxSeasonChange,
        trendThreshold,
    };
}

/** 季節係數：season 取 %4（0 春、1 夏、2 秋、3 冬）。 */
export function seasonalFactor(config: SeasonalPriceConfig, season: number): number {
    const idx = ((Math.floor(season) % 4) + 4) % 4;
    return config.seasonalFactor[idx];
}

/** 供需係數：近期成交筆數相對參考值的線性變化，clamp 到 demand 區間。 */
export function demandFactor(config: SeasonalPriceConfig, recentSold: number): number {
    const sold = Number.isFinite(recentSold) ? Math.max(0, recentSold) : 0;
    const ref = config.demand.referenceSold;
    const raw = 1 + config.demand.sensitivity * ((sold - ref) / ref);
    return clampTo(raw, config.demand.min, config.demand.max);
}

/** 小幅確定性波動：[1-amp, 1+amp]，同種子同結果。 */
export function driftWiggle(cityId: string, season: number, goodId: string, amplitude: number): number {
    const u = seededUnit(`${cityId}|${season}|${goodId}`);
    return 1 + (u * 2 - 1) * amplitude;
}

/** 計算本季市場價（整數金）。 */
export function computeSeasonalPrice(input: SeasonalPriceInput, config: SeasonalPriceConfig): SeasonalPriceQuote {
    need(Number.isInteger(input.basePrice) && input.basePrice > 0, 'basePrice 需為正整數');
    need(Number.isInteger(input.season), 'season 需為整數季序');
    const base = input.basePrice;
    const seasonal = seasonalFactor(config, input.season);
    const demand = demandFactor(config, input.recentSold);
    const fluctuation = driftWiggle(input.cityId, input.season, input.goodId, config.fluctuation.amplitude);

    const anchorPrice = base * seasonal * demand * fluctuation;
    const lo = base * config.bounds.min;
    const hi = base * config.bounds.max;
    const globalLo = Math.ceil(lo);
    const globalHi = Math.floor(hi);

    let price = clampTo(Math.round(clampTo(anchorPrice, lo, hi)), globalLo, globalHi);
    const prev = input.prevPrice;
    if (prev !== null && prev !== undefined && prev > 0) {
        // 單季上限：整數化後的區間，先套單季上限再回到全域區間（兩者交集內不會違反單季上限）
        const cap = config.maxSeasonChange;
        const cLo = Math.ceil(prev * (1 - cap));
        const cHi = Math.floor(prev * (1 + cap));
        price = clampTo(price, cLo, cHi);
        price = clampTo(price, globalLo, globalHi);
    }
    // 最後一步才套漲幅上限（≤ 基價 1.35 倍）；舊存檔的高價也會被壓回來，跌幅不受影響
    price = Math.max(1, capPriceRise(base, price));

    const ref = prev !== null && prev !== undefined && prev > 0 ? prev : base;
    const ratio = price / ref - 1;
    const trend: PriceTrend = ratio > config.trendThreshold ? 'up' : ratio < -config.trendThreshold ? 'down' : 'flat';
    return {
        price,
        anchorPrice,
        trend,
        arrow: ARROW[trend],
        factors: { seasonal, demand, fluctuation },
    };
}

/** 從掛單表計算某商品在視窗內（season-window, season]）的成交筆數，供 recentSold 使用。 */
export function countRecentSales(
    listings: readonly MarketListing[],
    itemId: string,
    season: number,
    window: number,
): number {
    let n = 0;
    for (const l of listings) {
        if (l.itemId !== itemId || l.settledAt === null) continue;
        if (l.settledAt <= season && l.settledAt > season - window) n++;
    }
    return n;
}
