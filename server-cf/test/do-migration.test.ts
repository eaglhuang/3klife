/**
 * PROG-2-12342：DO 延遲遷移框架與遷移測試樣板（SRV-11 doc_spec_1619 第 5.1、5.3 節；SRV-07 doc_spec_1615 第 2 章）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 *
 * 規格重點：
 * - 每個 DO 被喚醒時才檢查 `meta.schema_ver`，依序跑尚未執行的遷移，跑完才處理請求。
 * - 遷移可重入（中途失敗下次再跑不會壞），只加不刪：要移除欄位分兩版，先停止讀寫、下一版才刪。
 * - 每支遷移都要有測試：用上一版 schema 建出的 DO 資料跑遷移，驗證資料不變（TC-SRV-DR-03）。
 * - 回退：舊版程式碼讀到比自己新的 schema 不能壞（第 5.3 節）。
 *
 * ── 新增一支正式遷移時，照下面「樣板」區塊複製一份 ──
 * 1. `buildAt(state, V - 1)` 把 DO 清空並只跑到上一版。
 * 2. 用上一版的欄位塞玩家資料（只能用那一版存在的欄位）。
 * 3. `runDoMigrations(sql, tx(state), DO_MIGRATIONS, { upTo: V })` 升到新版。
 * 4. 檢查：既有資料一列不少、值不變；新欄位是預設值；資料轉換型遷移的結果正確；再跑一次無動作。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import {
    DO_MIGRATIONS,
    DoMigrationError,
    latestSchemaVersion,
    readLastMigrationError,
    readMigrationHistory,
    readSchemaVersion,
    runDoMigrations,
    validateMigrations,
    type DoMigration,
} from '../src/do/schema';
import { uniq } from './helpers';

const CUR = latestSchemaVersion();
const NEXT = CUR + 1;

function stubFor(prefix: string) {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(uniq(prefix)));
}

function tx(state: DurableObjectState) {
    return <T>(fn: () => T) => state.storage.transactionSync(fn);
}

/** 清空這個 DO，只建到第 `version` 版（0 ＝ 全空）。給「用上一版 schema 建出的資料」用。 */
async function buildAt(state: DurableObjectState, version: number): Promise<void> {
    await state.storage.deleteAll();
    runDoMigrations(state.storage.sql, tx(state), DO_MIGRATIONS, { upTo: version });
    expect(readSchemaVersion(state.storage.sql)).toBe(version);
}

function tableNames(sql: SqlStorage): string[] {
    return sql
        .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name")
        .toArray()
        .map(r => r.name);
}

describe('DO 延遲遷移：喚醒時遷移、版本紀錄', () => {
    it('DO 被喚醒（建構）時就升到最新版，第一個請求前已完成；每一版都留下紀錄', async () => {
        const stub = stubFor('p_mig_wake');
        const info = await stub.schemaInfo();
        expect(info.schemaVer).toBe(CUR);
        await runInDurableObject(stub, async (_obj: PlayerAuthority, state) => {
            const history = readMigrationHistory(state.storage.sql);
            expect(history.map(h => h.version)).toEqual(DO_MIGRATIONS.map(m => m.version));
            for (const h of history) {
                expect(h.note).toBe(DO_MIGRATIONS.find(m => m.version === h.version)!.note);
                expect(h.appliedAt).toBeGreaterThan(0);
            }
            expect(history[0].fromVer).toBe(0);
            expect(readLastMigrationError(state.storage.sql)).toBeNull();
        });
    });

    it('upTo 只跑到指定版本；之後再跑補上剩下的，紀錄的 fromVer 是當次起點', async () => {
        const stub = stubFor('p_mig_upto');
        await runInDurableObject(stub, async (_obj: PlayerAuthority, state) => {
            await buildAt(state, 1);
            const rest = runDoMigrations(state.storage.sql, tx(state), DO_MIGRATIONS, { now: () => 4242 });
            expect(rest.from).toBe(1);
            expect(rest.to).toBe(CUR);
            expect(rest.applied).toEqual(DO_MIGRATIONS.filter(m => m.version > 1).map(m => m.version));
            const h = readMigrationHistory(state.storage.sql).filter(r => r.version > 1);
            expect(h.every(r => r.fromVer === 1 && r.appliedAt === 4242)).toBe(true);
        });
    });

    it('第 5.3 節回退：資料庫比程式碼新時不動作也不報錯（舊版程式碼讀新 schema）', async () => {
        const stub = stubFor('p_mig_ahead');
        await runInDurableObject(stub, async (_obj: PlayerAuthority, state) => {
            const sql = state.storage.sql;
            const future: DoMigration[] = [...DO_MIGRATIONS, { version: NEXT, note: 'test-only future', statements: ['ALTER TABLE wallet ADD COLUMN future_col INTEGER NOT NULL DEFAULT 0'] }];
            runDoMigrations(sql, tx(state), future);
            const before = tableNames(sql);
            const report = runDoMigrations(sql, tx(state), DO_MIGRATIONS);
            expect(report).toEqual({ from: NEXT, to: NEXT, applied: [], ahead: true });
            expect(readSchemaVersion(sql)).toBe(NEXT);
            expect(tableNames(sql)).toEqual(before);
        });
    });
});

