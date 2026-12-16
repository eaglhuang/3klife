/**
 * PlayerAuthority 的 SQLite 結構與遷移（doc_spec_1615 SRV-07 第 2 章，PROG-2-11665）。
 *
 * 規則：
 * - 版本記在 `meta.schema_ver`；DO 建構時依序跑尚未執行的遷移，每一版包在同一個交易裡，失敗整版回滾。
 * - 遷移可重入：已經是最新版就什麼都不做（TC-SRV-DR-03）。
 * - 只能往後加新版，不能改已上線的版本內容；改結構就新增一個 version + 1 的項目。
 *
 * Unity 對照：像 ScriptableObject 資料版本升級器，讀到舊版資料就依序套 v1→v2→v3。
 */

/** DO 的 `ctx.storage.sql` 只用到這兩個能力；測試可以用同樣介面的替身。 */
export interface SqlExec {
    exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, unknown>[] };
}

export interface DoMigration {
    version: number;
    /** 給人看的說明 */
    note: string;
    statements: readonly string[];
}

/** meta 表本身在遷移前就要有，才讀得到 schema_ver */
export const META_DDL = 'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)';

export const DO_MIGRATIONS: readonly DoMigration[] = Object.freeze([
    {
        version: 1,
        note: 'SRV-07 第 2 章初版：錢包、存檔快照、命令紀錄、冪等、種子、轉蛋、限購、發貨、計量視窗、排行戰票、內容版本、台詞',
        statements: [
            'CREATE TABLE wallet (currency TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)',
            'CREATE TABLE wallet_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, currency TEXT NOT NULL, delta INTEGER NOT NULL, balance_after INTEGER NOT NULL, reason TEXT NOT NULL, ref_kind TEXT, ref_id TEXT, created_at INTEGER NOT NULL)',
            "CREATE UNIQUE INDEX idx_wallet_ledger_ref ON wallet_ledger(ref_kind, ref_id, currency) WHERE ref_kind IN ('order','receipt','refund')",
            'CREATE INDEX idx_wallet_ledger_cur_time ON wallet_ledger(currency, created_at)',
            'CREATE TABLE save_snapshot (rev INTEGER PRIMARY KEY, body TEXT NOT NULL, body_hash TEXT NOT NULL, bytes INTEGER NOT NULL, created_at INTEGER NOT NULL)',
            "CREATE TABLE command_log (seq INTEGER PRIMARY KEY, name TEXT NOT NULL, args_json TEXT NOT NULL, idem_key TEXT NOT NULL UNIQUE, seed_ref_json TEXT, config_ver TEXT NOT NULL, rule_ver INTEGER NOT NULL, content_json TEXT, client_time INTEGER NOT NULL, server_time INTEGER NOT NULL, status TEXT NOT NULL CHECK (status IN ('logged','applied','clamped','rejected','pending_replay')), reason TEXT, result_hash TEXT)",
            'CREATE INDEX idx_command_log_time ON command_log(server_time)',
            "CREATE INDEX idx_command_log_pending ON command_log(status) WHERE status = 'pending_replay'",
            'CREATE TABLE idempotency (idem_key TEXT PRIMARY KEY, response_json TEXT NOT NULL, created_at INTEGER NOT NULL)',
            'CREATE TABLE seed_batch (batch_id TEXT PRIMARY KEY, purpose TEXT NOT NULL, seeds_json TEXT NOT NULL, issued_at INTEGER NOT NULL, used_upto INTEGER NOT NULL DEFAULT -1)',
            'CREATE TABLE gacha_state (pool_id TEXT PRIMARY KEY, pity_count INTEGER NOT NULL DEFAULT 0, soft_count INTEGER NOT NULL DEFAULT 0, rng_state TEXT NOT NULL, updated_at INTEGER NOT NULL)',
            'CREATE TABLE purchase_limit (product_id TEXT NOT NULL, period_key TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (product_id, period_key))',
            "CREATE TABLE grant_log (ref_id TEXT PRIMARY KEY, source TEXT NOT NULL CHECK (source IN ('ecpay','google','apple','admin')), product_id TEXT NOT NULL, granted_json TEXT NOT NULL, granted_at INTEGER NOT NULL, revoked_at INTEGER)",
            'CREATE TABLE rate_window (metric TEXT NOT NULL, window_start INTEGER NOT NULL, amount INTEGER NOT NULL, PRIMARY KEY (metric, window_start))',
            'CREATE TABLE rank_ticket (battle_id TEXT PRIMARY KEY, board TEXT NOT NULL, seed INTEGER NOT NULL, config_ver TEXT NOT NULL, roster_hash TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER)',
            'CREATE TABLE content_versions (kind TEXT PRIMARY KEY, version TEXT NOT NULL, updated_at INTEGER NOT NULL)',
            'CREATE TABLE memory_tags (general_id TEXT PRIMARY KEY, tags_json TEXT NOT NULL, updated_at INTEGER NOT NULL)',
            'CREATE TABLE personal_dialogue (key_hash TEXT PRIMARY KEY, lines_json TEXT NOT NULL, created_at INTEGER NOT NULL)',
            'CREATE TABLE dialogue_quota (day TEXT PRIMARY KEY, used INTEGER NOT NULL)',
        ],
    },
    {
        version: 2,
        note: 'PROG-2-11676 全球排行：戰票存 64 位十六進位種子、賽季、陣容、輸入紀錄、伺服器分數與戰果雜湊、二次重演狀態',
        statements: [
            'ALTER TABLE rank_ticket ADD COLUMN player_id TEXT',
            'ALTER TABLE rank_ticket ADD COLUMN seed_hex TEXT',
            'ALTER TABLE rank_ticket ADD COLUMN season_id TEXT',
            'ALTER TABLE rank_ticket ADD COLUMN roster_json TEXT',
            'ALTER TABLE rank_ticket ADD COLUMN log_json TEXT',
            'ALTER TABLE rank_ticket ADD COLUMN score INTEGER',
            'ALTER TABLE rank_ticket ADD COLUMN result_hash TEXT',
            "ALTER TABLE rank_ticket ADD COLUMN review TEXT CHECK (review IS NULL OR review IN ('pending','done'))",
            "CREATE INDEX idx_rank_ticket_review ON rank_ticket(created_at) WHERE review = 'pending'",
        ],
    },
]);

