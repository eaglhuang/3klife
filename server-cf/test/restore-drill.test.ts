/**
 * PROG-2-12343：還原演練（SRV-11 doc_spec_1619 第 2.1 節、第 3 章、第 3.1 節），只在本機 vitest（Miniflare 模擬）跑。
 * 先寫測試再實作（使用者 2026-12-13 規則）。不連任何遠端、不碰正式資料。
 *
 * 演練一：故意清空一位測試玩家 DO 的 `wallet` 表 → 用 rebuildWallet 依帳本重建 → 餘額等於帳本加總。
 * 演練二：用 runDailyBackup 產生的 R2 冷備份 `backup/do/<日期>/<玩家>.json.gz`，把快照與帳本寫回一個新的 DO → 與原 DO 一致。
 * D1 Time Travel 只能用 wrangler 在 staging 做，步驟寫在規格書附錄，不在這裡跑。
 *
 * Unity 對照：像在編輯器裡故意刪掉 PlayerPrefs 的金幣欄位，再從交易紀錄與雲端存檔把它算回來。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { doBackupKey } from '../src/retention/DoBackup';
import { loadRestorePlan, mergeBackups, readDoBackup, type DoBackupFile } from '../src/ops/RestoreFromBackup';
import { FakeClock, uniq } from './helpers';

const DAY = 24 * 3_600_000;

function stubOf(name: string): DurableObjectStub<PlayerAuthority> {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(name));
}

function insertSnapshot(sql: SqlStorage, rev: number, t: number): void {
    const body = JSON.stringify({ rev, gold: rev * 10 });
    sql.exec('INSERT INTO save_snapshot (rev, body, body_hash, bytes, created_at) VALUES (?, ?, ?, ?, ?)', rev, body, `h${rev}`, body.length, t);
}

function backupFile(over: Partial<DoBackupFile>): DoBackupFile {
    return { v: 1, playerId: 'p1', day: '2026-12-15', createdAt: 0, snapshot: null, ledger: [], wallet: {}, ...over };
}

function ledgerRow(id: number, delta: number, after: number) {
    return { id, currency: 'gems', delta, balance_after: after, reason: 't', ref_kind: 'receipt', ref_id: `r${id}`, created_at: id };
}

describe('mergeBackups（純函式）', () => {
    it('依日期合併：帳本依 id 去重排序、取最大 rev 的快照、預期餘額取最後一天', () => {
        const plan = mergeBackups([
            backupFile({ day: '2026-12-16', snapshot: { rev: 2, body: '{}', body_hash: 'h2', created_at: 2 }, ledger: [ledgerRow(2, -30, 70), ledgerRow(3, 5, 75)], wallet: { gems: 75 } }),
            backupFile({ day: '2026-12-15', snapshot: { rev: 1, body: '{}', body_hash: 'h1', created_at: 1 }, ledger: [ledgerRow(1, 100, 100), ledgerRow(2, -30, 70)], wallet: { gems: 70 } }),
        ]);
        expect(plan.playerId).toBe('p1');
        expect(plan.days).toEqual(['2026-12-15', '2026-12-16']);
        expect(plan.snapshot?.rev).toBe(2);
        expect(plan.ledger.map(r => r.id)).toEqual([1, 2, 3]);
        expect(plan.expectedWallet).toEqual({ gems: 75 });
    });

    it('沒有備份、玩家不同、版本不認得都拒絕', () => {
        expect(() => mergeBackups([])).toThrow();
        expect(() => mergeBackups([backupFile({}), backupFile({ playerId: 'p2', day: '2026-12-16' })])).toThrow();
        expect(() => mergeBackups([backupFile({ v: 99 })])).toThrow();
    });
});

describe('還原演練一：清空 wallet 表後依帳本重建（SRV-11 第 2.1 節）', () => {
    it('餘額被清空 → rebuildWallet 補回 → 餘額等於帳本加總、寫 anomaly_log、解除唯讀', async () => {
        const pid = uniq('drill');
        const clock = new FakeClock(Date.UTC(2026, 11, 16, 3, 0));
        const s = stubOf(pid);
        const started = Date.now();
        await runInDurableObject(s, async (inst: PlayerAuthority, state) => {
            inst.clock = clock;
            await inst.grant({ source: 'google', refKind: 'receipt', refId: uniq('rcpt'), productId: 'gems_test', grant: { gems: 300 } });
            const order = uniq('ord');
            await inst.grant({ source: 'ecpay', refKind: 'order', refId: order, productId: 'gems_test', grant: { gems: 120, coupon: 2 } });
            await inst.reclaim({ source: 'ecpay', refKind: 'order', refId: order, productId: 'gems_test', grant: { gems: 120, coupon: 2 } });
            await inst.grant({ source: 'google', refKind: 'receipt', refId: uniq('rcpt'), productId: 'gems_test', grant: { gems: 45 } });

            const before = await inst.walletInfo();
            expect(before.balance).toEqual(before.ledgerTotals);
            expect(before.ledgerTotals).toEqual({ gems: 345, coupon: 0 });

            // 故意刪除 wallet 表內容（帳本留著）
            state.storage.sql.exec('DELETE FROM wallet');
            expect((await inst.walletInfo()).balance).toEqual({});

            const report = await inst.rebuildWallet();
            expect(report.diff).toEqual({ gems: { before: 0, after: 345 } });
            expect(report.regranted).toEqual([]);
            expect(report.reclaimed).toEqual([]);

            const after = await inst.walletInfo();
            expect(after.balance.gems).toBe(345);
            expect(after.balance.gems).toBe(after.ledgerTotals.gems);
            expect(after.ledgerCount).toBe(before.ledgerCount);
            const maintenance = state.storage.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'maintenance'").toArray()[0]?.value;
            expect(maintenance).toBe('0');
        });
        const row = await env.DB.prepare("SELECT detail_json FROM anomaly_log WHERE player_id = ? AND code = 'wallet_rebuilt'").bind(pid).first<{ detail_json: string }>();
        expect(row).not.toBeNull();
        expect(JSON.parse(row!.detail_json).diff).toEqual({ gems: { before: 0, after: 345 } });
        expect(Date.now() - started).toBeLessThan(10_000);
    });
});

describe('還原演練二：從 R2 冷備份 backup/do/ 還原到新的 DO（SRV-11 第 3 章）', () => {
    it('兩天的冷備份合併寫回新 DO：快照、帳本、餘額與原 DO 一致；非空 DO 拒絕覆寫', async () => {
        const pid = uniq('drill');
        const clock = new FakeClock(Date.UTC(2026, 11, 15, 8, 0));
        const source = stubOf(pid);
        let sourceInfo: Awaited<ReturnType<PlayerAuthority['walletInfo']>> | undefined;
        let sourceSnapshot: { rev: number; body: string } | undefined;
        await runInDurableObject(source, async (inst: PlayerAuthority, state) => {
            inst.clock = clock;
            const sql = state.storage.sql;
            insertSnapshot(sql, 1, clock.t);
            await inst.grant({ source: 'google', refKind: 'receipt', refId: uniq('rcpt'), productId: 'gems_test', grant: { gems: 100 } });
            expect((await inst.runDailyBackup())?.key).toBe(doBackupKey('2026-12-15', pid));

            clock.advance(DAY);
            insertSnapshot(sql, 2, clock.t);
            const order = uniq('ord');
            await inst.grant({ source: 'ecpay', refKind: 'order', refId: order, productId: 'gems_test', grant: { gems: 60 } });
            await inst.reclaim({ source: 'ecpay', refKind: 'order', refId: order, productId: 'gems_test', grant: { gems: 60 } });
            await inst.grant({ source: 'google', refKind: 'receipt', refId: uniq('rcpt'), productId: 'gems_test', grant: { gems: 25 } });
            expect((await inst.runDailyBackup())?.key).toBe(doBackupKey('2026-12-16', pid));

            sourceInfo = await inst.walletInfo();
            sourceSnapshot = sql.exec<{ rev: number; body: string }>('SELECT rev, body FROM save_snapshot ORDER BY rev DESC LIMIT 1').one();
        });
        expect(sourceInfo!.balance).toEqual({ gems: 125 });

        const day1 = await readDoBackup(env.CONTENT, doBackupKey('2026-12-15', pid));
        expect(day1?.playerId).toBe(pid);
        expect(await readDoBackup(env.CONTENT, doBackupKey('2026-12-14', pid))).toBeNull();

        const plan = await loadRestorePlan(env.CONTENT, pid, clock.t);
        expect(plan.days).toEqual(['2026-12-15', '2026-12-16']);
        expect(plan.ledger).toHaveLength(sourceInfo!.ledgerCount);
        expect(plan.expectedWallet).toEqual(sourceInfo!.balance);

        const target = stubOf(uniq('restore'));
        await runInDurableObject(target, async (inst: PlayerAuthority, state) => {
            inst.clock = clock;
            const report = await inst.restoreFromBackup(plan);
            expect(report.matches).toBe(true);
            expect(report.ledgerRows).toBe(sourceInfo!.ledgerCount);
            expect(report.snapshotRev).toBe(2);
            expect(report.wallet).toEqual(sourceInfo!.balance);

            const info = await inst.walletInfo();
            expect(info.balance).toEqual(sourceInfo!.balance);
            expect(info.ledgerTotals).toEqual(sourceInfo!.ledgerTotals);
            expect(info.ledgerCount).toBe(sourceInfo!.ledgerCount);
            const snap = state.storage.sql.exec<{ rev: number; body: string }>('SELECT rev, body FROM save_snapshot ORDER BY rev DESC LIMIT 1').one();
            expect(snap).toEqual(sourceSnapshot);
            // 還原後新的帳本列 id 接在後面，不撞號
            await inst.grant({ source: 'google', refKind: 'receipt', refId: uniq('rcpt'), productId: 'gems_test', grant: { gems: 1 } });
            expect((await inst.walletInfo()).balance.gems).toBe(126);
            const maintenance = state.storage.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'maintenance'").toArray()[0]?.value;
            expect(maintenance).toBe('0');

            // 已有資料的 DO 不准覆寫
            await expect(inst.restoreFromBackup(plan)).rejects.toThrow();
        });
    });

    it('找不到任何冷備份時 loadRestorePlan 拒絕', async () => {
        await expect(loadRestorePlan(env.CONTENT, uniq('nobody'), Date.UTC(2026, 11, 16))).rejects.toThrow();
    });
});
