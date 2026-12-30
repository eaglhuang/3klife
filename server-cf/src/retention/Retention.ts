/**
 * 資料保存期限（SRV-12 doc_spec_1620 第 3 章；SRV-07 Q-SRV-70），PROG-2-12292。
 *
 * - command_log：DO 內保留 90 天內或最近 5000 筆（取較多者）；更舊的壓縮封存到 R2 `archive/cmd/<玩家>/<起>-<迄>.json.gz`。
 *   封存在 PlayerAuthority.trimCommandLog 做（每位玩家每天最多一次，跟著命令上傳觸發）。
 * - anomaly_log：180 天前的刪除；帳號刪除證明（player_id 以 deleted: 開頭）保留。
 * - R2：`backup/save/`、`archive/cmd/` 上傳滿 1 年的刪除；每天最多看一定數量，續掃位置存在 KV。
 * 數值是規格建議值，跟著暫定參數清單一起 review。
 *
 * Unity 對照：像定期清 Application.persistentDataPath 裡過期的 log，只是分散在每位玩家的 DO 與雲端儲存。
 */
export interface RetentionPolicy {
    commandKeepRows: number;
    commandKeepDays: number;
    anomalyDays: number;
    archiveDays: number;
}

export const DEFAULT_RETENTION: Readonly<RetentionPolicy> = Object.freeze({ commandKeepRows: 5000, commandKeepDays: 90, anomalyDays: 180, archiveDays: 365 });

/** 每日 Cron 要掃的 R2 前綴（快照備份、命令封存） */
export const R2_ARCHIVE_PREFIXES: readonly string[] = Object.freeze(['backup/save/', 'archive/cmd/']);

/** 每次封存最多幾筆（控制單次 CPU 與 R2 檔大小；沒封完的隔天再封） */
export const COMMAND_ARCHIVE_BATCH = 2000;

const DAY = 24 * 3_600_000;

/**
 * 可封存的最大 seq：同時「不在最近 keepRows 筆」且「超過保留天數」。
 * lastOldSeq＝超過保留天數的最後一筆 seq（沒有就 0）。回 0 表示沒有可封存的。
 */
export function commandArchiveCutoff(maxSeq: number, lastOldSeq: number, keepRows: number): number {
    return Math.max(0, Math.min(maxSeq - keepRows, lastOldSeq));
}

export function commandArchiveKey(playerId: string, fromSeq: number, toSeq: number): string {
    return `archive/cmd/${playerId}/${fromSeq}-${toSeq}.json.gz`;
}

export async function purgeOldAnomalies(db: D1Database, now: number, policy: RetentionPolicy = DEFAULT_RETENTION): Promise<number> {
    const r = await db
        .prepare("DELETE FROM anomaly_log WHERE created_at < ? AND player_id NOT LIKE 'deleted:%'")
        .bind(now - policy.anomalyDays * DAY)
        .run();
    return r.meta.changes ?? 0;
}

/** 刪掉 prefix 底下上傳滿 maxAgeDays 的物件；回傳刪除數。每次最多看 maxList 個，續掃位置存在 KV */
export async function sweepR2(bucket: R2Bucket, kv: KVNamespace, prefix: string, now: number, maxAgeDays: number, maxList = 1000): Promise<number> {
    const cursorKey = `retention:r2cursor:${prefix}`;
    const cursor = (await kv.get(cursorKey)) ?? undefined;
    const list = await bucket.list({ prefix, cursor, limit: maxList });
    const cutoff = now - maxAgeDays * DAY;
    const expired = list.objects.filter(o => o.uploaded.getTime() < cutoff).map(o => o.key);
    if (expired.length > 0) await bucket.delete(expired);
    if (list.truncated) await kv.put(cursorKey, list.cursor);
    else await kv.delete(cursorKey);
    return expired.length;
}
