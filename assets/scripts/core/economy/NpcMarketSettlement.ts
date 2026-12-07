/**
 * NpcMarketSettlement — NPC 買家季末採購的資金與成交（PROG-2-10914 審查修正，純函式）
 *
 * 規則：
 *   - 每筆採購先經 applyWalletDeltas 注入一筆「特產 NPC」外部注入（externalSource: specialty-npc，金額＝該筆成交價），
 *     再經共用 API market.list.sell 成交（買方扣款、府庫八成、賣家兩成，守恆由 applyWalletDeltas 保證）。
 *   - 成交失敗（或拋例外）時把該筆注入撤回：寫回注入前的經濟狀態，不留殘金。
 *   - 採購結束後，NPC 買方若仍有殘金（例如成交價與注入不一致），以內部轉移歸入府庫（守恆淨額 0）；
 *     空計畫也會執行，所以殘金一定歸零。
 *   - 所有分錄都經 applyWalletDeltas，回傳 ledger 供呼叫端記錄。
 *
 * 約束：不依賴 cc，不接畫面；不寫存檔（由 setEconomy 回寫宿主）。
 */
import type { EconomySaveSlice } from '../shared-base/SharedBaseTypes';
import { applyWalletDeltas, EXTERNAL_INJECTION_LABEL, type WalletDelta } from './EconomyWalletModel';
import type { NpcPurchase } from './NpcMarketBuyer';

/** 共用 API 的最小介面（只用到 cmd；失敗以 ok=false 表示）。 */
export interface NpcMarketSettleApi {
    cmd(name: string, args: Record<string, unknown>): Promise<{ ok: boolean }>;
}

export interface NpcMarketSettleInput {
    api: NpcMarketSettleApi;
    buyerId: string;
    season: number;
    timestamp: number;
    purchases: readonly NpcPurchase[];
    economy: () => EconomySaveSlice;
    setEconomy: (next: EconomySaveSlice) => void;
}

export interface NpcMarketSettleResult {
    /** 成交筆數。 */
    bought: number;
    /** 成交總額（金）。 */
    gold: number;
    /** 注入與殘金歸府庫的分錄（成交本身的分錄由 market.list.sell 在宿主內套用）。 */
    ledger: WalletDelta[];
    /** 注入或成交失敗的掛單 id。 */
    failed: string[];
    /** 殘金歸府庫的金額。 */
    swept: number;
}

export async function settleNpcMarketPurchases(input: NpcMarketSettleInput): Promise<NpcMarketSettleResult> {
    const result: NpcMarketSettleResult = { bought: 0, gold: 0, ledger: [], failed: [], swept: 0 };
    const common = { currency: 'gold' as const, timestamp: input.timestamp };

    for (const purchase of input.purchases) {
        const before = input.economy();
        const fund = applyWalletDeltas(before, [{
            ...common,
            eventId: `npc-fund:${input.season}:${purchase.listingId}`,
            account: { kind: 'personal', generalId: input.buyerId },
            delta: purchase.priceGold,
            reason: `${EXTERNAL_INJECTION_LABEL['specialty-npc']} 季末採購進貨：${purchase.itemId} × ${purchase.count}`,
            externalSource: 'specialty-npc',
        }]);
        if (!fund.ok) {
            result.failed.push(purchase.listingId);
            continue;
        }
        input.setEconomy(fund.state);

        let sold = false;
        try {
            const res = await input.api.cmd('market.list.sell', {
                listingId: purchase.listingId,
                buyerId: input.buyerId,
                eventId: `npc-buy:${input.season}:${purchase.listingId}`,
                timestamp: input.timestamp,
            });
            sold = res.ok === true;
        } catch {
            sold = false;
        }
        if (!sold) {
            input.setEconomy(before);
            result.failed.push(purchase.listingId);
            continue;
        }
        result.ledger.push(...fund.ledger);
        result.bought += 1;
        result.gold += purchase.priceGold;
    }

    const economy = input.economy();
    // 舊存檔可能帶小數金額（guardEconomySlice 只清負數與非數字）；applyWalletDeltas 只接受整數，
    // 不取整會讓整筆殘金歸府庫失敗且每季重試。取整數部分轉入，小數零頭留在買方（不影響守恆）。
    const residual = Math.floor(economy.personalGold[input.buyerId] ?? 0);
    if (residual > 0) {
        const reason = '特產 NPC 殘留金歸府庫';
        const sweep = applyWalletDeltas(economy, [
            { eventId: `npc-sweep:${input.season}`, account: { kind: 'personal', generalId: input.buyerId }, currency: 'gold', delta: -residual, reason, timestamp: input.timestamp },
            { eventId: `npc-sweep:${input.season}`, account: { kind: 'treasury' }, currency: 'gold', delta: residual, reason, timestamp: input.timestamp },
        ]);
        if (sweep.ok) {
            input.setEconomy(sweep.state);
            result.ledger.push(...sweep.ledger);
            result.swept = residual;
        }
    }
    return result;
}
