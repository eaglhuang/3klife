import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { DO_MIGRATIONS, latestSchemaVersion, readSchemaVersion, runDoMigrations, type DoMigration } from '../src/do/schema';

/** 目前最新版與測試專用的下一版（加新的正式遷移時不用改測試） */
const CUR = latestSchemaVersion();
const NEXT = CUR + 1;
import type { PlayerAuthority } from '../src/do/PlayerAuthority';

function stubFor(name: string) {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(name));
}

function snapshot(sql: SqlStorage): string {
    const tables = sql.exec("SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").toArray();
    const rows = sql.exec('SELECT currency, balance FROM wallet ORDER BY currency').toArray();
    const meta = sql.exec('SELECT key, value FROM meta ORDER BY key').toArray();
    return JSON.stringify({ tables, rows, meta });
}

describe('DO 遷移（PROG-2-11665，SRV-07 第 2 章）', () => {
    it('新建的 DO 直接升到最新版，所有表都在', async () => {
        const stub = stubFor('p_schema_fresh');
        const info = await stub.schemaInfo();
        expect(info.schemaVer).toBe(info.latest);
        expect(info.lastMigration.applied).toEqual(DO_MIGRATIONS.map(m => m.version));
        await runInDurableObject(stub, async (_obj: PlayerAuthority, state) => {
            const names = state.storage.sql
                .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'")
                .toArray()
                .map(r => r.name);
            for (const t of ['meta', 'wallet', 'wallet_ledger', 'save_snapshot', 'command_log', 'idempotency', 'seed_batch', 'gacha_state', 'purchase_limit', 'grant_log', 'rate_window', 'rank_ticket', 'content_versions', 'memory_tags', 'personal_dialogue', 'dialogue_quota']) {
                expect(names).toContain(t);
            }
        });
    });

    it('TC-SRV-DR-03 用上一版 schema 的資料跑遷移，連跑兩次：資料不變、第二次無動作', async () => {
        const stub = stubFor('p_schema_dr03');
        await runInDurableObject(stub, async (_obj: PlayerAuthority, state) => {
            const sql = state.storage.sql;
            const tx = <T>(fn: () => T) => state.storage.transactionSync(fn);
            // 目前資料庫是最新正式版（對測試專用的下一版而言是上一版）；放一些玩家資料
            expect(readSchemaVersion(sql)).toBe(CUR);
            sql.exec("INSERT INTO wallet (currency, balance, updated_at) VALUES ('gems', 120, 1), ('gold', 5000, 1)");
            // 下一版遷移（測試專用）：加欄位與索引，不動既有資料
            const next: DoMigration[] = [
                ...DO_MIGRATIONS,
                { version: NEXT, note: 'test-only', statements: ['ALTER TABLE wallet ADD COLUMN frozen INTEGER NOT NULL DEFAULT 0', 'CREATE INDEX idx_wallet_updated ON wallet(updated_at)'] },
            ];
            const first = runDoMigrations(sql, tx, next);
            expect(first).toEqual({ from: CUR, to: NEXT, applied: [NEXT] });
            const afterFirst = snapshot(sql);
            const second = runDoMigrations(sql, tx, next);
            expect(second).toEqual({ from: NEXT, to: NEXT, applied: [] });
            expect(snapshot(sql)).toBe(afterFirst);
            const wallet = sql.exec('SELECT currency, balance, frozen FROM wallet ORDER BY currency').toArray();
            expect(wallet).toEqual([
                { currency: 'gems', balance: 120, frozen: 0 },
                { currency: 'gold', balance: 5000, frozen: 0 },
            ]);
        });
    });

    it('遷移中途失敗整版回滾，schema_ver 不前進', async () => {
        const stub = stubFor('p_schema_rollback');
        await runInDurableObject(stub, async (_obj: PlayerAuthority, state) => {
            const sql = state.storage.sql;
            const tx = <T>(fn: () => T) => state.storage.transactionSync(fn);
            const broken: DoMigration[] = [
                ...DO_MIGRATIONS,
                { version: NEXT, note: 'test-only broken', statements: ['CREATE TABLE half_done (id INTEGER)', 'THIS IS NOT SQL'] },
            ];
            expect(() => runDoMigrations(sql, tx, broken)).toThrow();
            expect(readSchemaVersion(sql)).toBe(CUR);
            const leftovers = sql.exec("SELECT name FROM sqlite_master WHERE name = 'half_done'").toArray();
            expect(leftovers).toEqual([]);
        });
    });

    it('D1 遷移已套用：帳號、權杖、訂單、帳本表都在', async () => {
        const rows = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
        const names = rows.results.map(r => r.name);
        for (const t of ['accounts', 'devices', 'refresh_tokens', 'products', 'orders', 'purchase_ledger', 'anomaly_log', 'leaderboard', 'leaderboard_snapshot', 'config_versions', 'dialogue_index']) {
            expect(names).toContain(t);
        }
    });
});
