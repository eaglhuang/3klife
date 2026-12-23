/**
 * PriceRiseCap — 市場成交價「最多漲 35%」的共用上限（純函式，零依賴，不 import cc）。
 *
 * 裁定：任何商品成交單價不可高於基礎價的 1.35 倍；只限制漲幅，跌幅不受影響。
 * - 倍率層：capPriceMultiplier 把倍率夾在 1.35 以內。
 * - 整數價層：capPriceRise 把取整後的價格壓到 floor(基價×1.35)，但至少為基價本身
 *   （例：基價 2 → 上限 2，不會因 2.7 四捨五入成 3 而超標）。
 * 乘法用整數運算（base×135÷100）避開 1.35 的浮點誤差，100 → 135。
 */

/** 漲幅上限（相對基礎價） */
export const MAX_PRICE_RISE = 0.35;

/** 倍率上限 1 + MAX_PRICE_RISE */
export const MAX_PRICE_MULTIPLIER = 1 + MAX_PRICE_RISE;

/** 倍率夾在 [0, MAX_PRICE_MULTIPLIER] 以內（只壓上限，不動下限與非有限值以外的輸入）。 */
export function capPriceMultiplier(multiplier: number): number {
    if (Number.isNaN(multiplier)) return multiplier;
    return Math.min(multiplier, MAX_PRICE_MULTIPLIER);
}

/** 整數價的漲價上限：floor(base×1.35)，至少為 base 本身；基價非正或非有限回 0。 */
export function maxRisenPrice(basePrice: number): number {
    if (!Number.isFinite(basePrice) || basePrice <= 0) return 0;
    const scaled = Math.floor((basePrice * 135) / 100);
    return Math.max(basePrice, scaled);
}

/**
 * 把價格壓到漲幅上限之內（只壓高，不抬低）。
 * 基價非正或非有限數字時原樣回傳，由呼叫端既有規則處理。
 */
export function capPriceRise(basePrice: number, price: number): number {
    if (!Number.isFinite(basePrice) || basePrice <= 0) return price;
    return Math.min(price, maxRisenPrice(basePrice));
}
