/**
 * GroceryShopModel — 雜貨鋪買賣純模型（買雜貨／食材、賣生活作品）
 *
 * 範圍：報價、買入扣銀兩、賣作品入銀兩、市場紀錄（供 countRecentSales 算供需）、錢包列表。
 * 不做：UI、存檔寫入（由呼叫端存 GroceryMarketSave）、物品入庫（呼叫端走 item.grant）、
 *       作品從帳本移除（呼叫端處理）。不依賴 cc，不讀檔。
 *
 * 價格：一律經 SeasonalPriceDrift.computeSeasonalPrice（季節＋近期成交數＋小波動），
 *       prevPrice 存在 GroceryMarketSave，供單季漲跌上限；recentSold 由 countRecentSales 從紀錄算。
 * 幣別（provisional）：買賣皆以銀兩結算；SeasonalPriceDrift 輸出的整數價在此當作銀兩，
 *       金（國家府庫）是否也要分帳，待確認。
 * 係數全部來自資料檔：grocery-shop.json（品項、作品基準價）與 seasonal-price-drift.provisional.json。
 */
import type { MarketListing } from '../shared-base/SharedBaseTypes';
import { computeSeasonalPrice, countRecentSales, type SeasonalPriceConfig } from './SeasonalPriceDrift';

export const GROCERY_CITY_ID = 'mkt_grocery';
export const GROCERY_CURRENCY = 'silver';
export const GROCERY_SHOP_SOURCE = 'shop';
export const GROCERY_PLAYER_ID = 'player';
export const GROCERY_MARKET_ID = 'market';

export interface GroceryItemDef {
    readonly itemId: string;
    readonly nameKey: string;
    readonly kind: 'grocery' | 'ingredient';
    readonly basePrice: number;
    /** 季節限定：0 春、1 夏、2 秋、3 冬；未填表示進入常備輪替池 */
    readonly seasons?: readonly number[];
    /** 所屬店舖（預設 mkt_grocery）；分店可用標籤篩選，不必改程式 */
    readonly shopId?: string;
    /** 標籤（例如 tea）：買賣面板可依標籤只顯示某類品項 */
    readonly tags?: readonly string[];
    /** 常備：每季都上架，不參與輪替（例如茶類，逛街買東西必有得買） */
    readonly always?: boolean;
}

/** 買賣面板的品項篩選：未給的欄位不篩 */
export interface GroceryBuyFilter {
    readonly shopId?: string;
    readonly tag?: string;
}

/** 品項是否符合篩選（純函式，供面板與測試共用） */
export function matchesBuyFilter(item: GroceryItemDef, filter?: GroceryBuyFilter): boolean {
    if (!filter) return true;
    if (filter.shopId !== undefined && (item.shopId ?? 'mkt_grocery') !== filter.shopId) return false;
    if (filter.tag !== undefined && !(item.tags ?? []).includes(filter.tag)) return false;
    return true;
}

export interface GroceryShopConfig {
    readonly schema: 'grocery-shop.v1';
    /** 近期成交視窗（季數）；未填則用 seasonal-price-drift 的 demand.window */
    readonly window?: number;
    readonly items: readonly GroceryItemDef[];
    /** 作品賣價基準（依品質） */
    readonly workBasePrice: Readonly<Record<string, number>>;
    /** 每季進貨：輪替池每季隨機上架 min～max 樣；未填則全部品項常駐（舊行為） */
    readonly rotation?: { readonly min: number; readonly max: number };
    /** 節慶特價：節慶當天從當季貨中抽 min～max 樣，價格乘 rate */
    readonly festivalSale?: { readonly rate: number; readonly min: number; readonly max: number };
}

/** 存檔欄位：上一季價格與市場紀錄（成交即一筆，settledAt＝季序）。 */
export interface GroceryMarketSave {
    readonly prevPrice: Readonly<Record<string, number>>;
    readonly log: readonly MarketListing[];
    readonly nextSeq: number;
}

export interface GroceryWalletPort {
    balance(currency: string): number;
    spend(currency: string, amount: number): boolean;
    credit(currency: string, amount: number): void;
}

export type GroceryRefuseReason = 'bad-count' | 'unknown-item' | 'insufficient' | 'heirloom' | 'bad-config' | 'unknown-quality' | 'out-of-stock';

export interface GroceryQuote {
    readonly price: number;
    readonly trend: 'up' | 'down' | 'flat';
    readonly arrow: string;
}

export interface GroceryTradeResult {
    readonly ok: true;
    readonly save: GroceryMarketSave;
    readonly amount: number;
    /** 買入時的品項；賣出時為 undefined */
    readonly itemId?: string;
    readonly count?: number;
    /** 賣出時的作品 uid；買入時為 undefined */
    readonly workUid?: string;
}