describe('DO 延遲遷移：失敗處理（可重入）', () => {
    it('中途失敗：整版回滾、schema_ver 不前進、記下錯誤並丟 DoMigrationError；修好後下次喚醒再跑成功並清掉錯誤', async () => {
        const stub = stubFor('p_mig_fail');
        await runInDurableObject(stub, async (_obj: PlayerAuthority, state) => {
            const sql = state.storage.sql;
            sql.exec("INSERT INTO wallet (currency, balance, updated_at) VALUES ('gem', 77, 1)");
            let boom = true;
            const flaky: DoMigration[] = [
                ...DO_MIGRATIONS,
                {
                    version: NEXT,
                    note: 'test-only flaky',
                    statements: ['ALTER TABLE wallet ADD COLUMN tier INTEGER NOT NULL DEFAULT 0'],
                    migrate: s => {
                        s.exec("UPDATE wallet SET tier = 1 WHERE currency = 'gem'");
                        if (boom) throw new Error('disk hiccup');
                    },
                },
            ];
            let caught: unknown;
            try {
                runDoMigrations(sql, tx(state), flaky, { now: () => 1000 });
            } catch (e) {
                caught = e;
            }
            expect(caught).toBeInstanceOf(DoMigrationError);
            expect((caught as DoMigrationError).version).toBe(NEXT);
            expect(readSchemaVersion(sql)).toBe(CUR);
            const cols = sql.exec<{ name: string }>('PRAGMA table_info(wallet)').toArray().map(r => r.name);
            expect(cols).not.toContain('tier');
            expect(readMigrationHistory(sql).some(h => h.version === NEXT)).toBe(false);
            expect(readLastMigrationError(sql)).toEqual({ version: NEXT, message: 'disk hiccup', at: 1000 });

            boom = false;
            const retry = runDoMigrations(sql, tx(state), flaky, { now: () => 2000 });
            expect(retry.applied).toEqual([NEXT]);
            expect(sql.exec('SELECT currency, balance, tier FROM wallet').toArray()).toEqual([{ currency: 'gem', balance: 77, tier: 1 }]);
            expect(readLastMigrationError(sql)).toBeNull();
        });
    });
});

describe('DO 遷移定義檢查（只加不刪）', () => {
    const base = (extra: Partial<DoMigration> & { version: number }): DoMigration[] => [
        ...DO_MIGRATIONS,
        { note: 'test-only', statements: [], ...extra } as DoMigration,
    ];

    it('正式遷移清單通過檢查', () => {
        expect(() => validateMigrations(DO_MIGRATIONS)).not.toThrow();
    });

    it('版本要從 1 連續、不可重複', () => {
        expect(() => validateMigrations(base({ version: NEXT + 1, statements: ['SELECT 1'] }))).toThrow(/連續/);
        expect(() => validateMigrations(base({ version: CUR, statements: ['SELECT 1'] }))).toThrow(/重複/);
    });

    it('沒有 statements 也沒有 migrate 的空遷移不行', () => {
        expect(() => validateMigrations(base({ version: NEXT }))).toThrow(/空/);
    });

    it('DROP TABLE／DROP COLUMN／RENAME 必須標明 retires，且停止讀寫的版本要早於這一版（分兩版移除）', () => {
        expect(() => validateMigrations(base({ version: NEXT, statements: ['ALTER TABLE wallet DROP COLUMN updated_at'] }))).toThrow(/retires/);
        expect(() => validateMigrations(base({ version: NEXT, statements: ['DROP TABLE dialogue_quota'] }))).toThrow(/retires/);
        expect(() => validateMigrations(base({ version: NEXT, statements: ['ALTER TABLE wallet RENAME TO purse'] }))).toThrow(/retires/);
        expect(() =>
            validateMigrations(base({ version: NEXT, statements: ['DROP TABLE dialogue_quota'], retires: { what: 'dialogue_quota', stoppedIn: NEXT } })),
        ).toThrow(/早於/);
        expect(() =>
            validateMigrations(base({ version: NEXT, statements: ['DROP TABLE dialogue_quota'], retires: { what: 'dialogue_quota', stoppedIn: CUR } })),
        ).not.toThrow();
        // 刪索引不影響資料，不需要 retires
        expect(() => validateMigrations(base({ version: NEXT, statements: ['DROP INDEX IF EXISTS idx_x'] }))).not.toThrow();
    });

    it('定義不合法時 runDoMigrations 一個版本都不跑', async () => {
        const stub = stubFor('p_mig_invalid');
        await runInDurableObject(stub, async (_obj: PlayerAuthority, state) => {
            const bad: DoMigration[] = [...DO_MIGRATIONS, { version: NEXT, note: 'test-only bad', statements: ['DROP TABLE dialogue_quota'] }];
            expect(() => runDoMigrations(state.storage.sql, tx(state), bad)).toThrow(/retires/);
            expect(readSchemaVersion(state.storage.sql)).toBe(CUR);
            expect(tableNames(state.storage.sql)).toContain('dialogue_quota');
        });
    });
});

