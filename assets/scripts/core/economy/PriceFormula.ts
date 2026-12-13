/**
 * PriceFormula — 包23 M2 P23-E04 物價公式（純函式，PROG-2-10616）
 *
 * 物價 ＝ 基礎價 × 供需係數 × 城市係數 × 事件係數 × 小幅確定性波動
 *   - 城市係數：產地便宜（origin）、非產地較貴（nonOrigin）
 *   - 事件係數：戰爭中變貴；戰後隨季數遞減回 1；天災食材變貴；豐收變便宜
 *   - 小幅波動：以「城市＋季＋商品」字串做種子，同種子同結果
 *
 * 約束：
 *   - 不依賴 cc，不讀檔、不寫存檔；商品資料與係數皆由呼叫端注入。
 *   - 係數全部來自 price-formula.provisional.json（provisional），程式內不寫死數值。
 *   - 金＝國家府庫，銀兩＝家族。本模組只輸出金價（整數，最低 1）。
 */

/** 係數設定（對應 price-formula.provisional.json） */
export interface PriceFormulaConfig {
    readonly schema: string;
    readonly provisional: boolean;
    readonly cityFactor: { readonly origin: number; readonly nonOrigin: number };
    readonly supplyDemand: { readonly min: number; readonly max: number };
    readonly war: {
        readonly activeMultiplier: number;
        readonly postWarPeakMultiplier: number;
        readonly postWarDecaySeasons: number;
    };
    readonly disaster: { readonly multiplier: number; readonly affectedCategories: readonly string[] };
    readonly harvest: { readonly multiplier: number; readonly affectedCategories: readonly string[] };
    readonly fluctuation: { readonly amplitude: number };
    readonly bounds: {
        readonly war: { readonly min: number; readonly max: number };
        readonly disaster: { readonly min: number; readonly max: number };
        readonly harvest: { readonly min: number; readonly max: number };
    };
}

/** 商品參照（由呼叫端自商品資料注入；不依賴任何 PR 內容） */
export interface PriceGoodRef {
    readonly id: string;
    readonly category: string;
    readonly basePrice: number;
}

/** 城市事件狀態（由呼叫端注入；季為絕對季序，例如 year*4+season） */
export interface PriceEventState {
    /** 本城處於戰爭中 */
    readonly warActive?: boolean;
    /** 最近一次戰爭結束的季序；尚未打過或已結束太久則為 null／undefined */
    readonly warEndedSeason?: number | null;
    /** 本城天災進行中 */
    readonly disasterActive?: boolean;
    /** 本城豐收 */
    readonly harvestActive?: boolean;
}

export interface PriceQuery {
    readonly good: PriceGoodRef;
    readonly cityId: string;
    /** 絕對季序 */
    readonly season: number;
    /** 該商品的產地城市 ID 清單（由呼叫端自特產資料注入） */
    readonly originCityIds: readonly string[];
    /** 供需比，預設 1；會被 clamp 到 supplyDemand 區間 */
    readonly supplyDemandRatio?: number;
    readonly events?: PriceEventState;
}

export interface PriceFactors {
    readonly supplyDemand: number;
    readonly city: number;
    readonly event: number;
    readonly fluctuation: number;
}

export interface PriceQuote {
    /** 最終金價（整數，最低 1） */
    readonly price: number;
    /** 未取整前的數值，供測試與除錯 */
    readonly rawPrice: number;
    readonly factors: PriceFactors;
}

export function clampTo(value: number, min: number, max: number): number {
    if (!Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, value));
}

/** FNV-1a 32 位元雜湊，對字串回傳 [0, 1) 的確定性數值 */
export function seededUnit(seed: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < seed.length; i++) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0) / 0x100000000;
}

/** 小幅確定性波動係數：城市＋季＋商品決定，範圍 [1-amp, 1+amp] */
export function fluctuationFactor(cityId: string, season: number, goodId: string, amplitude: number): number {
    const amp = Math.max(0, amplitude);
    const u = seededUnit(`${cityId}|${season}|${goodId}`);
    return 1 + (u * 2 - 1) * amp;
}

/** 戰後係數：戰爭中給 activeMultiplier；戰後從 postWarPeak 線性遞減回 1 */
export function warFactor(
    config: PriceFormulaConfig,
    season: number,
    events: PriceEventState,
): number {
    if (events.warActive) {
        return clampTo(config.war.activeMultiplier, config.bounds.war.min, config.bounds.war.max);
    }
    const ended = events.warEndedSeason;
    if (ended === null || ended === undefined) return 1;
    const elapsed = season - ended;
    const decay = config.war.postWarDecaySeasons;
    if (elapsed < 0 || decay <= 0 || elapsed >= decay) return 1;
    const peak = clampTo(config.war.postWarPeakMultiplier, config.bounds.war.min, config.bounds.war.max);
    return 1 + (peak - 1) * (1 - elapsed / decay);
}

