// @spec-source → 生活經濟閉環規格書_包18 §一（12/07 使用者裁決：雜貨鋪日常收銀兩、府庫用黃金）；貨幣與資源總規格書 §2、§4（金銀可轉但有代價，數值待企劃）
/**
 * CurrencyExchange — 黃金（府庫）與銀兩（家族）的換算純函式（零依賴，不 import cc）。
 *
 * 分工（12/07 裁決）：
 * - 雜貨鋪日常小額買賣收「銀兩」（shop.sell 入家族帳，見 LifeMarketSellRules）。
 * - 府庫（官方稅收、薪資、大額）用「黃金」。
 * - 兩者只在這裡換算；本函式不改存檔，只給數字。
 *
 * 比率：1 黃金＝100 銀兩 為 PM 暫定（provisional），數值放在
 * assets/resources/data/currency-exchange.provisional.json；DEFAULT_CURRENCY_EXCHANGE 是缺檔後備，內容必須一致（測試鎖定）。
 * 注意：貨幣總規格 §4 的捐獻換功勳例（捐 1000 銀兩 → 公庫 +800 金）是另一條路徑（損耗 20%），本檔不套用。
 */

export const TREASURY_CURRENCY = 'gold';
export const SHOP_CURRENCY = 'silver';
export const CURRENCY_EXCHANGE_SCHEMA = 'currency-exchange.v1';
export const CURRENCY_EXCHANGE_JSON = 'data/currency-exchange.provisional';

export interface CurrencyExchangeConfigV1 {
    schema: typeof CURRENCY_EXCHANGE_SCHEMA;
    provisional: boolean;
    /** 1 黃金可換的銀兩數（正整數） */
    silverPerGold: number;
}

export const DEFAULT_CURRENCY_EXCHANGE: CurrencyExchangeConfigV1 = Object.freeze({
    schema: CURRENCY_EXCHANGE_SCHEMA,
    provisional: true,
    silverPerGold: 100,
}) as CurrencyExchangeConfigV1;

/** 讀設定：非物件、schema 不對、比率非正整數都回預設。 */
export function normalizeCurrencyExchangeConfig(raw: unknown): CurrencyExchangeConfigV1 {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return DEFAULT_CURRENCY_EXCHANGE;
    const r = raw as Record<string, unknown>;
    if (r.schema !== CURRENCY_EXCHANGE_SCHEMA) return DEFAULT_CURRENCY_EXCHANGE;
    if (typeof r.silverPerGold !== 'number' || !Number.isInteger(r.silverPerGold) || r.silverPerGold <= 0) {
        return DEFAULT_CURRENCY_EXCHANGE;
    }
    return { schema: CURRENCY_EXCHANGE_SCHEMA, provisional: r.provisional !== false, silverPerGold: r.silverPerGold };
}

/** 目前生效的換算設定；開機時由 ServiceLoader 讀 JSON 後注入，缺檔或壞檔時維持預設（1 金＝100 銀兩）。 */
let activeCurrencyExchange: CurrencyExchangeConfigV1 = DEFAULT_CURRENCY_EXCHANGE;

/** 注入換算設定（原始 JSON 物件）。傳 null 或壞資料會退回預設。回傳實際生效的設定。 */
export function setCurrencyExchangeConfig(raw: unknown): CurrencyExchangeConfigV1 {
    activeCurrencyExchange = normalizeCurrencyExchangeConfig(raw);
    return activeCurrencyExchange;
}

/** 取得目前生效的換算設定。 */
export function getCurrencyExchangeConfig(): CurrencyExchangeConfigV1 {
    return activeCurrencyExchange;
}

/** 黃金換銀兩：金額必須是非負整數；結果整數、不損耗。不合法回 null。 */
export function goldToSilver(gold: number, cfg: CurrencyExchangeConfigV1 = getCurrencyExchangeConfig()): number | null {
    if (!Number.isInteger(gold) || gold < 0) return null;
    return gold * cfg.silverPerGold;
}

/**
 * 銀兩換黃金：只換整數黃金，不足一金的餘數留在銀兩。
 * 守恆：gold * silverPerGold + remainder === silver。不合法回 null。
 */
export function silverToGold(
    silver: number,
    cfg: CurrencyExchangeConfigV1 = getCurrencyExchangeConfig(),
): { gold: number; remainder: number } | null {
    if (!Number.isInteger(silver) || silver < 0) return null;
    const gold = Math.floor(silver / cfg.silverPerGold);
    return { gold, remainder: silver - gold * cfg.silverPerGold };
}

/**
 * 畫面用的「約合黃金」提示：銀兩換得出至少 1 黃金才有值，否則回 null（畫面不顯示）。
 * 只讀目前生效的比率，不存檔；改參數後畫面下次重算就跟著變。
 */
export function silverGoldHint(
    silver: number,
    cfg: CurrencyExchangeConfigV1 = getCurrencyExchangeConfig(),
): { gold: number; remainder: number } | null {
    const r = silverToGold(silver, cfg);
    return r && r.gold >= 1 ? r : null;
}

/** 扣款：餘額不足整筆拒絕（回原餘額、ok=false）；通過回扣後餘額。 */
export function trySpend(balance: number, amount: number): { ok: boolean; balance: number } {
    if (!Number.isInteger(amount) || amount <= 0 || !Number.isInteger(balance) || balance < 0) {
        return { ok: false, balance };
    }
    if (balance < amount) return { ok: false, balance };
    return { ok: true, balance: balance - amount };
}
