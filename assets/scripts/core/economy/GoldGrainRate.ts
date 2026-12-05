/**
 * GoldGrainRate — 黃金換糧草比率浮動（包23 M2，PROG-2-10629，純函式）
 *
 * 定義：goldPerGrain ＝ 換一單位糧草需要的金（金＝國家府庫黃金，糧＝府庫糧草）。
 *   - 糧草變貴（數值上升）：戰爭中、戰後遞減期、天災（糧草屬食材分類）。
 *   - 糧草變便宜（數值下降）：豐收（糧草屬食材分類）。
 *   - 另有小幅確定性波動，同季同種子同結果。
 *   - 最後以 bounds 上下限 clamp。
 *
 * 重用：事件與波動係數直接沿用 PriceFormula 的 eventFactor／fluctuationFactor／clampTo，
 *   本模組不修改 PriceFormula 既有行為；係數設定由呼叫端注入（price-formula.provisional.json）。
 *
 * 約束：
 *   - 不依賴 cc，不讀檔、不寫存檔；係數與上下限全部來自 gold-grain-rate.provisional.json（provisional）。
 *   - 不修改 MarketListingModel 與 SeasonPayrollRule。
 */
import {
    PriceEventState,
    PriceFormulaConfig,
    PriceGoodRef,
    clampTo,
    eventFactor,
    fluctuationFactor,
} from './PriceFormula';

/** 黃金換糧草參數（對應 gold-grain-rate.provisional.json）。 */
export interface GoldGrainRateParams {
    readonly schema: 'gold-grain-rate.v1';
    readonly provisional: boolean;
    /** 基準：太平無事時換一單位糧草所需的金（provisional）。 */
    readonly baseGoldPerGrain: number;
    /** 糧草所屬的物價分類，用來套用 PriceFormula 的天災／豐收分類（預設 food）。 */
    readonly grainCategory: string;
    /** 小幅確定性波動振幅（0～1）。 */
    readonly fluctuationAmplitude: number;
    /** 換算比率上下限（金／糧）。 */
    readonly bounds: { readonly min: number; readonly max: number };
}

export interface GoldGrainRateQuery {
    /** 絕對季序，與 PriceFormula 相同（例如 year*4+season）。 */
    readonly season: number;
    /** 國家層級事件狀態：戰爭、戰後、天災、豐收（由呼叫端自各城彙整後注入）。 */
    readonly events?: PriceEventState;
    /** 波動種子範圍，預設 national（全國共用一條比率）。 */
    readonly seedScope?: string;
}

export interface GoldGrainRateQuote {
    /** 最終換算比率（金／糧，已 clamp）。 */
    readonly goldPerGrain: number;
    /** clamp 前的數值，供測試與除錯。 */
    readonly rawGoldPerGrain: number;
    readonly factors: { readonly event: number; readonly fluctuation: number };
    /** 是否觸發上下限 clamp。 */
    readonly clamped: boolean;
}

/** 驗證參數；缺欄位或型別錯誤直接丟錯，不靜默補值。 */
export function parseGoldGrainRateParams(raw: unknown): GoldGrainRateParams {
    const r = raw as Record<string, any> | null;
    if (!r || typeof r !== 'object') throw new Error('gold-grain-rate: 設定必須為物件');
    if (r.schema !== 'gold-grain-rate.v1') throw new Error('gold-grain-rate: schema 不符');
    const num = (v: unknown, path: string): number => {
        if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`gold-grain-rate: ${path} 必須為有限數字`);
        return v;
    };
    if (typeof r.grainCategory !== 'string' || r.grainCategory.length === 0) {
        throw new Error('gold-grain-rate: grainCategory 必須為非空字串');
    }
    const min = num(r.bounds?.min, 'bounds.min');
    const max = num(r.bounds?.max, 'bounds.max');
    if (min > max) throw new Error('gold-grain-rate: bounds min 大於 max');
    const baseGoldPerGrain = num(r.baseGoldPerGrain, 'baseGoldPerGrain');
    if (baseGoldPerGrain <= 0) throw new Error('gold-grain-rate: baseGoldPerGrain 必須大於 0');
    return {
        schema: r.schema,
        provisional: r.provisional === true,
        baseGoldPerGrain,
        grainCategory: r.grainCategory,
        fluctuationAmplitude: num(r.fluctuationAmplitude, 'fluctuationAmplitude'),
        bounds: { min, max },
    };
}

/**
 * 計算本季黃金換糧草比率。
 * 公式：base × 事件係數（戰中／戰後／天災／豐收，沿用 PriceFormula） × 小幅波動 → clamp(bounds)。
 */
export function computeGoldPerGrain(
    query: GoldGrainRateQuery,
    priceConfig: PriceFormulaConfig,
    params: GoldGrainRateParams,
): GoldGrainRateQuote {
    const grain: PriceGoodRef = { id: 'grain', category: params.grainCategory, basePrice: params.baseGoldPerGrain };
    const event = eventFactor(priceConfig, query.season, grain, query.events ?? {});
    const fluctuation = fluctuationFactor(
        query.seedScope ?? 'national',
        query.season,
        grain.id,
        params.fluctuationAmplitude,
    );
    const rawGoldPerGrain = params.baseGoldPerGrain * event * fluctuation;
    const goldPerGrain = clampTo(rawGoldPerGrain, params.bounds.min, params.bounds.max);
    return {
        goldPerGrain,
        rawGoldPerGrain,
        factors: { event, fluctuation },
        clamped: goldPerGrain !== rawGoldPerGrain,
    };
}