/** 天災／豐收係數：只作用於設定的分類，多個事件相乘 */
export function eventFactor(
    config: PriceFormulaConfig,
    season: number,
    good: PriceGoodRef,
    events: PriceEventState,
): number {
    let factor = warFactor(config, season, events);
    if (events.disasterActive && config.disaster.affectedCategories.includes(good.category)) {
        factor *= clampTo(config.disaster.multiplier, config.bounds.disaster.min, config.bounds.disaster.max);
    }
    if (events.harvestActive && config.harvest.affectedCategories.includes(good.category)) {
        factor *= clampTo(config.harvest.multiplier, config.bounds.harvest.min, config.bounds.harvest.max);
    }
    return factor;
}

/** 主公式 */
export function computePrice(query: PriceQuery, config: PriceFormulaConfig): PriceQuote {
    const { good, cityId, season } = query;
    const events = query.events ?? {};
    const isOrigin = query.originCityIds.includes(cityId);

    const supplyDemand = clampTo(
        query.supplyDemandRatio ?? 1,
        config.supplyDemand.min,
        config.supplyDemand.max,
    );
    const city = isOrigin ? config.cityFactor.origin : config.cityFactor.nonOrigin;
    const event = eventFactor(config, season, good, events);
    const fluctuation = fluctuationFactor(cityId, season, good.id, config.fluctuation.amplitude);

    const rawPrice = good.basePrice * supplyDemand * city * event * fluctuation;
    const price = Math.max(1, Math.round(rawPrice));
    return {
        price,
        rawPrice,
        factors: { supplyDemand, city, event, fluctuation },
    };
}

/** 驗證注入的係數設定（缺欄位或型別錯誤直接丟錯，不靜默補值） */
export function parsePriceFormulaConfig(raw: unknown): PriceFormulaConfig {
    const r = raw as Record<string, any> | null;
    const num = (v: unknown, path: string): number => {
        if (typeof v !== 'number' || !Number.isFinite(v)) {
            throw new Error(`price-formula: ${path} 必須為有限數字`);
        }
        return v;
    };
    const strs = (v: unknown, path: string): string[] => {
        if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) {
            throw new Error(`price-formula: ${path} 必須為字串陣列`);
        }
        return v as string[];
    };
    if (!r || typeof r !== 'object') throw new Error('price-formula: 設定必須為物件');
    if (r.schema !== 'price-formula.v1') throw new Error('price-formula: schema 不符');
    const bound = (key: 'war' | 'disaster' | 'harvest') => {
        const b = r.bounds?.[key];
        const min = num(b?.min, `bounds.${key}.min`);
        const max = num(b?.max, `bounds.${key}.max`);
        if (min > max) throw new Error(`price-formula: bounds.${key} min 大於 max`);
        return { min, max };
    };
    return {
        schema: r.schema,
        provisional: r.provisional === true,
        cityFactor: {
            origin: num(r.cityFactor?.origin, 'cityFactor.origin'),
            nonOrigin: num(r.cityFactor?.nonOrigin, 'cityFactor.nonOrigin'),
        },
        supplyDemand: {
            min: num(r.supplyDemand?.min, 'supplyDemand.min'),
            max: num(r.supplyDemand?.max, 'supplyDemand.max'),
        },
        war: {
            activeMultiplier: num(r.war?.activeMultiplier, 'war.activeMultiplier'),
            postWarPeakMultiplier: num(r.war?.postWarPeakMultiplier, 'war.postWarPeakMultiplier'),
            postWarDecaySeasons: num(r.war?.postWarDecaySeasons, 'war.postWarDecaySeasons'),
        },
        disaster: {
            multiplier: num(r.disaster?.multiplier, 'disaster.multiplier'),
            affectedCategories: strs(r.disaster?.affectedCategories, 'disaster.affectedCategories'),
        },
        harvest: {
            multiplier: num(r.harvest?.multiplier, 'harvest.multiplier'),
            affectedCategories: strs(r.harvest?.affectedCategories, 'harvest.affectedCategories'),
        },
        fluctuation: { amplitude: num(r.fluctuation?.amplitude, 'fluctuation.amplitude') },
        bounds: { war: bound('war'), disaster: bound('disaster'), harvest: bound('harvest') },
    };
}
