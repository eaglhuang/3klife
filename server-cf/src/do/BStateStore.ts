/**
 * BStateStore — 伺服器持有的 B 級分片（SRV-14 第 4.1、5.1、5.3、5.6 節；PROG-2-12611）。
 *
 * - 搬家：第一次 save.full 把快照切成分片，照擁有權表標記，applied_seq＝ackSeq。
 * - 檢查點：ackSeq 落後 bstate_base_seq → 整份忽略（E715）；mirror 分片採用客戶端；
 *   owned 分片只比雜湊，不一致記 E712、伺服器不採用；超過上限的分片拒收（E714）。
 * - 組回：save.pull 時 owned 分片以伺服器內容蓋回快照。
 *
 * Unity 對照：像伺服器端的 PlayerPrefs 分檔——每個領域一個小檔、各自有雜湊，不必整份存取。
 */
import { bSliceOwnership, mergeBSave, splitBSave, type BSlice } from '../../../assets/scripts/shared/api/BSaveSlicer';
import type { SaveFullBStateResult } from '../../../assets/scripts/shared/api/ServerProtocol';

/** 單一分片大小上限 server.bSliceMaxBytes（初值 256 KB，Q-SRV-145 上線前以官方上限確認） */
export const B_SLICE_MAX_BYTES = 256 * 1024;

interface SqlLike {
    exec<T extends Record<string, SqlStorageValue>>(query: string, ...bindings: unknown[]): { toArray(): T[] };
}

export interface BStateRow {
    slice: string;
    body: string;
    body_hash: string;
    ownership: 'owned' | 'mirror';
    applied_seq: number;
    [key: string]: SqlStorageValue;
}

export type BStateAnomaly = { code: string; detail: Record<string, unknown> };

export interface BStateApplyResult extends SaveFullBStateResult {
    anomalies: BStateAnomaly[];
}

const byteLength = (text: string): number => new TextEncoder().encode(text).length;

export class SqlBStateStore {
    constructor(private readonly sql: SqlLike) {}

    rows(): BStateRow[] {
        return this.sql.exec<BStateRow>('SELECT slice, body, body_hash, ownership, applied_seq FROM b_state').toArray();
    }

    hasAny(): boolean {
        return this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM b_state').toArray()[0]?.n > 0;
    }

    baseSeq(): number {
        const row = this.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'bstate_base_seq'").toArray()[0];
        return row ? Number(row.value) || 0 : 0;
    }

    /** 檢查點的 ackSeq 是否落後伺服器水位（E715）；沒有分片時不算落後 */
    isStale(ackSeq: number): boolean {
        return this.hasAny() && ackSeq < this.baseSeq();
    }

    /**
     * 套用一份 save.full（搬家或檢查點）。呼叫端須先用 isStale 擋掉落後的檢查點，並在交易內呼叫。
     */
    apply(snapshot: Record<string, unknown>, ackSeq: number, ruleVer: number, now: number): BStateApplyResult {
        const existing = new Map(this.rows().map((r) => [r.slice, r]));
        const migrated = existing.size === 0;
        const { slices } = splitBSave(snapshot);
        const rejected: string[] = [];
        const diverged: string[] = [];
        const anomalies: BStateAnomaly[] = [];
        const seen = new Set<string>();
        let stored = 0;
        for (const slice of slices) {
            seen.add(slice.key);
            const body = JSON.stringify(slice.data);
            const bytes = byteLength(body);
            if (bytes > B_SLICE_MAX_BYTES) {
                rejected.push(slice.key);
                anomalies.push({ code: 'E714', detail: { slice: slice.key, bytes, max: B_SLICE_MAX_BYTES } });
                continue;
            }
            const row = existing.get(slice.key);
            if (row && row.ownership === 'owned') {
                if (row.body_hash !== slice.hash) {
                    diverged.push(slice.key);
                    anomalies.push({ code: 'E712', detail: { slice: slice.key, server: row.body_hash, client: slice.hash, ackSeq } });
                }
                continue;
            }
            const ownership = row ? row.ownership : bSliceOwnership(slice.key);
            this.sql.exec(
                'INSERT INTO b_state (slice, body, body_hash, ownership, applied_seq, rule_ver, bytes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) '
                + 'ON CONFLICT(slice) DO UPDATE SET body = excluded.body, body_hash = excluded.body_hash, applied_seq = excluded.applied_seq, '
                + 'rule_ver = excluded.rule_ver, bytes = excluded.bytes, updated_at = excluded.updated_at',
                slice.key, body, slice.hash, ownership, ackSeq, ruleVer, bytes, now,
            );
            stored += 1;
        }
        // 客戶端已經沒有的 mirror 分片（例如名冊移除的武將）一併刪掉；owned 分片由伺服器決定，不因檢查點刪除
        for (const row of existing.values()) {
            if (!seen.has(row.slice) && row.ownership === 'mirror') this.sql.exec('DELETE FROM b_state WHERE slice = ?', row.slice);
        }
        this.sql.exec(
            "INSERT INTO meta (key, value) VALUES ('bstate_base_seq', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            String(ackSeq),
        );
        return { migrated, stored, rejected, diverged, baseSeq: ackSeq, anomalies };
    }

    /** owned 分片以伺服器內容蓋回快照（第 5.6 節）；mirror 分片以快照為準 */
    mergeOwned(snapshot: Record<string, unknown>): Record<string, unknown> {
        const owned: BSlice[] = this.rows()
            .filter((r) => r.ownership === 'owned')
            .map((r) => ({ key: r.slice, data: JSON.parse(r.body) as unknown, hash: r.body_hash }));
        return owned.length > 0 ? mergeBSave(snapshot, owned) : snapshot;
    }
}
