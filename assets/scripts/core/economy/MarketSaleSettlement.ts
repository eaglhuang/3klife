/**
 * 市場成交分帳入府庫（生活經濟落差表第 6 項，PROG-2-10849）
 *
 * 純函式：成交價依 EconomyWalletParams.saleTreasuryShare（預設 0.8）分帳，
 * 府庫入帳八成、賣家武將個人錢包兩成；買方扣款。全部經 applyWalletDeltas 原子套用，
 * 守恆與餘額檢查由該函式保證，任一步失敗則狀態不變。
 *
 * 不做：成交事件觸發、掛單撮合（MarketListingModel）、畫面、GameSession 寫入。
 * 呼叫端負責提供成交資料並持久化回傳的 state。
 */
import { applyWalletDeltas, buildSaleDeltas } from './EconomyWalletModel';
import type { EconomyWalletParams, WalletDelta, WalletRefuseReason } from './EconomyWalletModel';
import type { EconomySaveSlice } from '../shared-base/SharedBaseTypes';

export interface MarketSaleInput {
    eventId: string;
    buyerId: string;
    sellerId: string;
    /** 成交價（金，正整數）。 */
    price: number;
    timestamp: number;
    itemLabel: string;
}

export type MarketSaleResult =
    | {
        ok: true;
        state: EconomySaveSlice;
        ledger: WalletDelta[];
        /** 入府庫的金額。 */
        treasuryPart: number;
        /** 入賣家個人錢包的金額。 */
        sellerPart: number;
        /** 市場交易稅（回收，不入任何帳戶）。 */
        taxPart: number;
    }
    | { ok: false; reason: WalletRefuseReason };

/** 成交分帳並原子寫入；買賣同人、分成比例不合法、買方餘額不足皆拒絕且狀態不變。 */
export function settleMarketSale(
    state: EconomySaveSlice,
    params: EconomyWalletParams,
    sale: MarketSaleInput,
): MarketSaleResult {
    if (sale.buyerId === sale.sellerId) return { ok: false, reason: 'bad-params' };
    const built = buildSaleDeltas({ ...sale, treasuryShare: params.saleTreasuryShare, taxRate: params.marketTaxRate });
    if (!built.ok) return { ok: false, reason: built.reason };
    const applied = applyWalletDeltas(state, built.batch);
    if (!applied.ok) return { ok: false, reason: applied.reason };
    return {
        ok: true,
        state: applied.state,
        ledger: applied.ledger,
        treasuryPart: built.treasuryPart,
        sellerPart: built.sellerPart,
        taxPart: built.taxPart,
    };
}