export type GroceryTradeFailure = { readonly ok: false; readonly reason: GroceryRefuseReason };

export const EMPTY_GROCERY_MARKET: GroceryMarketSave = { prevPrice: {}, log: [], nextSeq: 1 };

/** 讀檔正規化：缺欄位／舊檔（undefined）一律回空市場；價格只收有限數字，紀錄只收物件陣列。 */
export function normalizeGroceryMarket(raw: unknown): GroceryMarketSave {
    if (!raw || typeof raw !== 'object') return { prevPrice: {}, log: [], nextSeq: 1 };
    const r = raw as { prevPrice?: unknown; log?: unknown; nextSeq?: unknown };
    const prevPrice: Record<string, number> = {};
    if (r.prevPrice && typeof r.prevPrice === 'object') {
        for (const [k, v] of Object.entries(r.prevPrice as Record<string, unknown>)) {
            if (typeof v === 'number' && Number.isFinite(v)) prevPrice[k] = v;
        }
    }
    const log = Array.isArray(r.log) ? (r.log.filter((e) => e && typeof e === 'object') as MarketListing[]) : [];
    const nextSeq = typeof r.nextSeq === 'number' && Number.isInteger(r.nextSeq) && r.nextSeq >= 1 ? r.nextSeq : 1;
    return { prevPrice, log, nextSeq };
}

function bad(reason: GroceryRefuseReason): GroceryTradeFailure { return { ok: false, reason }; }

/** 驗證資料檔（缺欄位直接丟錯，不靜默補值）。 */
export function parseGroceryShopConfig(raw: unknown): GroceryShopConfig {
    const r = raw as Record<string, any> | null;
    if (!r || r.schema !== 'grocery-shop.v1' || !Array.isArray(r.items)) throw new Error('grocery-shop: schema 或 items 不符');
    const ids = new Set<string>();
    for (const it of r.items) {
        if (typeof it.itemId !== 'string' || !it.itemId || ids.has(it.itemId)) throw new Error('grocery-shop: itemId 缺漏或重複');
        if (!Number.isInteger(it.basePrice) || it.basePrice <= 0) throw new Error(`grocery-shop: ${it.itemId} basePrice 需為正整數`);
        if (it.kind !== 'grocery' && it.kind !== 'ingredient') throw new Error(`grocery-shop: ${it.itemId} kind 不合法`);
        if (it.shopId !== undefined && typeof it.shopId !== 'string') throw new Error(`grocery-shop: ${it.itemId} shopId 需為字串`);
        if (it.tags !== undefined && (!Array.isArray(it.tags) || it.tags.some((x: unknown) => typeof x !== 'string'))) {
            throw new Error(`grocery-shop: ${it.itemId} tags 需為字串陣列`);
        }
        if (it.always !== undefined && typeof it.always !== 'boolean') throw new Error(`grocery-shop: ${it.itemId} always 需為布林`);
        if (it.seasons !== undefined && (!Array.isArray(it.seasons) || it.seasons.some((x: unknown) => !Number.isInteger(x) || (x as number) < 0 || (x as number) > 3))) {
            throw new Error(`grocery-shop: ${it.itemId} seasons 需為 0～3 的整數陣列`);
        }
        ids.add(it.itemId);
    }
    let rotation: GroceryShopConfig['rotation'];
    if (r.rotation !== undefined) {
        const { min, max } = r.rotation ?? {};
        if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min) throw new Error('grocery-shop: rotation 需 1 ≤ min ≤ max');
        rotation = { min, max };
    }
    let festivalSale: GroceryShopConfig['festivalSale'];
    if (r.festivalSale !== undefined) {
        const { rate, min, max } = r.festivalSale ?? {};
        if (typeof rate !== 'number' || !(rate > 0 && rate <= 1)) throw new Error('grocery-shop: festivalSale.rate 需在 (0,1]');
        if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min) throw new Error('grocery-shop: festivalSale 需 1 ≤ min ≤ max');
        festivalSale = { rate, min, max };
    }
    const wp = r.workBasePrice ?? {};
    for (const q of ['rough', 'good', 'fine', 'heirloom']) {
        if (!Number.isInteger(wp[q]) || wp[q] <= 0) throw new Error(`grocery-shop: workBasePrice.${q} 需為正整數`);
    }
    return { schema: 'grocery-shop.v1', window: r.window, items: r.items, workBasePrice: wp, rotation, festivalSale };
}

export function findGroceryItem(cfg: GroceryShopConfig, itemId: string): GroceryItemDef | undefined {
    return cfg.items.find((i) => i.itemId === itemId);
}

