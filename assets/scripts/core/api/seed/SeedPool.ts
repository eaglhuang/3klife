/**
 * SeedPool — 客戶端種子池（PROG-2-12480，SRV-01 doc_spec_1609 第 6.1 節第 1、2、4、5 條）
 *
 * 伺服器預發的 B 級種子依用途分批放在這裡，命令依序取用：
 * - 依序消耗：先 peek（不前進），命令真的產生命令紀錄才 consume，命令失敗不跳號（伺服器會記 E710）。
 * - 批次綁用途：每個用途只放一批；舊批沒用完前不接受同用途的新批。
 * - 用完改本機推導：deriveLocalSeed(該批最後一個種子, seq)，seedRef 帶推導用的批號，伺服器可重算。
 * - 高價值擲骰（requiresIssued）在預發種子用完時回「需要連線」，不用本機種子。
 * 好比 Unity 裡預先產生一串 Random 種子存在 ScriptableObject，用一個拿一個，用完再照公式往下算。
 * 純邏輯，不 import cc。
 */
import { deriveLocalSeed } from '../../../shared/api/LocalSeed';
import type { SeedBatchResponse, SeedRef } from '../../../shared/api/ServerProtocol';

/** 剩下幾個以下就該補（批次預設 50，Q-SRV-12） */
export const SEED_REFILL_THRESHOLD = 10;

export const SEED_POOL_VERSION = 1;

interface PoolBatch {
    batchId: string;
    seeds: number[];
    /** 下一個要用的 index */
    cursor: number;
    issuedAt: number;
}

export interface SeedPoolSnapshot {
    v: number;
    batches: Record<string, PoolBatch>;
}

export type SeedPeek =
    | { ok: true; seed: number; ref: SeedRef }
    | { ok: false; reason: 'needs_online' };

export interface SeedDrawOptions {
    /** 配表標 requiresIssuedSeed 的擲骰（第 5 條） */
    requiresIssued?: boolean;
}

const isUint32 = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 0xffffffff;

export function isSeedBatchResponse(x: unknown): x is SeedBatchResponse {
    const b = x as Partial<SeedBatchResponse> | null;
    return !!b && typeof b.batchId === 'string' && b.batchId.length > 0 && typeof b.purpose === 'string' && b.purpose.length > 0
        && Array.isArray(b.seeds) && b.seeds.length > 0 && b.seeds.every(isUint32)
        && typeof b.usedUpto === 'number' && Number.isInteger(b.usedUpto) && b.usedUpto >= -1
        && typeof b.issuedAt === 'number';
}

export class SeedPool {
    private readonly _batches = new Map<string, PoolBatch>();

    public constructor(snapshot?: SeedPoolSnapshot) {
        if (!snapshot || snapshot.v !== SEED_POOL_VERSION || !snapshot.batches || typeof snapshot.batches !== 'object') return;
        for (const [purpose, b] of Object.entries(snapshot.batches)) {
            if (!b || typeof b.batchId !== 'string' || !Array.isArray(b.seeds) || b.seeds.length === 0 || !b.seeds.every(isUint32)) continue;
            const cursor = Number.isInteger(b.cursor) ? Math.min(Math.max(0, b.cursor), b.seeds.length) : 0;
            this._batches.set(purpose, { batchId: b.batchId, seeds: [...b.seeds], cursor, issuedAt: Number(b.issuedAt) || 0 });
        }
    }

    /**
     * 收下伺服器發的批次。同一批：進度取兩邊較大者（伺服器的 usedUpto 是已確認用到的）；
     * 不同批：舊批用完才換。回是否收下。
     */
    public accept(batch: SeedBatchResponse): boolean {
        if (!isSeedBatchResponse(batch)) return false;
        const current = this._batches.get(batch.purpose);
        const serverCursor = Math.min(batch.usedUpto + 1, batch.seeds.length);
        if (current && current.batchId === batch.batchId) {
            current.cursor = Math.max(current.cursor, serverCursor);
            return true;
        }
        if (current && current.cursor < current.seeds.length) return false;
        this._batches.set(batch.purpose, { batchId: batch.batchId, seeds: [...batch.seeds], cursor: serverCursor, issuedAt: batch.issuedAt });
        return true;
    }

    /** 看這個用途、這個命令序號會拿到的種子；不前進 */
    public peek(purpose: string, seq: number, opts: SeedDrawOptions = {}): SeedPeek {
        const b = this._batches.get(purpose);
        if (!b) return { ok: false, reason: 'needs_online' };
        if (b.cursor < b.seeds.length) {
            return { ok: true, seed: b.seeds[b.cursor], ref: { kind: 'issued', batchId: b.batchId, index: b.cursor } };
        }
        if (opts.requiresIssued) return { ok: false, reason: 'needs_online' };
        const seed = deriveLocalSeed(b.seeds[b.seeds.length - 1], seq);
        return { ok: true, seed, ref: { kind: 'local', seed, batchId: b.batchId } };
    }

    /** 命令紀錄產生後呼叫：預發種子前進一格；本機種子不用前進。不是目前這一個就丟錯 */
    public consume(purpose: string, ref: SeedRef): void {
        if (ref.kind === 'local') return;
        const b = this._batches.get(purpose);
        if (!b || b.batchId !== ref.batchId || ref.index !== b.cursor || b.cursor >= b.seeds.length) {
            throw new Error(`SeedPool.consume: ${purpose} 目前不是 ${ref.batchId}#${ref.index}`);
        }
        b.cursor += 1;
    }

    /** 這個用途還剩幾個預發種子 */
    public remaining(purpose: string): number {
        const b = this._batches.get(purpose);
        return b ? b.seeds.length - b.cursor : 0;
    }

    public needsRefill(purpose: string, threshold = SEED_REFILL_THRESHOLD): boolean {
        return this.remaining(purpose) < threshold;
    }

    public snapshot(): SeedPoolSnapshot {
        const batches: Record<string, PoolBatch> = {};
        for (const [purpose, b] of this._batches) batches[purpose] = { batchId: b.batchId, seeds: [...b.seeds], cursor: b.cursor, issuedAt: b.issuedAt };
        return { v: SEED_POOL_VERSION, batches };
    }
}
