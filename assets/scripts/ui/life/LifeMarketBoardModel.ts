// @spec-source → 生活經濟循環（使用者 12/03 口述）：市集行情面板的列資料與文字（純邏輯，不依賴 cc）；行情來源 seasonal-price-drift 與 MarketPriceFluctuation
/**
 * LifeMarketBoardModel — 「市集行情」面板的列資料（純函式，tests 直接跑）。
 *
 * 三個來源各管一件事，這裡只負責拼成列：
 *  - 買價與漲跌箭頭：GroceryShopController.buyRows()（季價 seasonal-price-drift 算出的今日價；箭頭相對上一季）；
 *  - 收購價與行情分級：shop.sell.prices（權威端用 MarketPriceFluctuation 算；沒在收購表的品項不顯示行情）；
 *  - 持有量：item.list（庫房數量，只決定賣鍵能不能按）。
 * 不在這裡算錢；買賣結果一律以權威端／控制器回傳為準。文字全走 i18n key（t 由外部注入）。
 */
import type { ItemListResult, ShopSellPricesResult } from '../../shared/api/ApiCommands';
import { isApiFail } from '../../shared/api/ApiProtocol';
import type { IApiClient } from '../../shared/api/IApiClient';
import type { MarketPriceBand } from '../../shared/economy/MarketPriceFluctuation';
import { DEFAULT_CONTAINER_ID, HOUSEHOLD_HOLDER } from '../../shared/item/ItemConfig';
import type { GroceryBuyRow } from '../../core/economy/GroceryShopController';

export type MarketTrend = 'up' | 'down' | 'flat';
export type MarketTranslate = (key: string, ...args: string[]) => string;

/** 行情面板最多畫幾列（超過的列不畫，避免爆版） */
export const MARKET_BOARD_MAX_ROWS = 6;

export interface MarketBoardRow {
    readonly itemId: string;
    readonly nameKey: string;
    /** 今日買價（季價，銀兩） */
    readonly buyPrice: number;
    readonly trend: MarketTrend;
    /** 漲跌箭頭原字（▲ ▼ –），與 seasonal-price-drift 一致 */
    readonly arrow: string;
    /** 收購價（銀兩）；不在收購表為 null */
    readonly sellPrice: number | null;
    /** 收購行情分級；不在收購表為 null */
    readonly band: MarketPriceBand | null;
    /** 庫房持有量 */
    readonly hold: number;
    readonly special: boolean;
    readonly canBuy: boolean;
    /** 有收購價且持有 > 0 才能賣 */
    readonly canSell: boolean;
}

export interface MarketBoardLineView {
    readonly itemId: string;
    readonly nameKey: string;
    readonly buyText: string;
    readonly trendText: string;
    readonly sellText: string;
    readonly holdText: string;
    readonly bandText: string;
    readonly arrow: string;
    readonly trend: MarketTrend;
    readonly canBuy: boolean;
    readonly canSell: boolean;
}

/** 箭頭字 → 漲跌方向（未知字元視為持平） */
export function trendOfArrow(arrow: string): MarketTrend {
    if (arrow === '▲') return 'up';
    if (arrow === '▼') return 'down';
    return 'flat';
}

/**
 * 組出行情列：以買價清單（今日上架）為主，逐項補上收購價、行情與持有量。
 * sellPrices 沒有的品項 sellPrice／band 為 null；holdings 沒有的品項持有 0。
 */
export function buildMarketBoardRows(
    buyRows: readonly GroceryBuyRow[],
    sellPrices: readonly ShopSellPricesResult['prices'][number][],
    holdings: ReadonlyMap<string, number>,
): MarketBoardRow[] {
    const sellOf = new Map(sellPrices.map((p) => [p.itemId, p] as const));
    return buyRows.map((b) => {
        const sell = sellOf.get(b.itemId);
        const hold = Math.max(0, holdings.get(b.itemId) ?? 0);
        const sellPrice = sell ? sell.unitSilver : null;
        return {
            itemId: b.itemId,
            nameKey: b.nameKey,
            buyPrice: b.price,
            trend: trendOfArrow(b.arrow),
            arrow: b.arrow,
            sellPrice,
            band: sell ? sell.band : null,
            hold,
            special: b.special,
            canBuy: b.price > 0,
            canSell: sellPrice !== null && hold > 0,
        };
    });
}

/**
 * 從權威端讀收購行情與庫房持有量，再合併成列。
 * 收購表讀失敗時不擋整個面板（收購價與行情留空，仍可買）；庫房讀失敗時持有量當 0。
 */
export async function loadMarketBoardRows(
    api: Pick<IApiClient, 'cmd'>, buyRows: readonly GroceryBuyRow[],
): Promise<MarketBoardRow[]> {
    const priceRes = await api.cmd<ShopSellPricesResult>('shop.sell.prices', {});
    const sellPrices = isApiFail(priceRes) ? [] : priceRes.result.prices;
    const itemRes = await api.cmd<ItemListResult>('item.list', { holder: HOUSEHOLD_HOLDER, container: DEFAULT_CONTAINER_ID });
    const holdings = new Map<string, number>();
    if (!isApiFail(itemRes)) for (const row of itemRes.result.rows) holdings.set(row.itemId, row.quantity);
    return buildMarketBoardRows(buyRows, sellPrices, holdings);
}

export function marketBoardTrendKey(trend: MarketTrend): string {
    return `life.market_board.trend.${trend}`;
}

export function marketBoardBandKey(band: MarketPriceBand): string {
    return `life.market_sell.band.${band}`;
}

/** 列轉畫面文字；行情或收購價缺席時該欄為空字串（不顯示假數字）。 */
export function buildMarketBoardLines(rows: readonly MarketBoardRow[], t: MarketTranslate): MarketBoardLineView[] {
    return rows.slice(0, MARKET_BOARD_MAX_ROWS).map((row) => ({
        itemId: row.itemId,
        nameKey: row.nameKey,
        buyText: t('life.market_board.buy_price', String(row.buyPrice)),
        trendText: t(marketBoardTrendKey(row.trend)),
        sellText: row.sellPrice === null ? '' : t('life.market_board.sell_price', String(row.sellPrice)),
        holdText: t('life.market_board.hold', String(row.hold)),
        bandText: row.band === null ? '' : t(marketBoardBandKey(row.band)),
        arrow: row.arrow,
        trend: row.trend,
        canBuy: row.canBuy,
        canSell: row.canSell,
    }));
}

/** 買入失敗原因（GroceryShopController 的 reason）→ i18n key */
export function marketBoardBuyFailKey(reason: string): string {
    switch (reason) {
        case 'insufficient': return 'life.market_board.fail.insufficient';
        case 'out-of-stock': return 'life.market_board.fail.out_of_stock';
        case 'grant-failed': return 'life.market_board.fail.no_room';
        case 'unknown-item': return 'life.market_board.fail.out_of_stock';
        default: return 'life.market_board.fail.generic';
    }
}

/** 買入成功的一句話（買了幾個、花了多少）。 */
export function marketBoardBoughtText(count: number, amount: number, t: MarketTranslate): string {
    return t('life.market_board.bought', String(count), String(amount));
}

/** 面板空狀態：今日沒有上架品項。 */
export function marketBoardEmptyText(rows: readonly MarketBoardRow[], t: MarketTranslate): string {
    return rows.length === 0 ? t('life.market_board.empty') : '';
}

