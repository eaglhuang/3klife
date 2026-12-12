/**
 * SqlSaveStore：PlayerAuthority 的 `save_snapshot` 表（doc_spec_1615 SRV-07 第 2.3 節；PROG-2-11668）。
 *
 * 只存 B 級欄位（A 級欄位在 PlayerAuthority 進來前就擋掉，E103）。保留最近 5 份，
 * 更舊的交給呼叫端搬到 R2 `backup/save/<playerId>/<rev>.json.gz`（SRV-07 第 5 章）。
 */
export const SAVE_SNAPSHOT_KEEP = 5;

export type SnapshotRow = {
    rev: number;
    body: string;
    body_hash: string;
    bytes: number;
    created_at: number;
};

type Sql = DurableObjectStorage['sql'];

export class SqlSaveStore {
    constructor(private readonly sql: Sql) {}

    latest(): SnapshotRow | undefined {
        return this.sql.exec<SnapshotRow>('SELECT * FROM save_snapshot ORDER BY rev DESC LIMIT 1').toArray()[0] as SnapshotRow | undefined;
    }

    /** 寫一份新快照；回傳超出保留數、該搬去 R2 的舊列（已從表裡刪掉） */
    insert(rev: number, body: string, hash: string, now: number): SnapshotRow[] {
        this.sql.exec(
            'INSERT INTO save_snapshot (rev, body, body_hash, bytes, created_at) VALUES (?, ?, ?, ?, ?)',
            rev, body, hash, new TextEncoder().encode(body).length, now,
        );
        const old = this.sql.exec<SnapshotRow>('SELECT * FROM save_snapshot ORDER BY rev DESC LIMIT -1 OFFSET ?', SAVE_SNAPSHOT_KEEP).toArray() as unknown as SnapshotRow[];
        for (const row of old) this.sql.exec('DELETE FROM save_snapshot WHERE rev = ?', row.rev);
        return old;
    }

    count(): number {
        const row = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM save_snapshot').toArray()[0];
        return row ? Number(row.n) : 0;
    }
}
