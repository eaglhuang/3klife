// @spec-source → 生活經濟循環第一刀（12/06）：雜貨鋪出售清單與出售面板的邏輯；PROG-2-10823
/**
 * LifeMarketSellController — 雜貨鋪「出售」清單與出售動作（純邏輯，不依賴 cc，可直接在 tests 跑）。
 *
 * 清單只列庫房裡「收購表有收」且數量大於 0 的成品；數量與物品從 item.list 讀，
 * 出售一律走 shop.sell，單價與入帳都由權威端決定。畫面（Cocos 面板）只接這裡的 rows 與 outcome，
 * 不自己算錢。
 */
import type { ItemListResult, ShopSellResult } from '../../shared/api/ApiCommands';
import { isApiFail } from '../../shared/api/ApiProtocol';
import type { IApiClient } from '../../shared/api/IApiClient';
import { DEFAULT_CONTAINER_ID, HOUSEHOLD_HOLDER } from '../../shared/item/ItemConfig';
import { findSellPrice, type LifeMarketSellConfigV1 } from '../../shared/item/LifeMarketSellRules';

export interface MarketSellRow {
    itemId: string;
    /** 物品顯示名的 i18n key（與雜貨鋪小玩法獎勵共用同一組名字） */
    nameKey: string;
    qty: number;
    unitSilver: number;
    /** 全部賣掉可得的銀兩 */
    totalSilver: number;
}

export type MarketSellOutcome =
    | { ok: true; sold: number; silver: number; balance: number; left: number }
    | { ok: false; message: string };

export function marketItemNameKey(itemId: string): string {
    return `life.shop_game.item.${itemId}`;
}

/** 讀庫房，列出收購表內且持有 > 0 的物品（順序依 item.list，即 itemId 排序）。 */
export async function loadMarketSellRows(
    api: Pick<IApiClient, 'cmd'>, sell: LifeMarketSellConfigV1,
): Promise<MarketSellRow[]> {
    const res = await api.cmd<ItemListResult>('item.list', { holder: HOUSEHOLD_HOLDER, container: DEFAULT_CONTAINER_ID });
    if (isApiFail(res)) return [];
    const rows: MarketSellRow[] = [];
    for (const row of res.result.rows) {
        const unit = findSellPrice(sell, row.itemId);
        if (unit === null || row.quantity <= 0) continue;
        rows.push({
            itemId: row.itemId,
            nameKey: marketItemNameKey(row.itemId),
            qty: row.quantity,
            unitSilver: unit,
            totalSilver: unit * row.quantity,
        });
    }
    return rows;
}

/** 出售 qty 個（畫面送數量；單價與餘額由權威端算）。失敗時回傳白話訊息，不丟例外。 */
export async function sellMarketItem(
    api: Pick<IApiClient, 'cmd'>, itemId: string, qty: number,
): Promise<MarketSellOutcome> {
    try {
        const res = await api.cmd<ShopSellResult>('shop.sell', { itemId, qty });
        if (isApiFail(res)) return { ok: false, message: failMessage(res.reason) };
        return {
            ok: true,
            sold: res.result.sold,
            silver: res.result.silver,
            balance: res.result.balance,
            left: res.result.count,
        };
    } catch {
        return { ok: false, message: '這次賣不成，請再試一次' };
    }
}

function failMessage(reason: string): string {
    switch (reason) {
        case 'NOT_ACCEPTED': return '雜貨鋪不收這個東西';
        case 'INSUFFICIENT': return '庫房裡的數量不夠';
        case 'WALLET_UNAVAILABLE': return '銀兩還沒準備好，稍後再試';
        case 'INVALID_SCHEMA': return '數量不對，請重新選擇';
        default: return '這次賣不成，請再試一次';
    }
}
