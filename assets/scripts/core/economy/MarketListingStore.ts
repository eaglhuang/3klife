/**
 * MarketListingStore — 掛單表的寫入規則與成交入口（生活經濟落差表第 5／6 項，PROG-2-10883，純函式）
 *
 * 範圍：
 *   - appendListingsUnique：季末自動掛單寫入掛單表，同 id 已存在者略過（不覆蓋、不丟錯）。
 *   - sellMarketListing：成交入口。先以 matchListing 驗證（未成交、非自買、掛單存在），再以 settleMarketSale
 *     分帳（府庫八成、賣家兩成，比例取自 EconomyWalletParams.saleTreasuryShare）。兩步任一失敗都不改狀態。
 *   - createSnapshotInventoryPort：把背包數量快照包成同步的 IInventoryPort，供 settleFoodToGrain 使用；
 *     真正的扣貨由呼叫端在快照結算成功後，經 services().api.cmd('item.consume') 逐筆執行。
 *
 * 約束：
 *   - 不寫存檔、不扣錢包、不扣背包；寫入由 GameSession 與 market.* 命令處理器負責（API 唯一寫入口）。
 *   - 不依賴 cc，不接畫面。
 */
import type { MarketListing, EconomySaveSlice, SharedBaseResult } from '../shared-base/SharedBaseTypes';
import type { IInventoryPort } from '../shared-base/SharedBasePorts';
import { matchListing, type ListingRefuseReason } from './MarketListingModel';
import { settleMarketSale } from './MarketSaleSettlement';
import type { EconomyWalletParams, WalletDelta, WalletRefuseReason } from './EconomyWalletModel';

// ───────── 掛單表寫入 ─────────

export interface AppendListingsResult {
    listings: MarketListing[];
    /** 本次實際寫入的掛單。 */
    added: MarketListing[];
    /** 因 id 重複而略過的掛單 id。 */
    skippedIds: string[];
}

/** 把新掛單併入既有掛單表（不修改輸入）。同 id 已存在者略過，既有掛單保持原樣。 */
export function appendListingsUnique(
    existing: readonly MarketListing[],
    incoming: readonly MarketListing[],
): AppendListingsResult {
    const ids = new Set(existing.map((listing) => listing.id));
    const added: MarketListing[] = [];
    const skippedIds: string[] = [];
    for (const listing of incoming) {
        if (ids.has(listing.id)) {
            skippedIds.push(listing.id);
            continue;
        }
        ids.add(listing.id);
        added.push({ ...listing });
    }
    return { listings: [...existing.map((listing) => ({ ...listing })), ...added], added, skippedIds };
}

// ───────── 成交入口 ─────────

export type MarketSellRefuse = ListingRefuseReason | WalletRefuseReason;

export interface MarketSellInput {
    listings: readonly MarketListing[];
    economy: EconomySaveSlice;
    params: EconomyWalletParams;
    listingId: string;
    buyerId: string;
    /** 成交時的季序（寫入 settledAt）。 */
    settledSeason: number;
    eventId: string;
    timestamp: number;
}

export type MarketSellResult =
    | {
        ok: true;
        listings: MarketListing[];
        economy: EconomySaveSlice;
        price: number;
        /** 入府庫的金額（八成）。 */
        treasuryPart: number;
        /** 入賣家個人錢包的金額（兩成）。 */
        sellerPart: number;
        /** 市場交易稅（回收，不入任何帳戶）；NPC 掛單為 0。 */
        taxPart: number;
        ledger: WalletDelta[];
    }
    | { ok: false; reason: MarketSellRefuse };

/**
 * 成交一筆掛單：驗證 → 分帳 → 回傳更新後的掛單表與經濟狀態。失敗時回傳原因，呼叫端保留原狀態。
 */
export function sellMarketListing(input: MarketSellInput): MarketSellResult {
    const matched = matchListing({
        listings: input.listings,
        listingId: input.listingId,
        buyerId: input.buyerId,
        settledSeason: input.settledSeason,
        eventId: input.eventId,
        timestamp: input.timestamp,
        treasuryShare: input.params.saleTreasuryShare,
    });
    if (!matched.ok) return { ok: false, reason: matched.reason };

    // 交易稅只收玩家與武將之間的買賣：賣方或買方是 NPC（掛單 NPC、特產 NPC 採購）一律不收
    const npcInvolved = matched.matched.sellerId.startsWith('npc:') || input.buyerId.startsWith('npc:');
    const params = npcInvolved ? { ...input.params, marketTaxRate: 0 } : input.params;
    const settled = settleMarketSale(input.economy, params, {
        eventId: input.eventId,
        buyerId: input.buyerId,
        sellerId: matched.matched.sellerId,
        price: matched.price,
        timestamp: input.timestamp,
        itemLabel: `${matched.matched.itemId} × ${matched.matched.count}`,
    });
    if (!settled.ok) return { ok: false, reason: settled.reason };

    return {
        ok: true,
        listings: matched.listings,
        economy: settled.state,
        price: matched.price,
        treasuryPart: settled.treasuryPart,
        sellerPart: settled.sellerPart,
        taxPart: settled.taxPart,
        ledger: settled.ledger,
    };
}

// ───────── 背包快照（同步） ─────────

/**
 * 以數量快照包成 IInventoryPort：countOf 讀快照，consume 只扣快照並記錄，grant 一律拒絕（快照不寫入）。
 * 用於 settleFoodToGrain 這類需要同步判斷的結算；扣貨清單由 consumedLog 取出，再交給共用 API 逐筆執行。
 */
export function createSnapshotInventoryPort(counts: Readonly<Record<string, number>>): IInventoryPort & {
    consumedLog(): Array<{ itemId: string; count: number }>;
} {
    const remaining: Record<string, number> = { ...counts };
    const log: Array<{ itemId: string; count: number }> = [];
    const ok = (): SharedBaseResult => ({ code: 'ok' } as SharedBaseResult);
    return {
        countOf: (itemId: string) => remaining[itemId] ?? 0,
        consume: (itemId: string, count: number) => {
            const have = remaining[itemId] ?? 0;
            if (!Number.isInteger(count) || count <= 0) return { code: 'invalidInput', reason: 'bad-count' } as SharedBaseResult;
            if (have < count) return { code: 'refused', reason: 'insufficient' } as SharedBaseResult;
            remaining[itemId] = have - count;
            log.push({ itemId, count });
            return ok();
        },
        grant: () => ({ code: 'refused', reason: 'snapshot-readonly' } as SharedBaseResult),
        consumedLog: () => log.map((entry) => ({ ...entry })),
    };
}
