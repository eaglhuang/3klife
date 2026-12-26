/**
 * LedgerVerifyClient — 同步時把待入帳的兩層領取紀錄送去伺服器核對（PROG-2-12706，離線防弊規格書第 16 章）。
 * 只送有待入帳的紀錄；同樣內容同一個批次編號（伺服器重送回同樣結果）。
 * 沒權杖、連不上、被拒、格式不對都回 false，紀錄不動，下次同步再送。玩家已拿到的券不受影響。
 */
import { API_PROTOCOL_VERSION } from '../../../shared/api/ApiProtocol';
import { sha256Hex } from '../../../shared/battle/BattleInputLog';
import { LEDGER_VERIFY_MAX_ENTRIES, LEDGER_VERIFY_ROUTE } from '../../../shared/reward/LedgerVerify';
import { ledgerKey, pendingCount, type RewardLedger, type RewardLedgerEntry } from '../../../shared/reward/RewardLedger';
import type { HttpTransport } from './HttpTransport';

export interface LedgerVerifyHook {
    ledger(): RewardLedger;
    applied(verified: Record<string, number>, serverNowMs: number): void;
}

let reqCounter = 0;

/** 這次要送的批次；沒有待入帳回 null */
export function ledgerBatchOf(l: Readonly<RewardLedger>): { batchId: string; entries: RewardLedgerEntry[] } | null {
    const entries = Object.keys(l.entries).sort().map((k) => l.entries[k]).filter((e) => pendingCount(e) > 0).slice(0, LEDGER_VERIFY_MAX_ENTRIES);
    if (entries.length === 0) return null;
    const text = entries.map((e) => `${ledgerKey(e)}=${e.count}/${e.syncedCount}`).join('\n');
    return { batchId: `lv-${sha256Hex(text).slice(0, 32)}`, entries };
}

export async function syncRewardLedger(hook: LedgerVerifyHook, transport: Pick<HttpTransport, 'post'>, auth: { accessToken(): Promise<string | null> }): Promise<boolean> {
    const batch = ledgerBatchOf(hook.ledger());
    if (!batch) return false;
    const token = await auth.accessToken();
    if (!token) return false;
    reqCounter += 1;
    const res = await transport.post(LEDGER_VERIFY_ROUTE, { v: API_PROTOCOL_VERSION, reqId: `ledger_${reqCounter}`, ...batch }, token);
    if (res.kind === 'network') return false;
    const body = res.body as { ok?: unknown; result?: { verified?: unknown; serverNow?: unknown } } | null;
    if (res.status !== 200 || !body || body.ok !== true || !body.result) return false;
    const { verified, serverNow } = body.result;
    if (!verified || typeof verified !== 'object' || typeof serverNow !== 'number' || !Number.isFinite(serverNow)) return false;
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(verified as Record<string, unknown>)) if (typeof v === 'number' && Number.isFinite(v) && v >= 0) clean[k] = Math.floor(v);
    hook.applied(clean, serverNow);
    return true;
}
