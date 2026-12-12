/**
 * GeneralProductStock — 武將成品庫存（季末自動掛單的庫存來源，PROG-2-10901，純邏輯）
 *
 * 資料結構沿用 LifeProductStock：每位武將一張表，鍵為成品 itemId（productItemIdOf），值為正整數數量。
 *   stock[generalId][itemId] = count
 *
 * 職責：
 *   - normalizeGeneralProductStock：讀存檔時只保留正整數數量，壞值整筆丟棄（不補值）。
 *   - buildTradeGeneralsFromStock：把庫存轉成 GeneralTradeDecision 的 TradeGeneral（products 的 count 即庫存）。
 *   - commitListingsWithStock：掛單成立條件＝同 id 未存在 且 扣貨成功；扣貨由呼叫端注入（services().api.cmd('item.consume')）。
 *
 * 約束：不依賴 cc、不寫存檔、不直接改庫存；扣貨與寫入由 GameSession 經共用 API 處理。
 * 數值與門檻沿用 GeneralAutoListing（provisional）。
 */
import type { GeneralPersonalityType } from '../models/GeneralUnit';
import type { MarketListing } from '../shared-base/SharedBaseTypes';
import type { TradeGeneral, TradeProduct } from './GeneralTradeDecision';
import { productItemIdOf, type LifeGood, type ProductStockConfig } from './LifeProductStock';

/** generalId → (itemId → 數量)。 */
export type GeneralProductStock = Record<string, Record<string, number>>;

export function normalizeGeneralProductStock(raw: unknown): GeneralProductStock {
    const out: GeneralProductStock = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [generalId, table] of Object.entries(raw as Record<string, unknown>)) {
        if (!generalId || !table || typeof table !== 'object' || Array.isArray(table)) continue;
        const clean: Record<string, number> = {};
        for (const [itemId, count] of Object.entries(table as Record<string, unknown>)) {
            if (typeof count === 'number' && Number.isInteger(count) && count > 0) clean[itemId] = count;
        }
        if (Object.keys(clean).length > 0) out[generalId] = clean;
    }
    return out;
}

export interface StockGeneralLookup {
    /** 武將性格；查無或未設定回 null（該武將本季不自動掛單）。 */
    personalityOf(generalId: string): GeneralPersonalityType | null;
    /** 武將個人錢包金額。 */
    personalGoldOf(generalId: string): number;
}

/**
 * 依庫存組出規劃用的武將清單。只含有成品庫存且查得到性格的武將；
 * products 每種成品一筆，count 為該武將現有數量（扣貨上限）。
 */
export function buildTradeGeneralsFromStock(
    stock: GeneralProductStock,
    goods: ReadonlyMap<string, LifeGood>,
    cfg: ProductStockConfig,
    lookup: StockGeneralLookup,
): TradeGeneral[] {
    const generals: TradeGeneral[] = [];
    for (const [generalId, table] of Object.entries(stock)) {
        const personality = lookup.personalityOf(generalId);
        if (!personality) continue;
        const products: TradeProduct[] = [];
        for (const good of goods.values()) {
            const itemId = productItemIdOf(good.id, cfg);
            const count = table[itemId] ?? 0;
            if (count <= 0) continue;
            products.push({
                productId: good.id,
                itemId,
                kind: good.defaultFoodMode ? 'food' : 'other',
                category: good.category,
                count,
                unitPriceGold: good.basePrice,
            });
        }
        if (products.length === 0) continue;
        generals.push({ generalId, personality, personalGold: Math.max(0, Math.trunc(lookup.personalGoldOf(generalId))), products });
    }
    return generals;
}

export interface ListingCommitResult {
    /** 扣貨成功且寫入通過的掛單。 */
    accepted: MarketListing[];
    /** 未掛單的原因：同 id 已存在、或扣貨失敗（庫存不足等）。 */
    skipped: Array<{ listingId: string; reason: 'duplicate-id' | 'no-stock' | 'deduct-error' }>;
}

/**
 * 逐筆掛單：同 id 已在掛單表者略過；其餘先經 deduct 扣該武將庫存，扣貨成功才算掛單成立。
 * deduct 回 false（例如庫存不足）時該筆不掛、不影響其他筆。
 */
export async function commitListingsWithStock(
    listings: readonly MarketListing[],
    existingIds: ReadonlySet<string>,
    deduct: (listing: MarketListing) => Promise<boolean>,
): Promise<ListingCommitResult> {
    const seen = new Set(existingIds);
    const accepted: MarketListing[] = [];
    const skipped: ListingCommitResult['skipped'] = [];
    for (const listing of listings) {
        if (seen.has(listing.id)) {
            skipped.push({ listingId: listing.id, reason: 'duplicate-id' });
            continue;
        }
        // 扣貨拋例外視同扣貨失敗：已成立的前幾筆仍會回傳給呼叫端寫入掛單表，不因單筆例外整批遺失（PROG-2-10949）
        let ok = false;
        try {
            ok = await deduct(listing);
        } catch (err) {
            console.warn(`[GeneralProductStock] 扣貨拋例外，本筆不掛：${listing.id}`, err);
            skipped.push({ listingId: listing.id, reason: 'deduct-error' });
            continue;
        }
        if (!ok) {
            skipped.push({ listingId: listing.id, reason: 'no-stock' });
            continue;
        }
        seen.add(listing.id);
        accepted.push(listing);
    }
    return { accepted, skipped };
}