export function latestSchemaVersion(migrations: readonly DoMigration[] = DO_MIGRATIONS): number {
    return migrations.reduce((max, m) => Math.max(max, m.version), 0);
}

export function readSchemaVersion(sql: SqlExec): number {
    sql.exec(META_DDL);
    const rows = sql.exec("SELECT value FROM meta WHERE key = 'schema_ver'").toArray();
    if (rows.length === 0) return 0;
    const v = Number(rows[0].value);
    return Number.isFinite(v) ? v : 0;
}

export interface MigrationReport {
    from: number;
    to: number;
    /** 這次實際跑了哪些版本；空陣列＝已是最新，沒有動作 */
    applied: number[];
}

/**
 * 把資料庫升到最新版。`transaction` 傳 DO 的 `ctx.storage.transactionSync`，
 * 讓每一版的 DDL 與 schema_ver 更新一起成功或一起回滾。
 */
export function runDoMigrations(
    sql: SqlExec,
    transaction: <T>(fn: () => T) => T,
    migrations: readonly DoMigration[] = DO_MIGRATIONS,
): MigrationReport {
    const from = readSchemaVersion(sql);
    const ordered = [...migrations].sort((a, b) => a.version - b.version);
    const applied: number[] = [];
    for (const m of ordered) {
        if (m.version <= from) continue;
        transaction(() => {
            for (const stmt of m.statements) sql.exec(stmt);
            sql.exec(
                "INSERT INTO meta (key, value) VALUES ('schema_ver', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                String(m.version),
            );
        });
        applied.push(m.version);
    }
    return { from, to: applied.length ? applied[applied.length - 1] : from, applied };
}
