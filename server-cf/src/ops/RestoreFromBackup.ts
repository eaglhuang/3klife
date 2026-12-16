/**
 * 從 R2 冷備份還原玩家 DO（SRV-11 doc_spec_1619 第 3 章「DO 冷備份」列、第 3.1 節還原演練），PROG-2-12343。
 *
 * - 讀：`backup/do/<日期>/<玩家>.json.gz`（PlayerAuthority.runDailyBackup 寫的，每份只帶上次備份後的帳本列）。
 * - 合併：依日期排序，帳本依 id 去重串起來就是完整帳本；快照取 rev 最大的那份；預期餘額取最後一天的 wallet。
 * - 寫回：只寫進「空的」DO（沒有帳本也沒有快照），寫完把餘額改成帳本加總（第 2.1 節第 2 步），再與預期餘額比對。
 *   已有資料的 DO 一律拒絕，避免把真玩家資料蓋掉。
 *
 * 這裡只放純讀備份與寫 SQL 的邏輯；DO 端入口是 PlayerAuthority.restoreFromBackup()。
 * 對外的管理端點（Cloudflare Access 保護）不在這張卡。
 *
 * Unity 對照：像把每天上傳到雲端的存檔差量包依日期疊回去，再灌進一個全新的本機存檔槽。
 */
import { DO_BACKUP_VERSION, doBackupKeysForPlayer } from '../retention/DoBackup';
import type { LedgerRow, SqlWalletPort } from '../do/ports/SqlWalletPort';

export type BackupSnapshot = { rev: number; body: string; body_hash: string; created_at: number };

/** runDailyBackup 寫出的檔案內容（v1） */
export interface DoBackupFile {
    v: number;
    playerId: string;
    day: string;
    createdAt: number;
    snapshot: BackupSnapshot | null;
    ledger: LedgerRow[];
    wallet: Record<string, number>;
}

export interface RestorePlan {
    playerId: string;
    /** 用到的備份日期（由舊到新） */
    days: string[];
    snapshot: BackupSnapshot | null;
    ledger: LedgerRow[];
    /** 最後一份備份當時的餘額，用來核對 */
    expectedWallet: Record<string, number>;
}

export interface RestoreReport {
    ledgerRows: number;
    snapshotRev: number;
    wallet: Record<string, number>;
    ledgerTotals: Record<string, number>;
    expectedWallet: Record<string, number>;
    /** 還原後餘額＝帳本加總＝備份當時餘額 */
    matches: boolean;
}

type Bucket = Pick<R2Bucket, 'get'>;
type Sql = DurableObjectStorage['sql'];

/** 讀一份冷備份；不存在回 null */
export async function readDoBackup(bucket: Bucket, key: string): Promise<DoBackupFile | null> {
    const obj = await bucket.get(key);
    if (!obj) return null;
    const text = await new Response(obj.body.pipeThrough(new DecompressionStream('gzip'))).text();
    return JSON.parse(text) as DoBackupFile;
}

/** 把同一位玩家多天的冷備份合併成還原計畫 */
export function mergeBackups(files: DoBackupFile[]): RestorePlan {
    if (files.length === 0) throw new Error('沒有可用的冷備份');
    const sorted = [...files].sort((a, b) => a.day.localeCompare(b.day));
    const playerId = sorted[0].playerId;
    const ledger = new Map<number, LedgerRow>();
    let snapshot: BackupSnapshot | null = null;
    for (const f of sorted) {
        if (f.v !== DO_BACKUP_VERSION) throw new Error(`不認得的冷備份版本 ${f.v}（${f.day}）`);
        if (f.playerId !== playerId) throw new Error(`冷備份玩家不一致：${f.playerId} ≠ ${playerId}`);
        for (const row of f.ledger) ledger.set(Number(row.id), row);
        if (f.snapshot && (!snapshot || f.snapshot.rev > snapshot.rev)) snapshot = f.snapshot;
    }
    return {
        playerId,
        days: sorted.map(f => f.day),
        snapshot,
        ledger: [...ledger.values()].sort((a, b) => Number(a.id) - Number(b.id)),
        expectedWallet: { ...sorted[sorted.length - 1].wallet },
    };
}

/** 讀這位玩家保留期內（今天往回 90 天）的全部冷備份並合併 */
export async function loadRestorePlan(bucket: Bucket, playerId: string, now: number): Promise<RestorePlan> {
    const files: DoBackupFile[] = [];
    for (const key of doBackupKeysForPlayer(playerId, now)) {
        const f = await readDoBackup(bucket, key);
        if (f) files.push(f);
    }
    if (files.length === 0) throw new Error(`找不到玩家 ${playerId} 的冷備份`);
    return mergeBackups(files);
}

/** 把還原計畫寫進空的 DO；由 PlayerAuthority.restoreFromBackup 在維護狀態下呼叫 */
export function applyRestorePlan(sql: Sql, transaction: <T>(fn: () => T) => T, wallet: SqlWalletPort, plan: RestorePlan): RestoreReport {
    const count = (table: string) => sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`).one().n;
    if (count('wallet_ledger') > 0 || count('save_snapshot') > 0 || count('wallet') > 0) {
        throw new Error('目標 DO 已有資料，拒絕覆寫');
    }
    transaction(() => {
        if (plan.snapshot) {
            const s = plan.snapshot;
            sql.exec('INSERT INTO save_snapshot (rev, body, body_hash, bytes, created_at) VALUES (?, ?, ?, ?, ?)',
                s.rev, s.body, s.body_hash, new TextEncoder().encode(s.body).length, s.created_at);
        }
        for (const r of plan.ledger) {
            sql.exec('INSERT INTO wallet_ledger (id, currency, delta, balance_after, reason, ref_kind, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                r.id, r.currency, r.delta, r.balance_after, r.reason, r.ref_kind, r.ref_id, r.created_at);
        }
    });
    wallet.resetToLedger();
    const balance = wallet.snapshot();
    const totals = wallet.ledgerTotals();
    return {
        ledgerRows: plan.ledger.length,
        snapshotRev: plan.snapshot?.rev ?? 0,
        wallet: balance,
        ledgerTotals: totals,
        expectedWallet: plan.expectedWallet,
        matches: sameAmounts(balance, totals) && sameAmounts(balance, plan.expectedWallet),
    };
}

/** 比對兩份餘額；沒列出的幣別當 0 */
function sameAmounts(a: Record<string, number>, b: Record<string, number>): boolean {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if ((a[k] ?? 0) !== (b[k] ?? 0)) return false;
    }
    return true;
}
