// @spec-source → 買賣商店系統 Base 框架規格書 (doc_spec_1183) §11；共用框架總綱 (doc_spec_1182) §5.5 權威原則；PROG-2-11228
/**
 * ShopCommands — 買賣商店命令（shop.list／shelf／quote 為查詢，shop.buy 為命令）在本機 adapter 的處理器。
 *
 * 分工：商店只判定能不能買、算價、記限購與庫存；
 *   - 扣款走錢包 port（wallet.spend 的權威實作）；
 *   - 入庫走 item.grant（來源 SHOP），商店不自己存道具數量。
 * 客戶端傳入的價格、交付內容一律拒絕（E103）；只接受 expectPrice 作為防改價比對。
 * 純規則在 shared/shop/ShopRules.ts，本檔只做參數驗證與權威狀態讀寫。
 */
import { ApiError, type ApiErrorKey } from '../../../shared/api/ApiErrors';
import {
    applyBuy, planBuy, findShop, remainingStock, limitLeft, totalPrice, findListing, boughtCount,
    type ShopConfigV1, type ShopRuleFailure, type ShopStateV1,
} from '../../../shared/shop/ShopRules';
import type { HandlerOutcome, LocalApiAdapter } from './LocalApiAdapter';
import type { WalletAuthority } from './WalletCommands';

/** 權威端的商店狀態存放 port：單機由 GameSession 實作；連線時由伺服器取代 */
export interface ShopAuthority {
    state(): ShopStateV1;
    setState(state: ShopStateV1): void;
}

export interface ShopPorts {
    authority: ShopAuthority | null;
    wallet: WalletAuthority | null;
    config: ShopConfigV1;
}

const FAILURE_KEY: Record<ShopRuleFailure, ApiErrorKey> = {
    SHOP_CLOSED: 'SHOP_CLOSED',
    LISTING_NOT_VISIBLE: 'SHOP_LISTING_NOT_VISIBLE',
    SOLD_OUT: 'SHOP_SOLD_OUT',
    LIMIT_REACHED: 'SHOP_LIMIT_REACHED',
};

const SHELF_ARGS = ['shopId'];
const QUOTE_ARGS = ['shopId', 'listingId', 'qty'];
const BUY_ARGS = ['shopId', 'listingId', 'qty', 'expectPrice'];

function requireText(value: unknown, field: string): string {
    if (typeof value !== 'string' || value.length === 0) throw new ApiError('INVALID_SCHEMA', `${field} 不可為空`);
    return value;
}

function requireQty(value: unknown): number {
    if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) throw new ApiError('INVALID_SCHEMA', 'qty 必須是正整數');
    return value;
}

/** 只收意圖欄位；多帶的價格或交付內容一律當作想夾帶權威欄位（E103） */
function rejectExtra(args: Record<string, unknown>, allowed: readonly string[]): void {
    const extra = Object.keys(args).find((k) => allowed.indexOf(k) < 0);
    if (extra) throw new ApiError('FORBIDDEN_FIELD', `命令不得帶欄位 ${extra}`);
}

function stateChangedDelta(shopId: string, listingId: string, bought: number, stock: number | null): unknown {
    return { shopId, listingId, bought, stock };
}

