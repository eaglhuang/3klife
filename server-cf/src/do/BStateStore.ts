/**
 * BStateStore — 伺服器持有的 B 級分片（SRV-14 第 4.1、5.1、5.3、5.6 節；PROG-2-12613）。
 *
 * - 搬家：第一次 save.full 把快照切成分片，照擁有權表標記，applied_seq＝ackSeq。
 * - 檢查點：ackSeq 落後 bstate_base_seq → 整份忽略（E715）；mirror 分片採用客戶端；
 *   owned 分片只比雜湊，不一致記 E712、伺服器不採用；超過上限的分片拒收（E714）。
 * - 組回：save.pull 時 owned 分片以伺服器內容蓋回快照。
 *
 * Unity 對照：像伺服器端的 PlayerPrefs 分檔——每個領域一個小檔、各自有雜湊，不必整份存取。
 */
import { B_FIXED_SLICES, bSliceHash, bSliceOwnership, mergeBSave, splitBSave, type BSlice } from '../../../assets/scripts/shared/api/BSaveSlicer';
import type { BSliceState } from '../commands/BReplayRunner';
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

/**
 * 存檔裡缺席時要保留伺服器那份的固定分片（PROG-2-12712；總PM 12/26 15:20）。
 * 用在「新版才有」的整塊資料（例如之後的天下征戰城池區塊）：舊版客戶端不認得、存檔時會整塊漏掉，
 * 伺服器若照舊刪掉，玩家打下的城就沒了。前提：新版客戶端一定會寫出這一塊（沒資料也寫空的），
 * 所以「缺席」只代表舊版。
 * PROG-2-12713：放天下存檔七片（總PM 12/27 13:30 接受）。rivals 舊版也會寫，不放。
 */
export const KEEP_WHEN_ABSENT: readonly string[] = Object.freeze([
    'world_cities', 'world_wars', 'world_pacts', 'world_lord_plans', 'world_officers', 'world_rulers', 'academy_year',
    'world_city_owners', // PROG-2-12719：大地圖開關打開後一定寫，缺了只代表舊版
    'battle_claim', // PROG-2-12715
]);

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
    apply(snapshot: Record<string, unknown>, ackSeq: number, ruleVer: number, now: number, keep: readonly string[] = KEEP_WHEN_ABSENT): BStateApplyResult {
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
        // 保留清單裡的固定分片例外：缺席代表舊版客戶端不認得那一塊，保留伺服器那份並記異常（PROG-2-12712）
        for (const row of existing.values()) {
            if (seen.has(row.slice) || row.ownership !== 'mirror') continue;
            if (keep.indexOf(row.slice) >= 0) {
                anomalies.push({ code: 'BSTATE_SLICE_KEPT', detail: { slice: row.slice, ackSeq } });
                continue;
            }
            this.sql.exec('DELETE FROM b_state WHERE slice = ?', row.slice);
        }
        this.sql.exec(
            "INSERT INTO meta (key, value) VALUES ('bstate_base_seq', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            String(ackSeq),
        );
        return { migrated, stored, rejected, diverged, baseSeq: ackSeq, anomalies };
    }

    /** 重演用的分片狀態（PROG-2-12614） */
    loadState(): Map<string, BSliceState> {
        const rows = this.sql.exec<BStateRow & { bytes: number }>('SELECT slice, body, body_hash, ownership, applied_seq, bytes FROM b_state').toArray();
        return new Map(rows.map((r) => [r.slice, { body: JSON.parse(r.body) as unknown, ownership: r.ownership, bytes: Number(r.bytes) }]));
    }

    replaySeq(): number {
        const row = this.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'bstate_replay_seq'").toArray()[0];
        return row ? Number(row.value) || 0 : 0;
    }

    /**
     * 把一段重演的結果寫回 owned 分片並推進 bstate_replay_seq（第 9.2 節第 3 條）。
     * 呼叫端須在 transactionSync 內呼叫，與 command_log 狀態同一個交易。
     */
    writeBack(writes: Record<string, unknown>, lastSeq: number, ruleVer: number, now: number): void {
        for (const [slice, data] of Object.entries(writes)) {
            const body = JSON.stringify(data);
            this.sql.exec(
                "UPDATE b_state SET body = ?, body_hash = ?, applied_seq = ?, rule_ver = ?, bytes = ?, updated_at = ? WHERE slice = ? AND ownership = 'owned'",
                body, bSliceHash(slice, data), lastSeq, ruleVer, byteLength(body), now, slice,
            );
        }
        this.sql.exec(
            "INSERT INTO meta (key, value) VALUES ('bstate_replay_seq', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            String(lastSeq),
        );
    }

    /** 降為 mirror（'log' 模式分歧或積壓上限）：下一次檢查點採用客戶端內容 */
    demote(slices: readonly string[]): void {
        for (const slice of slices) this.sql.exec("UPDATE b_state SET ownership = 'mirror' WHERE slice = ?", slice);
    }

    /** owned 分片以伺服器內容蓋回快照（第 5.6 節）；mirror 分片以快照為準 */
    /** 下載存檔時把保留清單裡、存檔缺席的分片合回去（PROG-2-12712）；存檔有帶的就不動 */
    mergeKept(snapshot: Record<string, unknown>, keep: readonly string[] = KEEP_WHEN_ABSENT): Record<string, unknown> {
        if (keep.length === 0) return snapshot;
        const absent = (slice: string): boolean => (B_FIXED_SLICES[slice] ?? []).every((f) => snapshot[f] === undefined);
        const kept: BSlice[] = this.rows()
            .filter((r) => keep.indexOf(r.slice) >= 0 && absent(r.slice))
            .map((r) => ({ key: r.slice, data: JSON.parse(r.body) as unknown, hash: r.body_hash }));
        return kept.length > 0 ? mergeBSave(snapshot, kept) : snapshot;
    }

    mergeOwned(snapshot: Record<string, unknown>): Record<string, unknown> {
        const owned: BSlice[] = this.rows()
            .filter((r) => r.ownership === 'owned')
            .map((r) => ({ key: r.slice, data: JSON.parse(r.body) as unknown, hash: r.body_hash }));
        return owned.length > 0 ? mergeBSave(snapshot, owned) : snapshot;
    }
}
