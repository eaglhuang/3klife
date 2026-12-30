/**
 * SeedBatchClient — 向伺服器領種子批次（PROG-2-12480，SRV-06 第 5.4 節 `POST /api/v1/rng/seeds`）
 * 領到的批次交給 SeedPool；同用途還有沒用完的批次時伺服器回同一批，SeedPool 會合併進度。
 */
import { API_PROTOCOL_VERSION } from '../../../shared/api/ApiProtocol';
import type { SeedBatchRequest, SeedBatchResponse } from '../../../shared/api/ServerProtocol';
import type { HttpTransport } from './HttpTransport';
import { isSeedBatchResponse, type SeedPool } from '../seed/SeedPool';

export const SEED_BATCH_ROUTE = '/api/v1/rng/seeds';

export type SeedBatchResult =
    | { ok: true; batch: SeedBatchResponse }
    | { ok: false; reason: 'network' | 'rejected' | 'invalid'; errorCode?: string };

let reqCounter = 0;

export async function requestSeedBatch(transport: HttpTransport, accessToken: string, purpose: string, count?: number): Promise<SeedBatchResult> {
    reqCounter += 1;
    const body: SeedBatchRequest = { v: API_PROTOCOL_VERSION, reqId: `seed_${purpose}_${reqCounter}`, purpose, ...(count !== undefined ? { count } : {}) };
    const res = await transport.post(SEED_BATCH_ROUTE, body, accessToken);
    if (res.kind === 'network') return { ok: false, reason: 'network' };
    const parsed = res.body as { ok?: unknown; errorCode?: unknown; result?: unknown } | null;
    if (res.status !== 200 || !parsed || parsed.ok !== true) {
        return { ok: false, reason: 'rejected', ...(typeof parsed?.errorCode === 'string' ? { errorCode: parsed.errorCode } : {}) };
    }
    if (!isSeedBatchResponse(parsed.result) || parsed.result.purpose !== purpose) return { ok: false, reason: 'invalid' };
    return { ok: true, batch: parsed.result };
}

/** 種子不夠才領；領到並收下回 true。沒權杖、連不上、被拒都回 false（呼叫端照常用本機推導或等連線） */
export async function refillSeedPool(
    pool: SeedPool,
    transport: HttpTransport,
    auth: { accessToken(): Promise<string | null> },
    purpose: string,
    opts: { count?: number; threshold?: number } = {},
): Promise<boolean> {
    if (!pool.needsRefill(purpose, opts.threshold)) return false;
    const token = await auth.accessToken();
    if (!token) return false;
    const out = await requestSeedBatch(transport, token, purpose, opts.count);
    return out.ok ? pool.accept(out.batch) : false;
}
