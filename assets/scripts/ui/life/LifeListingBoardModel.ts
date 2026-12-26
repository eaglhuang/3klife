/**
 * LifeListingBoardModel — 市集掛單看板的畫面文字組裝（純函式，不依賴 cc）
 *
 * 資料來源：market.list.query 回傳的 listings（未成交）、settled（已成交）、season（目前季序）。
 * 列的排序與上限由 core/economy/MarketListingBoard.ts 決定；這裡只負責組摘要與空狀態文字。
 *  - 文字全部經 t() 取 i18n 鍵，本檔不寫死玩家可見字串。
 *  - 不修改輸入。
 */
import { consignSilverOf } from '../../core/economy/PlayerMarketListing';
import { buildMarketListingBoard, type ListingBoardLabels, type ListingBoardView, type MarketListingBoardParams } from '../../core/economy/MarketListingBoard';
import type { MarketListing } from '../../core/shared-base/SharedBaseTypes';

export type ListingBoardTranslate = (key: string, ...args: string[]) => string;

export interface ListingBoardQueryResult {
    listings: MarketListing[];
    settled?: MarketListing[];
    season?: number;
}

export interface ListingBoardScreenView {
    /** 列資料（已依 maxRows 截斷）。 */
    view: ListingBoardView;
    /** 當季成交摘要一行。 */
    summaryText: string;
    /** 無掛單時的空狀態文案；有掛單為空字串。 */
    emptyText: string;
    /** 因上限未列出的筆數文案；無則空字串。 */
    moreText: string;
    /** 目前頁（0 起）與總頁數；未分頁時為 0／1。 */
    page: number;
    pageCount: number;
}

/** 分頁範圍：頁碼超出就夾回有效頁（下架後末頁變空時退回前一頁）。 */
export function pageRange(total: number, perPage: number, page: number): { page: number; pageCount: number; start: number; end: number } {
    const pageCount = Number.isFinite(perPage) ? Math.max(1, Math.ceil(total / perPage)) : 1;
    const current = Math.max(0, Math.min(Math.trunc(page), pageCount - 1));
    const start = current > 0 ? current * perPage : 0;
    return { page: current, pageCount, start, end: Math.min(total, start + perPage) };
}

/** 當季成交摘要：只計 settledAt 等於目前季序的成交。 */
export function buildSeasonSummaryText(
    settled: readonly MarketListing[],
    season: number,
    t: ListingBoardTranslate,
): string {
    const sold = settled.filter((listing) => listing.settledAt === season);
    if (sold.length === 0) return t('life.listing_board.summary_none');
    const units = sold.reduce((sum, listing) => sum + listing.count, 0);
    const gold = sold.reduce((sum, listing) => sum + listing.count * listing.unitPriceGold, 0);
    return t('life.listing_board.summary_silver', String(sold.length), String(units), String(consignSilverOf(gold)));
}

/**
 * 組看板畫面所需的全部文字與列資料。
 * visibleRows：畫面一次能放的列數；超過的列（含 params.maxRows 截掉的）都計入 moreText。
 */
export function buildListingBoardScreen(
    result: ListingBoardQueryResult,
    labels: ListingBoardLabels,
    params: MarketListingBoardParams,
    t: ListingBoardTranslate,
    visibleRows: number = Number.POSITIVE_INFINITY,
    pinnedSellerId?: string,
    /** 給了頁碼就分頁：全部未成交掛單都翻得到（不受 params.maxRows 限制），不再出「另有 N 筆」。 */
    page?: number,
): ListingBoardScreenView {
    const all = result.listings ?? [];
    const boardParams = page === undefined ? params : { ...params, maxRows: Math.max(1, all.length) };
    const full = buildMarketListingBoard(all, labels, boardParams, pinnedSellerId);
    const range = pageRange(full.openCount, visibleRows, page ?? 0);
    const rows = full.rows.slice(range.start, range.start + visibleRows);
    const view: ListingBoardView = { rows, openCount: full.openCount, hiddenCount: full.openCount - rows.length };
    const summaryText = buildSeasonSummaryText(result.settled ?? [], result.season ?? 0, t);
    const emptyText = view.openCount === 0 ? t('life.listing_board.empty') : '';
    const moreText = page === undefined && view.hiddenCount > 0 ? t('life.listing_board.more', String(view.hiddenCount)) : '';
    return { view, summaryText, emptyText, moreText, page: range.page, pageCount: range.pageCount };
}

/** 名冊條目（只取查名需要的欄位）。 */
export interface ListingBoardRosterEntry {
    id: string;
    name: string;
}

/**
 * 組看板的名稱查詢：武將名由名冊查（sellerId 即 generalId）；查無回 undefined，列文字改用通用稱呼。
 * 品名走既有成品 i18n 鍵 life.shop_game.item.<id>；譯文等於鍵本身代表查無，同樣回 undefined。
 */
export function buildListingBoardLabels(
    roster: readonly ListingBoardRosterEntry[],
    t: ListingBoardTranslate,
    /** i18n 查無時的退回品名（例如成品表內建的 zh-TW 名稱）；查無回 undefined */
    fallbackItemName?: (itemId: string) => string | undefined,
): ListingBoardLabels {
    const names = new Map<string, string>();
    for (const entry of roster) {
        if (entry.id && entry.name) names.set(entry.id, entry.name);
    }
    return {
        generalName: (generalId) => names.get(generalId),
        itemName: (itemId) => {
            const key = `life.shop_game.item.${itemId}`;
            const s = t(key);
            return s === key ? fallbackItemName?.(itemId) : s;
        },
    };
}

/** 一列的顯示文字：賣家、品名、數量、單價。 */
export function formatListingRowText(
    row: { sellerLabel: string; itemLabel: string; count: number; unitPriceGold: number },
    t: ListingBoardTranslate,
): string {
    return t('life.listing_board.row_silver', row.sellerLabel, row.itemLabel, String(row.count), String(consignSilverOf(row.unitPriceGold)));
}
