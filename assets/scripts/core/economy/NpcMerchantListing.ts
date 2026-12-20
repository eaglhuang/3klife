/**
 * NpcMerchantListing — NPC 商人每季自動上架（PROG-2-12534）
 *
 * 純函式：每間有商人的店，每季把掛單補到 minItems～maxItems 件本店產品（無限貨源，不扣任何庫存），
 * 賣家 id 為 `npc:<venueId>`。同店未成交的 NPC 掛單算入，補到目標數即止，不無限堆積。
 * 不寫存檔；呼叫端用 appendListingsUnique 寫入。
 */
import type { MarketListing } from '../shared-base/SharedBaseTypes';
import { createListing } from './MarketListingModel';

export interface NpcMerchantConfig {
    minItems: number;
    maxItems: number;
    countPerListing: number;
    /** venueId → 該店產品 goodId 表 */
    shops: Record<string, readonly string[]>;
}

export interface NpcMerchantGood { goodId: string; itemId: string; basePrice: number }

export interface NpcMerchantInput {
    season: number;
    config: NpcMerchantConfig;
    /** goodId → 道具 id 與基準價（查無的產品略過） */
    goods: ReadonlyMap<string, NpcMerchantGood>;
    /** 現有掛單表（用來算同店未成交數） */
    existing: readonly MarketListing[];
    /** 回傳 [0,1) 的亂數（呼叫端以季數為種子） */
    rng: () => number;
}

export function npcSellerIdOf(venueId: string): string {
    return `npc:${venueId}`;
}

export function planMerchantListings(input: NpcMerchantInput): MarketListing[] {
    const { config, season } = input;
    const lo = Math.max(1, Math.floor(config.minItems));
    const hi = Math.max(lo, Math.floor(config.maxItems));
    const out: MarketListing[] = [];
    for (const venueId of Object.keys(config.shops).sort()) {
        const sellerId = npcSellerIdOf(venueId);
        const pool = config.shops[venueId].map((g) => input.goods.get(g)).filter((g): g is NpcMerchantGood => !!g);
        if (pool.length === 0) continue;
        const open = input.existing.filter((l) => l.sellerId === sellerId && l.settledAt === null);
        const target = lo + Math.floor(input.rng() * (hi - lo + 1));
        const need = target - open.length;
        if (need <= 0) continue;
        // 優先補本店目前沒有掛的產品，輪流不重複；產品不夠才重複
        const have = new Set(open.map((l) => l.itemId));
        const order = [...pool].sort((a, b) => Number(have.has(a.itemId)) - Number(have.has(b.itemId)));
        for (let i = 0; i < need; i++) {
            const good = order[i % order.length];
            const r = createListing({
                id: `${sellerId}:${season}:${i}`,
                sellerId,
                itemId: good.itemId,
                count: config.countPerListing,
                unitPriceGold: Math.max(1, Math.round(good.basePrice)),
                createdSeason: season,
            });
            if (r.ok) out.push(r.listing);
        }
    }
    return out;
}