/** 季價報價：goodKey 為 itemId（買）或 "work:<recipeId>"（賣作品）。 */
export function quoteSeasonal(
    goodKey: string, basePrice: number, season: number, save: GroceryMarketSave,
    seasonCfg: SeasonalPriceConfig, cfg: GroceryShopConfig,
): GroceryQuote {
    const window = cfg.window ?? seasonCfg.demand.window;
    const recentSold = countRecentSales(save.log as MarketListing[], goodKey, season, window);
    const prev = save.prevPrice[goodKey];
    const q = computeSeasonalPrice({
        goodId: goodKey, cityId: GROCERY_CITY_ID, basePrice, season, recentSold, prevPrice: prev ?? null,
    }, seasonCfg);
    return { price: q.price, trend: q.trend, arrow: q.arrow };
}

function appendLog(save: GroceryMarketSave, entry: Omit<MarketListing, 'id'>): { log: MarketListing[]; nextSeq: number } {
    const id = `G-${save.nextSeq}`;
    return { log: [...save.log, { ...entry, id }], nextSeq: save.nextSeq + 1 };
}

/** 買雜貨／食材：依季價計價，銀兩不足整筆不成交（錢包不變、紀錄不變）。 */
export function buyGrocery(input: {
    cfg: GroceryShopConfig; seasonCfg: SeasonalPriceConfig; wallet: GroceryWalletPort;
    save: GroceryMarketSave; itemId: string; count: number; season: number;
    /** 當季上架品項；未傳表示不檢查上架（舊行為） */
    inStock?: readonly string[];
    /** 節慶特價品項與折扣率（rate 1＝不打折） */
    specialItemIds?: readonly string[];
    specialRate?: number;
}): GroceryTradeResult | GroceryTradeFailure {
    if (!Number.isInteger(input.count) || input.count <= 0) return bad('bad-count');
    const item = findGroceryItem(input.cfg, input.itemId);
    if (!item) return bad('unknown-item');
    if (input.inStock && !input.inStock.includes(item.itemId)) return bad('out-of-stock');
    const quote = quoteSeasonal(item.itemId, item.basePrice, input.season, input.save, input.seasonCfg, input.cfg);
    const onSale = !!input.specialItemIds?.includes(item.itemId) && (input.specialRate ?? 1) < 1;
    const unit = onSale ? Math.max(1, Math.round(quote.price * (input.specialRate as number))) : quote.price;
    const amount = unit * input.count;
    if (input.wallet.balance(GROCERY_CURRENCY) < amount) return bad('insufficient');
    if (!input.wallet.spend(GROCERY_CURRENCY, amount)) return bad('insufficient');
    const appended = appendLog(input.save, {
        sellerId: GROCERY_SHOP_SOURCE, buyerId: GROCERY_PLAYER_ID, itemId: item.itemId, count: input.count,
        unitPriceGold: unit, createdSeason: input.season, settledAt: input.season,
    });
    const save: GroceryMarketSave = { prevPrice: { ...input.save.prevPrice, [item.itemId]: quote.price }, ...appended };
    return { ok: true, save, amount, itemId: item.itemId, count: input.count };
}

/** 賣作品：依品質基準價＋季價計價，入帳銀兩；傳家寶不可賣。 */
export function sellWork(input: {
    cfg: GroceryShopConfig; seasonCfg: SeasonalPriceConfig; wallet: GroceryWalletPort;
    save: GroceryMarketSave; work: { uid: string; recipeId: string; quality: string; heirloom: boolean }; season: number;
}): GroceryTradeResult | GroceryTradeFailure {
    const { work } = input;
    if (work.heirloom) return bad('heirloom');
    const base = input.cfg.workBasePrice[work.quality];
    if (!Number.isInteger(base) || base <= 0) return bad('unknown-quality');
    const key = `work:${work.recipeId}`;
    const quote = quoteSeasonal(key, base, input.season, input.save, input.seasonCfg, input.cfg);
    input.wallet.credit(GROCERY_CURRENCY, quote.price);
    const appended = appendLog(input.save, {
        sellerId: GROCERY_PLAYER_ID, buyerId: GROCERY_MARKET_ID, itemId: key, count: 1,
        unitPriceGold: quote.price, createdSeason: input.season, settledAt: input.season,
    });
    const save: GroceryMarketSave = { prevPrice: { ...input.save.prevPrice, [key]: quote.price }, ...appended };
    return { ok: true, save, amount: quote.price, workUid: work.uid };
}

/** 錢包顯示列：銀兩必列；黃金只有大於 0 才列。 */
export function walletLines(wallet: GroceryWalletPort): { currency: 'silver' | 'gold'; amount: number }[] {
    const lines: { currency: 'silver' | 'gold'; amount: number }[] = [{ currency: 'silver', amount: wallet.balance('silver') }];
    const gold = wallet.balance('gold');
    if (gold > 0) lines.push({ currency: 'gold', amount: gold });
    return lines;
}
