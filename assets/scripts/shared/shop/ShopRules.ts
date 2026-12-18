// @spec-source → 買賣商店系統 Base 框架規格書 (doc_spec_1183) §3.2、§4、§11；PROG-2-11228
/**
 * ShopRules — 買賣商店的純規則（不 import cc）：報價、限購、庫存、可見性判定。
 *
 * 本機最小版：每個商品只給一個 item 型商品（ref.kind = item）；價格可為固定價或階梯價（依已購次數）；
 * 限購只支援終身上限；庫存 null＝不限。輪替、折扣、賣出留給後續卡。
 * 商店自己不存道具數量：成交時由 shop.buy 交給物品庫存 item.grant。
 */

export interface ShopListingDef {
    listingId: string;
    /** 交付的物品 id（ref.kind = item） */
    itemId: string;
    /** 每買一單位交付幾個 */
    unitQty: number;
    price: { currency: string; base?: number; ladder?: number[] };
    /** 限購：終身上限；null＝不限 */
    limitMax: number | null;
    /** 初始庫存；null＝不限 */
    stock: number | null;
    /** 是否上架（false＝下架，對玩家不可見） */
    listed: boolean;
}

export interface ShopDef {
    shopId: string;
    nameKey: string;
    listings: ShopListingDef[];
}

export interface ShopConfigV1 {
    schema: 'shop-config.v1';
    shops: ShopDef[];
}

/** 權威狀態：限購計數與剩餘庫存，key 為 `${shopId}/${listingId}` */
export interface ShopStateV1 {
    bought: Record<string, number>;
    stock: Record<string, number>;
}

export const EMPTY_SHOP_STATE: ShopStateV1 = Object.freeze({ bought: {}, stock: {} }) as ShopStateV1;

export type ShopRuleFailure = 'SHOP_CLOSED' | 'LISTING_NOT_VISIBLE' | 'SOLD_OUT' | 'LIMIT_REACHED';

export interface ShopPrice {
    currency: string;
    amount: number;
}

export function listingKey(shopId: string, listingId: string): string {
    return `${shopId}/${listingId}`;
}

export function findShop(config: ShopConfigV1, shopId: string): ShopDef | null {
    return config.shops.find((s) => s.shopId === shopId) ?? null;
}

export function findListing(config: ShopConfigV1, shopId: string, listingId: string): { shop: ShopDef; listing: ShopListingDef } | null {
    const shop = findShop(config, shopId);
    if (!shop) return null;
    const listing = shop.listings.find((l) => l.listingId === listingId);
    return listing ? { shop, listing } : null;
}

/** 目前剩餘庫存：狀態沒記錄就用初始庫存；null＝不限 */
export function remainingStock(state: ShopStateV1, shopId: string, listing: ShopListingDef): number | null {
    if (listing.stock === null) return null;
    const key = listingKey(shopId, listing.listingId);
    return state.stock[key] ?? listing.stock;
}

export function boughtCount(state: ShopStateV1, shopId: string, listingId: string): number {
    return state.bought[listingKey(shopId, listingId)] ?? 0;
}

/** 限購剩餘；null＝不限 */
export function limitLeft(state: ShopStateV1, shopId: string, listing: ShopListingDef): number | null {
    if (listing.limitMax === null) return null;
    return Math.max(0, listing.limitMax - boughtCount(state, shopId, listing.listingId));
}

/**
 * 買 qty 單位的總價：固定價＝base×qty；階梯價＝依「已購次數」逐單位取值，超過階梯長度的以最後一階計。
 */
export function totalPrice(listing: ShopListingDef, boughtBefore: number, qty: number): ShopPrice {
    const { currency, base, ladder } = listing.price;
    let amount = 0;
    for (let i = 0; i < qty; i++) {
        if (ladder && ladder.length > 0) {
            amount += ladder[Math.min(boughtBefore + i, ladder.length - 1)];
        } else {
            amount += base ?? 0;
        }
    }
    return { currency, amount };
}

export type BuyPlan =
    | { ok: true; shop: ShopDef; listing: ShopListingDef; price: ShopPrice; boughtBefore: number }
    | { ok: false; reason: ShopRuleFailure };

/** 純判定：商店與商品是否存在、上架、庫存與限購是否足夠；不改狀態 */
export function planBuy(config: ShopConfigV1, state: ShopStateV1, shopId: string, listingId: string, qty: number): BuyPlan {
    const found = findListing(config, shopId, listingId);
    if (!found) return findShop(config, shopId) ? { ok: false, reason: 'LISTING_NOT_VISIBLE' } : { ok: false, reason: 'SHOP_CLOSED' };
    const { shop, listing } = found;
    if (!listing.listed) return { ok: false, reason: 'LISTING_NOT_VISIBLE' };
    const stock = remainingStock(state, shopId, listing);
    if (stock !== null && stock < qty) return { ok: false, reason: 'SOLD_OUT' };
    const left = limitLeft(state, shopId, listing);
    if (left !== null && left < qty) return { ok: false, reason: 'LIMIT_REACHED' };
    const boughtBefore = boughtCount(state, shopId, listing.listingId);
    return { ok: true, shop, listing, price: totalPrice(listing, boughtBefore, qty), boughtBefore };
}

/** 成交後的新狀態（不修改傳入的物件） */
export function applyBuy(state: ShopStateV1, shopId: string, listing: ShopListingDef, qty: number): ShopStateV1 {
    const key = listingKey(shopId, listing.listingId);
    const nextStock = listing.stock === null ? state.stock : { ...state.stock, [key]: (remainingStock(state, shopId, listing) ?? 0) - qty };
    return {
        bought: { ...state.bought, [key]: boughtCount(state, shopId, listing.listingId) + qty },
        stock: nextStock,
    };
}

/** 商城新畫面（shop-choose 直屏）旗標：關閉時不進入新程式碼，行為與舊商城相同（PROG-2-12464） */
export const SHOP_PORTRAIT_ON = false;

/** 存檔讀回：缺值或格式錯誤回空狀態；只保留非負數的計數 */
export function normalizeShopState(raw: unknown): ShopStateV1 {
    const pick = (v: unknown): Record<string, number> => {
        const out: Record<string, number> = {};
        if (v && typeof v === 'object') {
            for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
                if (typeof n === 'number' && Number.isFinite(n) && n >= 0) out[k] = Math.floor(n);
            }
        }
        return out;
    };
    const o = raw && typeof raw === 'object' ? (raw as Partial<ShopStateV1>) : {};
    return { bought: pick(o.bought), stock: pick(o.stock) };
}
