/**
 * PlayerAuthority 的 SQLite 結構與延遲遷移框架（doc_spec_1615 SRV-07 第 2 章，PROG-2-11665；
 * doc_spec_1619 SRV-11 第 5.1、5.3 節，PROG-2-12347）。
 *
 * 規則：
 * - 延遲遷移：DO 數量等於玩家數，不一次全遷。每個 DO 被喚醒（建構子的 blockConcurrencyWhile）時讀
 *   `meta.schema_ver`，依序跑尚未執行的版本，跑完才處理請求。
 * - 每一版的 DDL、資料轉換（migrate）、schema_ver 更新與版本紀錄（schema_history）包在同一個交易裡，
 *   失敗整版回滾；錯誤另記在 `meta.schema_last_error` 並丟 DoMigrationError，DO 這次喚醒失敗，
 *   下次喚醒自動重試（可重入，TC-SRV-DR-03）。成功跑到最新版後清掉錯誤紀錄。
 * - 已是最新版就什麼都不做；資料庫比程式碼新（回退舊版 Worker，第 5.3 節）也不動作、不報錯（report.ahead）。
 * - 只加不刪：只能往後加新版，不能改已上線的版本內容。新增欄位一律給預設值（或允許 NULL）。
 *   要移除欄位／表分兩版：第 N 版先讓程式碼停止讀寫，第 N+1 版（或更後）才 DROP，並標 `retires.stoppedIn = N`。
 *   validateMigrations 會擋下沒標 retires 的 DROP TABLE／DROP COLUMN／RENAME。
 *
 * 新增一支遷移的步驟：
 * 1. 先寫測試：照 `server-cf/test/do-migration.test.ts`「遷移測試樣板」複製一段，
 *    用 `buildAt(state, V - 1)` 建上一版資料 → `runDoMigrations(..., { upTo: V })` → 檢查資料不變、新欄位預設值正確。
 * 2. 在 DO_MIGRATIONS 尾端加 `{ version: 目前最新 + 1, note, statements, migrate? }`；
 *    只改結構用 statements，要搬資料／回填用 migrate（同一交易內，拿得到 ctx.now）。
 * 3. 移除東西時加 `retires`，並確認停止讀寫的那一版已經上線過。
 * 4. 跑 `npx vitest run`（含 schema-migration、do-migration 兩支），再更新 SRV-07 第 2 章表結構。
 *
 * Unity 對照：像 ScriptableObject 資料版本升級器，讀到舊版資料就依序套 v1→v2→v3；
 * 只是這裡每個玩家各一份資料，在玩家「第一次被讀取」時才升級。
 */

/** DO 的 `ctx.storage.sql` 只用到這兩個能力；測試可以用同樣介面的替身。 */
export interface SqlExec {
    exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, unknown>[] };
}

export interface MigrationContext {
    /** 這次遷移的時間（毫秒）；資料轉換要寫時間戳時用它，測試可固定 */
    now: number;
    /** 這個 DO 遷移前的版本 */
    fromVer: number;
}

export interface DoMigration {
    version: number;
    /** 給人看的說明 */
    note: string;
    /** 結構變更（DDL），依序執行 */
    statements: readonly string[];
    /** 資料轉換型遷移：statements 之後、同一交易內執行（回填、搬移資料） */
    migrate?: (sql: SqlExec, ctx: MigrationContext) => void;
    /** 有 DROP TABLE／DROP COLUMN／RENAME 時必填：移除什麼、哪一版已停止讀寫（必須早於本版） */
    retires?: { what: string; stoppedIn: number };
}

/** 遷移定義本身不合法（版本不連續、空遷移、未分兩版的移除） */
export class DoMigrationDefinitionError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'DoMigrationDefinitionError';
    }
}

/** 某一版遷移執行失敗；該版已整版回滾 */
export class DoMigrationError extends Error {
    constructor(
        readonly version: number,
        readonly cause: unknown,
    ) {
        super(`DO 遷移 v${version} 失敗：${cause instanceof Error ? cause.message : String(cause)}`);
        this.name = 'DoMigrationError';
    }
}

/** meta 表本身在遷移前就要有，才讀得到 schema_ver */
export const META_DDL = 'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)';

