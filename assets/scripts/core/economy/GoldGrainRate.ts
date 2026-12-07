/**
 * GoldGrainRate — 黃金換糧草比率浮動（包23 M2，PROG-2-10629，純函式）
 *
 * 定義：goldPerGrain ＝ 換一單位糧草需要的金（金＝國家府庫黃金，糧＝府庫糧草）。
 *   - 糧草變貴（數值上升）：戰爭中、戰後遞減期、天災（糧草屬食材分類）。
 *   - 糧草變便宜（數值下降）：豐收（糧草屬食材分類）。
 *   - 另有小幅確定性波動，同季同種子同結果。
 *   - 上下限分兩組（PROG-2-10923）：
 *       · 平時（事件係數為 1）：normalGrainPerGold（1 金可換 8～15 糧，基準 10）換算成 goldPerGrain 區間。
 *       · 事件期間（戰爭中、戰後遞減、天災、豐收）：eventBounds 極端上下限，允許超出平時區間。
 *     分組的原因：戰爭（×1.8）與戰後峰值（×1.6）若共用平時上限，會被截成同一個數字（8 糧）而失去差異。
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
    /** 事件期間的極端上下限（金／糧）；戰爭、戰後、天災、豐收皆套用此組。 */
    readonly eventBounds: { readonly min: number; readonly max: number };
    /** 平時行情上下限（金／糧），由 normalGrainPerGold 換算為 [1／max, 1／min]。 */
    readonly normalBounds: { readonly min: number; readonly max: number };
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
    const min = num(r.eventBounds?.min, 'eventBounds.min');
    const max = num(r.eventBounds?.max, 'eventBounds.max');
    if (min > max) throw new Error('gold-grain-rate: eventBounds min 大於 max');
    const grainMin = num(r.normalGrainPerGold?.min, 'normalGrainPerGold.min');
    const grainMax = num(r.normalGrainPerGold?.max, 'normalGrainPerGold.max');
    if (grainMin <= 0 || grainMin > grainMax) {
        throw new Error('gold-grain-rate: normalGrainPerGold 必須滿足 0 < min ≤ max');
    }
    const baseGoldPerGrain = num(r.baseGoldPerGrain, 'baseGoldPerGrain');
    if (baseGoldPerGrain <= 0) throw new Error('gold-grain-rate: baseGoldPerGrain 必須大於 0');
    return {
        schema: r.schema,
        provisional: r.provisional === true,
        baseGoldPerGrain,
        grainCategory: r.grainCategory,
        fluctuationAmplitude: num(r.fluctuationAmplitude, 'fluctuationAmplitude'),
        eventBounds: { min, max },
        normalBounds: { min: 1 / grainMax, max: 1 / grainMin },
    };
}

/**
 * 計算本季黃金換糧草比率。
 * 公式：base × 事件係數（戰中／戰後／天災／豐收，沿用 PriceFormula） × 小幅波動 → clamp。
 * clamp 區間：事件係數不為 1 時用 eventBounds；否則用 normalBounds。
 * 註：事件結束的那一季會從 eventBounds 切回 normalBounds，因波動僅 ±2%，平時基準下不會跳動。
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
    const bounds = event !== 1 ? params.eventBounds : params.normalBounds;
    const goldPerGrain = clampTo(rawGoldPerGrain, bounds.min, bounds.max);
    return {
        goldPerGrain,
        rawGoldPerGrain,
        factors: { event, fluctuation },
        clamped: goldPerGrain !== rawGoldPerGrain,
    };
}

/**
 * 食物成品換糧草的逐單位匯率（PROG-2-10979）。
 * 食物金值 ＝ grainValue × baseGoldPerGrain（基準季的換糧價）；換成糧草 ＝ 金值 ÷ 本季 goldPerGrain。
 * 結果四捨五入為正整數（convertFoodToGrain 要求整數匯率），最低為 1；本季匯率等於基準時即為 grainValue。
 * grainValue 必須為正整數；匯率與基準必須大於 0，否則丟錯（不靜默補值）。
 */
export function foodGrainRateFromQuote(grainValue: number, quote: GoldGrainRateQuote, baseGoldPerGrain: number): number {
    if (!Number.isInteger(grainValue) || grainValue <= 0) throw new Error('gold-grain-rate: grainValue 必須為正整數');
    if (!(quote.goldPerGrain > 0) || !(baseGoldPerGrain > 0)) throw new Error('gold-grain-rate: 匯率與基準必須大於 0');
    return Math.max(1, Math.round((grainValue * baseGoldPerGrain) / quote.goldPerGrain));
}