describe('遷移測試樣板（每支正式遷移各一個；TC-SRV-DR-03）', () => {
    // ── 樣板：v2（PROG-2-11676 rank_ticket 加欄位）──
    it('v2：用 v1 建出的戰票資料遷移，舊列不變、新欄位為 NULL，再跑一次無動作', async () => {
        const V = 2;
        const stub = stubFor('p_mig_tpl_v2');
        await runInDurableObject(stub, async (_obj: PlayerAuthority, state) => {
            const sql = state.storage.sql;
            // 1. 上一版 schema
            await buildAt(state, V - 1);
            // 2. 用上一版的欄位塞資料
            sql.exec("INSERT INTO wallet (currency, balance, updated_at) VALUES ('gem', 300, 5)");
            sql.exec(
                "INSERT INTO rank_ticket (battle_id, board, seed, config_ver, roster_hash, created_at, expires_at) VALUES ('b1', 'season', 12345, 'cfg-1', 'rh', 10, 20)",
            );
            const walletBefore = sql.exec('SELECT * FROM wallet').toArray();
            // 3. 升到這一版
            const report = runDoMigrations(sql, tx(state), DO_MIGRATIONS, { upTo: V });
            expect(report.applied).toEqual([V]);
            // 4. 檢查
            expect(sql.exec('SELECT * FROM wallet').toArray()).toEqual(walletBefore);
            const t = sql.exec('SELECT battle_id, board, seed, config_ver, roster_hash, created_at, expires_at, used_at, player_id, seed_hex, review FROM rank_ticket').toArray();
            expect(t).toEqual([
                { battle_id: 'b1', board: 'season', seed: 12345, config_ver: 'cfg-1', roster_hash: 'rh', created_at: 10, expires_at: 20, used_at: null, player_id: null, seed_hex: null, review: null },
            ]);
            expect(runDoMigrations(sql, tx(state), DO_MIGRATIONS, { upTo: V }).applied).toEqual([]);
        });
    });

    // ── 樣板：資料轉換型遷移（測試專用的下一版，示範 migrate 回呼）──
    it('資料轉換型遷移：加欄位後用 migrate 回填，舊資料其他欄位不變', async () => {
        const stub = stubFor('p_mig_tpl_transform');
        await runInDurableObject(stub, async (_obj: PlayerAuthority, state) => {
            const sql = state.storage.sql;
            sql.exec("INSERT INTO wallet (currency, balance, updated_at) VALUES ('gem', 120, 1), ('gold', 5000, 2)");
            const next: DoMigration[] = [
                ...DO_MIGRATIONS,
                {
                    version: NEXT,
                    note: 'test-only：wallet 加 is_paid，付費貨幣回填 1',
                    statements: ['ALTER TABLE wallet ADD COLUMN is_paid INTEGER NOT NULL DEFAULT 0'],
                    migrate: (s, ctx) => {
                        s.exec("UPDATE wallet SET is_paid = 1, updated_at = ? WHERE currency = 'gem'", ctx.now);
                    },
                },
            ];
            const report = runDoMigrations(sql, tx(state), next, { now: () => 99 });
            expect(report).toEqual({ from: CUR, to: NEXT, applied: [NEXT] });
            expect(sql.exec('SELECT currency, balance, updated_at, is_paid FROM wallet ORDER BY currency').toArray()).toEqual([
                { currency: 'gem', balance: 120, updated_at: 99, is_paid: 1 },
                { currency: 'gold', balance: 5000, updated_at: 2, is_paid: 0 },
            ]);
            expect(runDoMigrations(sql, tx(state), next).applied).toEqual([]);
        });
    });

    it('每一支正式遷移：用上一版建出的資料遷移後，所有既有表的列不變', async () => {
        const stub = stubFor('p_mig_tpl_all');
        await runInDurableObject(stub, async (_obj: PlayerAuthority, state) => {
            const sql = state.storage.sql;
            for (const m of DO_MIGRATIONS.filter(x => x.version >= 2)) {
                await buildAt(state, m.version - 1);
                sql.exec("INSERT INTO wallet (currency, balance, updated_at) VALUES ('gem', 1, 1)");
                sql.exec("INSERT INTO meta (key, value) VALUES ('player_id', 'p1')");
                const before: Record<string, unknown[]> = {};
                for (const t of tableNames(sql)) if (t !== 'schema_history') before[t] = sql.exec(`SELECT * FROM ${t}`).toArray();
                runDoMigrations(sql, tx(state), DO_MIGRATIONS, { upTo: m.version });
                for (const [t, rows] of Object.entries(before)) {
                    const after = sql.exec(`SELECT * FROM ${t}`).toArray();
                    const projected = after.map(r => Object.fromEntries(Object.keys((rows[0] ?? r) as object).map(k => [k, (r as Record<string, unknown>)[k]])));
                    if (t === 'meta') {
                        expect(after.filter(r => r.key !== 'schema_ver')).toEqual(rows.filter(r => (r as Record<string, unknown>).key !== 'schema_ver'));
                    } else {
                        expect([m.version, t, projected]).toEqual([m.version, t, rows]);
                    }
                }
            }
        });
    });
});
