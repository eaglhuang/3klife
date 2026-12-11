// @spec-source → 生活經濟循環第一刀（12/06）：雜貨鋪收購庫房成品換銀兩；物品庫存 base（doc_spec_1184 §4 唯一寫入口）與共用框架總綱（doc_spec_1182 §5.5）；PROG-2-10823
/**
 * ShopSellCommands — 雜貨鋪收購命令（shop.sell）在本機 adapter 的處理器。
 *
 * 單價只在權威端查收購表（LifeMarketSellRules），客戶端只送物品與數量。
 * 扣庫存與入帳走既有的物品庫存 port（ItemAuthority）與錢包 port（WalletAuthority.credit），
 * 帳本寫進物品帳本（reason=SHOP_SELL）。先預檢、再入帳、再寫庫存，失敗整筆不生效。
 * 純邏輯，不 import cc。
 */
import type { ShopSellPricesResult, ShopSellResult } from '../../../shared/api/ApiCommands';
import { ApiError, type ApiErrorKey } from '../../../shared/api/ApiErrors';
import { DEFAULT_CONTAINER_ID, HOUSEHOLD_HOLDER, type ItemConfigV1 } from '../../../shared/item/ItemConfig';
import { appendLedger, withoutInstance } from '../../../shared/item/ItemRules';
import {
    sellPriceBand, sellQuote, sellUnitSilver, type LifeMarketSellConfigV1, type MarketSellContext, type SellRejectReason,
} from '../../../shared/item/LifeMarketSellRules';
import type { MarketPriceConfig } from '../../../shared/economy/MarketPriceFluctuation';
import type { LocalApiAdapter } from './LocalApiAdapter';
import type { ItemAuthority } from './ItemCommands';
import type { WalletAuthority } from './WalletCommands';

export interface ShopSellPorts {
    authority: ItemAuthority | null;
    wallet: WalletAuthority | null;
    config: ItemConfigV1;
    sell: LifeMarketSellConfigV1;
    /** 行情上下文（季節＋種子）與行情設定；售價走 quote（PROG-2-10834） */
    marketCtx: MarketSellContext;
    market: MarketPriceConfig;
    /** 出售成功後通知宿主（主公小事的買賣計數；可省略） */
    onSold?: () => void;
}

const REJECT_MESSAGE: Record<SellRejectReason, [ApiErrorKey, string]> = {
    INVALID_QTY: ['INVALID_SCHEMA', 'qty 必須是正整數'],
    NOT_SELLABLE: ['ITEM_NOT_ACCEPTED', '雜貨鋪不收這個東西'],
    INSUFFICIENT: ['ITEM_INSUFFICIENT', '數量不夠'],
};

export function registerShopSellCommands(adapter: LocalApiAdapter, getPorts: () => ShopSellPorts): void {
    adapter.register('shop.sell', (args) => {
        const itemId = args.itemId;
        if (typeof itemId !== 'string' || itemId.length === 0) throw new ApiError('INVALID_SCHEMA', 'itemId 不可為空');
        const { authority, wallet, sell, marketCtx, market, onSold } = getPorts();
        if (!authority) throw new ApiError('ITEM_HOLDER_UNKNOWN', '物品庫存尚未就緒');
        if (!wallet || !wallet.credit) throw new ApiError('WALLET_UNAVAILABLE', '錢包尚未就緒，無法收銀兩');

        const holder = HOUSEHOLD_HOLDER;
        const container = DEFAULT_CONTAINER_ID;
        const stock = authority.read(holder, container);
        if (!stock) throw new ApiError('ITEM_HOLDER_UNKNOWN', '找不到家庭倉庫');

        const quote = sellQuote(sell, itemId, args.qty as number, stock[itemId] ?? 0, marketCtx, market);
        if (!quote.ok) {
            const [key, msg] = REJECT_MESSAGE[quote.reason];
            throw new ApiError(key, `${itemId}：${msg}`);
        }

        // 先入帳：入帳失敗整筆不寫庫存
        try {
            wallet.credit(sell.currency, quote.total);
        } catch {
            throw new ApiError('WALLET_UNAVAILABLE', '錢包無法入帳，這次沒有賣出');
        }
        const next: Record<string, number> = { ...stock };
        if (quote.left > 0) next[itemId] = quote.left;
        else delete next[itemId];
        authority.write(holder, container, next, { itemId, delta: -(args.qty as number), reason: 'SHOP_SELL' });
        const ledgered = appendLedger(authority.meta(), { itemId, holder, delta: -(args.qty as number), reason: 'SHOP_SELL', overflowAmount: 0 });
        authority.setMeta(quote.left > 0 ? ledgered : withoutInstance(ledgered, itemId));
        onSold?.();

        const balance = wallet.balance(sell.currency);
        const result: ShopSellResult = { itemId, sold: args.qty as number, count: quote.left, silver: quote.total, balance };
        return {
            result,
            delta: [
                { path: `/inventory/${itemId}`, op: 'replace', value: quote.left },
                { path: '/family/silver', op: 'replace', value: balance },
            ],
            events: [
                { evt: 'inventory.changed', data: { holder, container, itemId, count: quote.left, reason: 'SHOP_SELL' } },
            ],
        };
    });

    adapter.register('shop.sell.prices', () => {
        const { sell, marketCtx, market } = getPorts();
        const result: ShopSellPricesResult = {
            currency: sell.currency,
            prices: sell.prices.map((row) => ({
                itemId: row.itemId,
                unitSilver: sellUnitSilver(sell, row.itemId, marketCtx, market) ?? row.silver,
                band: sellPriceBand(row.itemId, marketCtx, market),
            })),
        };
        return { result };
    });
}