export function registerShopCommands(adapter: LocalApiAdapter, getPorts: () => ShopPorts): void {
    const authorityOf = (): ShopAuthority => {
        const authority = getPorts().authority;
        if (!authority) throw new ApiError('SHOP_CLOSED', '商店尚未就緒');
        return authority;
    };

    adapter.register('shop.list', () => {
        const { config } = getPorts();
        const result = { shops: config.shops.map((s) => ({ shopId: s.shopId, nameKey: s.nameKey })) };
        return { result };
    });

    adapter.register('shop.shelf', (args) => {
        rejectExtra(args, SHELF_ARGS);
        const shopId = requireText(args.shopId, 'shopId');
        const { config } = getPorts();
        const shop = findShop(config, shopId);
        if (!shop) throw new ApiError('SHOP_CLOSED', `商店 ${shopId} 不存在或未開放`);
        const state = authorityOf().state();
        const listings = shop.listings.filter((l) => l.listed).map((listing) => ({
            listingId: listing.listingId,
            itemId: listing.itemId,
            unitQty: listing.unitQty,
            unitPrice: totalPrice(listing, boughtCount(state, shopId, listing.listingId), 1),
            limitLeft: limitLeft(state, shopId, listing),
            stock: remainingStock(state, shopId, listing),
        }));
        return { result: { shopId, listings } };
    });

    adapter.register('shop.quote', (args) => {
        rejectExtra(args, QUOTE_ARGS);
        const shopId = requireText(args.shopId, 'shopId');
        const listingId = requireText(args.listingId, 'listingId');
        const qty = requireQty(args.qty);
        const { config } = getPorts();
        const plan = planBuy(config, authorityOf().state(), shopId, listingId, qty);
        if (!plan.ok) throw new ApiError(FAILURE_KEY[plan.reason], `${shopId}/${listingId} 無法購買：${plan.reason}`);
        return { result: { shopId, listingId, qty, price: plan.price, promoApplied: null } };
    });

    adapter.register('shop.buy', async (args) => {
        rejectExtra(args, BUY_ARGS);
        const shopId = requireText(args.shopId, 'shopId');
        const listingId = requireText(args.listingId, 'listingId');
        const qty = requireQty(args.qty);
        const ports = getPorts();
        const authority = authorityOf();
        const wallet = ports.wallet;
        if (!wallet) throw new ApiError('WALLET_UNAVAILABLE', '錢包尚未就緒，無法購買');

        const state = authority.state();
        const plan = planBuy(ports.config, state, shopId, listingId, qty);
        if (!plan.ok) throw new ApiError(FAILURE_KEY[plan.reason], `${shopId}/${listingId} 無法購買：${plan.reason}`);
        const { listing, price, boughtBefore } = plan;

        if (args.expectPrice !== undefined) {
            const expect = args.expectPrice as { currency?: unknown; amount?: unknown };
            if (expect.currency !== price.currency || expect.amount !== price.amount) {
                throw new ApiError('SHOP_PRICE_CHANGED', `報價已變，新價 ${price.amount} ${price.currency}`);
            }
        }
        // 先預檢餘額再交付：本 adapter 的命令序列化執行，預檢通過後的扣款必定成功
        if (wallet.balance(price.currency) < price.amount) throw new ApiError('SHOP_INSUFFICIENT', `${price.currency} 餘額不足`);

        const deliveredQty = listing.unitQty * qty;
        const granted: HandlerOutcome = await adapter.invoke('item.grant', { itemId: listing.itemId, qty: deliveredQty, source: 'SHOP' });
        if (!wallet.spend(price.currency, price.amount)) throw new ApiError('SHOP_INSUFFICIENT', `${price.currency} 餘額不足`);

        const next = applyBuy(state, shopId, listing, qty);
        authority.setState(next);
        const key = `${shopId}/${listingId}`;
        const bought = next.bought[key] ?? 0;
        const stock = next.stock[key] ?? null;
        const dealId = `d_${shopId}_${listingId}_${boughtBefore + qty}`;
        const delta = [
            ...(granted.delta ?? []),
            { path: `/shopState/bought/${key}`, op: 'replace' as const, value: bought },
            { path: `/shopState/stock/${key}`, op: 'replace' as const, value: stock },
            { path: `/gachaWallet/${price.currency}`, op: 'replace' as const, value: wallet.balance(price.currency) },
        ];
        const events = [
            ...(granted.events ?? []),
            { evt: 'shop.shelf.changed', data: stateChangedDelta(shopId, listingId, bought, stock) },
        ];
        const found = findListing(ports.config, shopId, listingId);
        const result = {
            dealId,
            paid: { currency: price.currency, amount: price.amount },
            delivered: [{ itemId: listing.itemId, qty: deliveredQty }],
            limitLeft: found ? limitLeft(next, shopId, listing) : null,
            promoApplied: null,
        };
        return { result, delta, events };
    });
}
