/**
 * MarketListingBoard — 市場掛單清單只讀檢視模型（生活經濟落差表第 8 項，PROG-2-10854，純函式）
 *
 * 規則（provisional，文案與上限由 market-listing-board.provisional.json 注入）：
 *   - 只列未成交掛單（settledAt 為 null），依上架季數新到舊、id 排序。
 *   - 每列附白話氣泡文案，例如「某武將掛出 3 份成品，每份 20 金」。
 *   - 賣方為 npc: 前綴者顯示商人名稱；武將名稱查無時顯示通用稱呼，不露出內部 id。
 *   - 超過 maxRows 的掛單計入 hiddenCount，不丟棄資料。
 *
 * 約束：
 *   - 不修改輸入；不依賴 cc；不接畫面（UI 另卡）。
 *   - 玩家可見文字全部來自 JSON 模板與注入的名稱查詢，本模組不寫死字串。
 */
import type { MarketListing } from '../shared-base/SharedBaseTypes';

export interface MarketListingBoardParams {
    schema: 'market-listing-board.v1';
    provisional: boolean;
    /** 單列最多顯示筆數。 */
    maxRows: number;
    /** 氣泡文案模板，可用 {seller} {count} {item} {price}。 */
    bubbleTemplate: string;
    /** npc: 前綴賣方的顯示名稱。 */
    npcSellerLabel: string;
    /** 查無武將名稱時的通用稱呼。 */
    unknownGeneralLabel: string;
    /** 查無成品名稱時的通用稱呼。 */
    unknownItemLabel: string;
}

export interface ListingBoardLabels {
    /** 回傳武將顯示名稱；查無回傳 undefined。 */
    generalName(generalId: string): string | undefined;
    /** 回傳成品顯示名稱；查無回傳 undefined。 */
    itemName(itemId: string): string | undefined;
}

export interface ListingBoardRow {
    listingId: string;
    sellerLabel: string;
    itemLabel: string;
    count: number;
    unitPriceGold: number;
    totalGold: number;
    createdSeason: number;
    bubbleText: string;
}

export interface ListingBoardView {
    rows: ListingBoardRow[];
    /** 未成交掛單總數。 */
    openCount: number;
    /** 因 maxRows 未列出的筆數。 */
    hiddenCount: number;
}

const REQUIRED_STRINGS = ['bubbleTemplate', 'npcSellerLabel', 'unknownGeneralLabel', 'unknownItemLabel'] as const;

/** 解析並檢查參數；缺欄位或型別錯誤直接丟錯，不靜默補值。 */
export function parseMarketListingBoardParams(raw: unknown): MarketListingBoardParams {
    const r = raw as Record<string, any> | null;
    if (!r || typeof r !== 'object') throw new Error('market-listing-board: 設定必須為物件');
    if (r.schema !== 'market-listing-board.v1') throw new Error('market-listing-board: schema 不符');
    if (typeof r.maxRows !== 'number' || !Number.isInteger(r.maxRows) || r.maxRows < 1) {
        throw new Error('market-listing-board: maxRows 必須為 1 以上整數');
    }
    for (const key of REQUIRED_STRINGS) {
        if (typeof r[key] !== 'string' || r[key].length === 0) {
            throw new Error(`market-listing-board: ${key} 必須為非空字串`);
        }
    }
    const template = r.bubbleTemplate as string;
    for (const token of ['{seller}', '{count}', '{item}', '{price}']) {
        if (!template.includes(token)) throw new Error(`market-listing-board: bubbleTemplate 缺少 ${token}`);
    }
    return {
        schema: r.schema,
        provisional: r.provisional === true,
        maxRows: r.maxRows,
        bubbleTemplate: template,
        npcSellerLabel: r.npcSellerLabel,
        unknownGeneralLabel: r.unknownGeneralLabel,
        unknownItemLabel: r.unknownItemLabel,
    };
}

/** 組氣泡文案：逐一替換模板佔位符。 */
export function formatBubbleText(template: string, values: { seller: string; count: number; item: string; price: number }): string {
    return template
        .split('{seller}').join(values.seller)
        .split('{count}').join(String(values.count))
        .split('{item}').join(values.item)
        .split('{price}').join(String(values.price));
}

/** 建立只讀掛單檢視。不修改輸入掛單表。 */
export function buildMarketListingBoard(
    listings: readonly MarketListing[],
    labels: ListingBoardLabels,
    params: MarketListingBoardParams,
    /** 這個賣方的掛單排最前（讓玩家的掛單不會被擠出看板、下架不了）。 */
    pinnedSellerId?: string,
): ListingBoardView {
    const open = listings
        .filter((listing) => listing.settledAt === null)
        .slice()
        .sort((a, b) => {
            const pin = Number(b.sellerId === pinnedSellerId) - Number(a.sellerId === pinnedSellerId);
            if (pin !== 0) return pin;
            if (a.createdSeason !== b.createdSeason) return b.createdSeason - a.createdSeason;
            return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
        });

    const rows: ListingBoardRow[] = open.slice(0, params.maxRows).map((listing) => {
        const sellerLabel = resolveSellerLabel(listing.sellerId, labels, params);
        const itemLabel = labels.itemName(listing.itemId) ?? params.unknownItemLabel;
        return {
            listingId: listing.id,
            sellerLabel,
            itemLabel,
            count: listing.count,
            unitPriceGold: listing.unitPriceGold,
            totalGold: listing.count * listing.unitPriceGold,
            createdSeason: listing.createdSeason,
            bubbleText: formatBubbleText(params.bubbleTemplate, {
                seller: sellerLabel,
                count: listing.count,
                item: itemLabel,
                price: listing.unitPriceGold,
            }),
        };
    });

    return { rows, openCount: open.length, hiddenCount: Math.max(0, open.length - rows.length) };
}

function resolveSellerLabel(sellerId: string, labels: ListingBoardLabels, params: MarketListingBoardParams): string {
    if (sellerId.startsWith('npc:')) return params.npcSellerLabel;
    return labels.generalName(sellerId) ?? params.unknownGeneralLabel;
}
