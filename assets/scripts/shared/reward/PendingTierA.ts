/**
 * PendingTierA — 甲級待入帳（PROG-2-12707，離線防弊規格書第 7、12 章）。
 *
 * 離線領到的甲級獎勵（第一輪只有教官券）要等伺服器核對過才算數；沒核對的張數先扣留，不能花。
 * 開關預設關（總PM 12/23 15:30 同意）：關著時待入帳一律 0，試玩版與現在的行為完全不變。
 * 從沒同步過（還沒首次連線）也一律 0，不讓新玩家卡住。
 */
import type { FixedRewardRow } from './ClaimVerify';
import { pendingCount, type RewardLedger } from './RewardLedger';

/** 甲級待入帳開關；要開由使用者決定 */
export const PENDING_TIER_A_ENABLED = false;

/** 某個物品（例 'currency:mentorTickets'）還沒核對過的張數 */
export function pendingTierAAmount(l: Readonly<RewardLedger>, itemId: string, rows: readonly FixedRewardRow[], enabled: boolean = PENDING_TIER_A_ENABLED): number {
    if (!enabled || l.lastSyncAt === undefined) return 0;
    let total = 0;
    for (const e of Object.values(l.entries)) {
        if (e.kind !== 'fixed') continue;
        const n = pendingCount(e);
        if (n <= 0) continue;
        for (const r of rows) if (r.rewardId === e.rewardRef && r.itemId === itemId) total += n * r.count;
    }
    return total;
}

export interface TicketHold {
    balance: number;
    pending: number;
    /** 現在能花的張數 */
    available: number;
}

export function ticketHold(balance: number, pending: number): TicketHold {
    const b = Math.max(0, Math.floor(balance));
    const p = Math.max(0, Math.floor(pending));
    return { balance: b, pending: p, available: Math.max(0, b - p) };
}
