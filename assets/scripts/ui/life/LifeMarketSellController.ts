// @spec-source → 生活經濟循環第一刀（12/06）：雜貨鋪出售清單與出售面板的邏輯；PROG-2-10823；單價與行情 PROG-2-10834
/**
 * LifeMarketSellController — 雜貨鋪「出售」清單與出售動作（純邏輯，不依賴 cc，可直接在 tests 跑）。
 *
 * 清單只列庫房裡「收購表有收」且數量大於 0 的成品；單價與行情分級由 shop.sell.prices 權威端給，
 * 數量從 item.list 讀，出售一律走 shop.sell。畫面（Cocos 面板）只接這裡的 rows 與 outcome，不自己算錢。
 * 失敗訊息回 i18n key（messageKey），由面板用 t() 轉成白話文字。
 */
import type { ItemListResult, ShopSellPricesResult, ShopSellResult } from '../../shared/api/ApiCommands';
import { isApiFail } from '../../shared/api/ApiProtocol';
import type { IApiClient } from '../../shared/api/IApiClient';
import type { MarketPriceBand } from '../../shared/economy/MarketPriceFluctuation';
import { DEFAULT_CONTAINER_ID, HOUSEHOLD_HOLDER } from '../../shared/item/ItemConfig';

export interface MarketSellRow {
    itemId: string;
    /** 物品顯示名的 i18n key（與雜貨鋪小玩法獎勵共用同一組名字） */
    nameKey: string;
    qty: number;
    unitSilver: number;
    /** 全部賣掉可得的銀兩 */
    totalSilver: number;
    /** 今日行情分級（權威端算） */
    band: MarketPriceBand;
}

export type MarketSellOutcome =
    | { ok: true; sold: number; silver: number; balance: number; left: number }
    | { ok: false; messageKey: string };

export function marketItemNameKey(itemId: string): string {
    return `life.shop_game.item.${itemId}`;
}

/** 讀收購單價與行情，再讀庫房，列出收購表內且持有 > 0 的物品（順序依 item.list，即 itemId 排序）。 */
export async function loadMarketSellRows(api: Pick<IApiClient, 'cmd'>): Promise<MarketSellRow[]> {
    const priceRes = await api.cmd<ShopSellPricesResult>('shop.sell.prices', {});
    if (isApiFail(priceRes)) return [];
    const itemRes = await api.cmd<ItemListResult>('item.list', { holder: HOUSEHOLD_HOLDER, container: DEFAULT_CONTAINER_ID });
    if (isApiFail(itemRes)) return [];
    const priceOf = new Map(priceRes.result.prices.map((p) => [p.itemId, p] as const));
    const rows: MarketSellRow[] = [];
    for (const row of itemRes.result.rows) {
        const price = priceOf.get(row.itemId);
        if (!price || row.quantity <= 0) continue;
        rows.push({
            itemId: row.itemId,
            nameKey: marketItemNameKey(row.itemId),
            qty: row.quantity,
            unitSilver: price.unitSilver,
            totalSilver: price.unitSilver * row.quantity,
            band: price.band,
        });
    }
    return rows;
}

/** 出售 qty 個（畫面送數量；單價與餘額由權威端算）。失敗時回傳 i18n key，不丟例外。 */
export async function sellMarketItem(
    api: Pick<IApiClient, 'cmd'>, itemId: string, qty: number,
): Promise<MarketSellOutcome> {
    try {
        const res = await api.cmd<ShopSellResult>('shop.sell', { itemId, qty });
        if (isApiFail(res)) return { ok: false, messageKey: failMessageKey(res.reason) };
        return {
            ok: true,
            sold: res.result.sold,
            silver: res.result.silver,
            balance: res.result.balance,
            left: res.result.count,
        };
    } catch {
        return { ok: false, messageKey: 'life.market_sell.fail.generic' };
    }
}

function failMessageKey(reason: string): string {
    switch (reason) {
        case 'ITEM_NOT_ACCEPTED':
        case 'NOT_ACCEPTED': return 'life.market_sell.fail.not_accepted';
        case 'ITEM_INSUFFICIENT':
        case 'INSUFFICIENT': return 'life.market_sell.fail.insufficient';
        case 'WALLET_UNAVAILABLE': return 'life.market_sell.fail.wallet';
        case 'INVALID_SCHEMA': return 'life.market_sell.fail.invalid_qty';
        default: return 'life.market_sell.fail.generic';
    }
}