/** 版本紀錄：每一版實際套用的時間與起點版本（框架自己的表，跟 meta 一樣不算在任何版本裡） */
export const HISTORY_DDL =
    'CREATE TABLE IF NOT EXISTS schema_history (version INTEGER PRIMARY KEY, note TEXT NOT NULL, applied_at INTEGER NOT NULL, from_ver INTEGER NOT NULL)';

const LAST_ERROR_KEY = 'schema_last_error';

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
    {
        version: 3,
        note: 'PROG-2-12525 伺服器自己累計抽獎保底：重演 reward.roll 時讀寫，不採用客戶端的保底',
        statements: [
            'CREATE TABLE reward_pity (counter_key TEXT PRIMARY KEY, value INTEGER NOT NULL)',
        ],
    },
    {
        version: 4,
        note: 'PROG-2-12527 伺服器抽 gems 池：每一次抽取的紀錄（扣多少、用哪顆種子、抽到什麼），客戶端入冊與日後稽核用',
        statements: [
            'CREATE TABLE server_grant (grant_key TEXT PRIMARY KEY, pool_id TEXT NOT NULL, count INTEGER NOT NULL, cost_gems INTEGER NOT NULL, seed_hex TEXT NOT NULL, config_ver TEXT NOT NULL, items_json TEXT NOT NULL, created_at INTEGER NOT NULL)',
        ],
    },
    {
        version: 5,
        note: 'PROG-2-12550 通商節鉞刷新令：伺服器記錄每次刷新（哪國、哪一季、扣多少 gems），同季同國只能一次',
        statements: [
            'CREATE TABLE rival_refresh (nation_id TEXT NOT NULL, season INTEGER NOT NULL, idem_key TEXT NOT NULL, cost_gems INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (nation_id, season))',
        ],
    },
    {
        version: 6,
        note: 'PROG-2-12613 伺服器持有 B 級分片（SRV-14 第 4.1 節）：每個分片一列，名冊每位武將一列；玩家存檔格式不變',
        statements: [
            "CREATE TABLE b_state (slice TEXT PRIMARY KEY, body TEXT NOT NULL, body_hash TEXT NOT NULL, ownership TEXT NOT NULL CHECK (ownership IN ('owned','mirror')), applied_seq INTEGER NOT NULL, rule_ver INTEGER NOT NULL, bytes INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
        ],
    },
    {
        version: 7,
        note: 'PROG-2-12727 重新開始後的新局（總PM 2027-01-01）：舊局的伺服器狀態與命令紀錄先備份再收起；玩家存檔格式不變',
        statements: [
            'CREATE TABLE game_archive (game_id TEXT PRIMARY KEY, retired_at INTEGER NOT NULL, acked_seq INTEGER NOT NULL, save_rev INTEGER NOT NULL, b_state_json TEXT NOT NULL)',
            'CREATE TABLE command_log_archive (game_id TEXT NOT NULL, seq INTEGER NOT NULL, name TEXT NOT NULL, args_json TEXT NOT NULL, idem_key TEXT NOT NULL, status TEXT NOT NULL, reason TEXT, server_time INTEGER NOT NULL, PRIMARY KEY (game_id, seq))',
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
    /** 資料庫版本比程式碼認得的還新（回退舊版 Worker）；只在為 true 時出現 */
    ahead?: true;
}

export interface RunMigrationOptions {
    /** 只跑到這一版（測試用來建「上一版 schema」）；預設跑到最新 */
    upTo?: number;
    /** 時間來源；預設 Date.now */
    now?: () => number;
}

export interface MigrationHistoryRow {
    version: number;
    note: string;
    appliedAt: number;
    fromVer: number;
}

export interface MigrationErrorRecord {
    version: number;
    message: string;
    at: number;
}

const DESTRUCTIVE = [/\bDROP\s+TABLE\b/i, /\bDROP\s+COLUMN\b/i, /\bRENAME\b/i];

/** 檢查遷移清單：版本從 1 連續不重複、每版有內容、移除類語句已分兩版。不合法就丟 DoMigrationDefinitionError。 */
export function validateMigrations(migrations: readonly DoMigration[]): void {
    const seen = new Set<number>();
    for (const m of migrations) {
        if (!Number.isInteger(m.version) || m.version < 1) throw new DoMigrationDefinitionError(`遷移版本必須是正整數：${m.version}`);
        if (seen.has(m.version)) throw new DoMigrationDefinitionError(`遷移版本重複：v${m.version}`);
        seen.add(m.version);
        if (m.statements.length === 0 && !m.migrate) throw new DoMigrationDefinitionError(`v${m.version} 是空遷移（沒有 statements 也沒有 migrate）`);
        const destructive = m.statements.some(st => DESTRUCTIVE.some(re => re.test(st)));
        if (destructive) {
            if (!m.retires) throw new DoMigrationDefinitionError(`v${m.version} 含 DROP TABLE／DROP COLUMN／RENAME，必須標 retires（先停止讀寫、下一版才刪）`);
            if (!(m.retires.stoppedIn < m.version)) {
                throw new DoMigrationDefinitionError(`v${m.version} 的 retires.stoppedIn（v${m.retires.stoppedIn}）必須早於本版`);
            }
        }
    }
    const max = Math.max(0, ...seen);
    for (let v = 1; v <= max; v++) {
        if (!seen.has(v)) throw new DoMigrationDefinitionError(`遷移版本必須從 1 連續，缺 v${v}`);
    }
}

/** 讀版本紀錄（舊 DO 在本框架上線前跑的版本沒有紀錄） */
export function readMigrationHistory(sql: SqlExec): MigrationHistoryRow[] {
    sql.exec(HISTORY_DDL);
    return sql
        .exec('SELECT version, note, applied_at, from_ver FROM schema_history ORDER BY version')
        .toArray()
        .map(r => ({ version: Number(r.version), note: String(r.note), appliedAt: Number(r.applied_at), fromVer: Number(r.from_ver) }));
}

/** 上次失敗的遷移；沒有就是 null */
export function readLastMigrationError(sql: SqlExec): MigrationErrorRecord | null {
    sql.exec(META_DDL);
    const rows = sql.exec('SELECT value FROM meta WHERE key = ?', LAST_ERROR_KEY).toArray();
    if (rows.length === 0) return null;
    try {
        return JSON.parse(String(rows[0].value)) as MigrationErrorRecord;
    } catch {
        return null;
    }
}

/**
 * 把資料庫升到最新版（或 options.upTo）。`transaction` 傳 DO 的 `ctx.storage.transactionSync`，
 * 讓每一版的 DDL、資料轉換、schema_ver 與版本紀錄一起成功或一起回滾。
 * 失敗時記下 `meta.schema_last_error` 並丟 DoMigrationError；呼叫端（建構子）不要吞掉，讓這次喚醒失敗、下次重試。
 */
export function runDoMigrations(
    sql: SqlExec,
    transaction: <T>(fn: () => T) => T,
    migrations: readonly DoMigration[] = DO_MIGRATIONS,
    options: RunMigrationOptions = {},
): MigrationReport {
    validateMigrations(migrations);
    const now = options.now ?? Date.now;
    const from = readSchemaVersion(sql);
    const latest = latestSchemaVersion(migrations);
    const target = options.upTo === undefined ? latest : Math.min(options.upTo, latest);
    const ordered = [...migrations].sort((a, b) => a.version - b.version);
    const applied: number[] = [];
    for (const m of ordered) {
        if (m.version <= from || m.version > target) continue;
        const at = now();
        try {
            transaction(() => {
                for (const stmt of m.statements) sql.exec(stmt);
                m.migrate?.(sql, { now: at, fromVer: from });
                sql.exec(HISTORY_DDL);
                sql.exec(
                    'INSERT INTO schema_history (version, note, applied_at, from_ver) VALUES (?, ?, ?, ?) ON CONFLICT(version) DO UPDATE SET note = excluded.note, applied_at = excluded.applied_at, from_ver = excluded.from_ver',
                    m.version,
                    m.note,
                    at,
                    from,
                );
                sql.exec(
                    "INSERT INTO meta (key, value) VALUES ('schema_ver', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    String(m.version),
                );
            });
        } catch (e) {
            const record: MigrationErrorRecord = { version: m.version, message: e instanceof Error ? e.message : String(e), at };
            sql.exec(
                'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
                LAST_ERROR_KEY,
                JSON.stringify(record),
            );
            throw new DoMigrationError(m.version, e);
        }
        applied.push(m.version);
    }
    if (applied.length > 0) sql.exec('DELETE FROM meta WHERE key = ?', LAST_ERROR_KEY);
    const report: MigrationReport = { from, to: applied.length ? applied[applied.length - 1] : from, applied };
    if (from > latest) report.ahead = true;
    return report;
}
