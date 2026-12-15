/**
 * PROG-2-12293：DO 每日冷備份到 R2（SRV-11 doc_spec_1619 第 3 章、第 9 章第 2 點）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 * - 有變動（存檔快照或付費貨幣帳本有新列）才備份；變動時記下當天日期，alarm 排到下一個 UTC 午夜。
 * - 備份內容：最新一份存檔快照、上次備份後的帳本列、目前餘額；寫到 R2 `backup/do/<日期>/<玩家>.json.gz`。
 * - 冷備份 alarm 不能把重演、排行審核的 5 秒 alarm 往後擠。
 * - 每日 Cron 刪 90 天前的冷備份；帳號刪除清掉這位玩家最近 91 天的冷備份。
 */
import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { DO_BACKUP_DAYS, DO_BACKUP_PREFIX, doBackupKey, doBackupKeysForPlayer, nextUtcMidnight } from '../src/retention/DoBackup';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { purgeDueAccounts } from '../src/auth/AccountDeletion';
import { route, runScheduled } from '../src/worker';
import { FakeClock, deps, post, uniq } from './helpers';

const DAY = 24 * 3_600_000;

async function readGz<T>(key: string): Promise<T> {
    const obj = await env.CONTENT.get(key);
    expect(obj).not.toBeNull();
    return JSON.parse(await new Response(obj!.body.pipeThrough(new DecompressionStream('gzip'))).text()) as T;
}

type Backup = { v: number; playerId: string; day: string; snapshot: { rev: number; body: string } | null; ledger: Array<{ id: number; delta: number }>; wallet: Record<string, number> };

function insertSnapshot(sql: SqlStorage, rev: number, t: number): void {
    sql.exec('INSERT INTO save_snapshot (rev, body, body_hash, bytes, created_at) VALUES (?, ?, ?, ?, ?)', rev, `{"rev":${rev}}`, `h${rev}`, 9, t);
}

function insertLedger(sql: SqlStorage, delta: number, t: number): void {
    sql.exec("INSERT INTO wallet_ledger (currency, delta, balance_after, reason, created_at) VALUES ('gem', ?, ?, 'test', ?)", delta, delta, t);
    sql.exec("INSERT INTO wallet (currency, balance, updated_at) VALUES ('gem', ?, ?) ON CONFLICT(currency) DO UPDATE SET balance = balance + excluded.balance, updated_at = excluded.updated_at", delta, t);
}

describe('DoBackup（純函式與預設值）', () => {
    it('路徑、保留天數、下一個午夜', () => {
        expect(DO_BACKUP_PREFIX).toBe('backup/do/');
        expect(DO_BACKUP_DAYS).toBe(90);
        expect(doBackupKey('2026-12-15', 'p1')).toBe('backup/do/2026-12-15/p1.json.gz');
        expect(nextUtcMidnight(Date.UTC(2026, 11, 15, 8, 0))).toBe(Date.UTC(2026, 11, 16));
        expect(nextUtcMidnight(Date.UTC(2026, 11, 16))).toBe(Date.UTC(2026, 11, 17));
        const keys = doBackupKeysForPlayer('p1', Date.UTC(2026, 11, 15, 8, 0));
        expect(keys).toHaveLength(DO_BACKUP_DAYS + 1);
        expect(keys[0]).toBe('backup/do/2026-12-15/p1.json.gz');
        expect(keys[keys.length - 1]).toBe('backup/do/2026-09-16/p1.json.gz');
    });
});

describe('PlayerAuthority 冷備份', () => {
    it('有變動才備份；只帶上次之後的帳本；沒變動不重複寫', async () => {
        const pid = uniq('p');
        const clock = new FakeClock(Date.UTC(2026, 11, 15, 8, 0));
        const stub = env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pid));
        await runInDurableObject(stub, async (inst: PlayerAuthority, state) => {
            inst.clock = clock;
            const sql = state.storage.sql;
            // 還沒有任何資料 → 不排
            expect(await inst.noteBackupChange()).toBe(false);
            insertSnapshot(sql, 1, clock.t);
            insertLedger(sql, 100, clock.t);
            expect(await inst.noteBackupChange()).toBe(true);
            // 已排過就不再動
            expect(await inst.noteBackupChange()).toBe(false);
            const alarm = await state.storage.getAlarm();
            expect(alarm).not.toBeNull();

            const r1 = await inst.runDailyBackup();
            expect(r1).toEqual({ key: `backup/do/2026-12-15/${pid}.json.gz`, ledgerRows: 1, snapshotRev: 1 });
            expect(await inst.runDailyBackup()).toBeNull();

            clock.advance(DAY);
            insertSnapshot(sql, 2, clock.t);
            insertLedger(sql, -30, clock.t);
            expect(await inst.noteBackupChange()).toBe(true);
            const r2 = await inst.runDailyBackup();
            expect(r2).toEqual({ key: `backup/do/2026-12-16/${pid}.json.gz`, ledgerRows: 1, snapshotRev: 2 });
        });
        const b1 = await readGz<Backup>(`backup/do/2026-12-15/${pid}.json.gz`);
        expect(b1.v).toBe(1);
        expect(b1.playerId).toBe(pid);
        expect(b1.snapshot?.rev).toBe(1);
        expect(b1.ledger.map(r => r.delta)).toEqual([100]);
        expect(b1.wallet).toEqual({ gem: 100 });
        const b2 = await readGz<Backup>(`backup/do/2026-12-16/${pid}.json.gz`);
        expect(b2.snapshot?.rev).toBe(2);
        expect(b2.ledger.map(r => r.delta)).toEqual([-30]);
        expect(b2.wallet).toEqual({ gem: 70 });
    });

    it('alarm 到午夜才寫；重演的 5 秒 alarm 不會被擠到午夜後', async () => {
        const pid = uniq('p');
        const clock = new FakeClock(Date.UTC(2026, 11, 15, 8, 0));
        const stub = env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pid));
        await runInDurableObject(stub, async (inst: PlayerAuthority, state) => {
            inst.clock = clock;
            insertSnapshot(state.storage.sql, 1, clock.t);
            await inst.noteBackupChange();
            const backupAlarm = (await state.storage.getAlarm())!;
            expect(backupAlarm).toBeGreaterThan(Date.now() + 60_000);
            await inst.ensureAlarm(Date.now() + 5_000);
            expect((await state.storage.getAlarm())!).toBeLessThan(backupAlarm);
            await inst.ensureAlarm(Date.now() + 999 * DAY);
            expect((await state.storage.getAlarm())!).toBeLessThan(backupAlarm);
        });
        // 還沒到午夜：alarm 跑了也不寫，並把午夜的 alarm 排回去
        await runDurableObjectAlarm(stub);
        expect((await env.CONTENT.list({ prefix: `backup/do/2026-12-15/${pid}` })).objects).toHaveLength(0);
        await runInDurableObject(stub, async (inst: PlayerAuthority, state) => {
            expect(await state.storage.getAlarm()).not.toBeNull();
            inst.clock = clock;
            clock.t = Date.UTC(2026, 11, 16, 0, 1);
        });
        await runDurableObjectAlarm(stub);
        expect((await env.CONTENT.list({ prefix: `backup/do/2026-12-15/${pid}` })).objects).toHaveLength(1);
    });
});

describe('冷備份清除', () => {
    it('每日 Cron 刪 90 天前的冷備份', async () => {
        const pid = uniq('p');
        const oldKey = doBackupKey('2026-01-01', pid);
        const newKey = doBackupKey('2026-12-14', pid);
        await env.CONTENT.put(oldKey, 'x');
        await env.CONTENT.put(newKey, 'x');
        // 上傳時間是現在：把時鐘推到 91 天後，舊的、新的都滿 90 天；只推 30 天則都留著
        await runScheduled('0 19 * * *', env, { clock: new FakeClock(Date.now() + 30 * DAY) });
        expect(await env.CONTENT.head(oldKey)).not.toBeNull();
        await env.HOT.delete(`retention:r2cursor:${DO_BACKUP_PREFIX}`);
        await runScheduled('0 19 * * *', env, { clock: new FakeClock(Date.now() + 91 * DAY) });
        expect(await env.CONTENT.head(oldKey)).toBeNull();
        expect(await env.CONTENT.head(newKey)).toBeNull();
    });

    it('帳號刪除清掉這位玩家的冷備份，別人的留著', async () => {
        const clock = new FakeClock(Date.now());
        const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
        const pid = ((await res.json()) as { result: TokenPair }).result.playerId;
        const now = clock.t;
        const mine = [doBackupKey(new Date(now).toISOString().slice(0, 10), pid), doBackupKey(new Date(now - 40 * DAY).toISOString().slice(0, 10), pid)];
        const other = doBackupKey(new Date(now).toISOString().slice(0, 10), uniq('other'));
        for (const k of [...mine, other]) await env.CONTENT.put(k, 'x');
        await env.DB.prepare('UPDATE accounts SET deletion_requested_at = ? WHERE player_id = ?').bind(now - 8 * DAY, pid).run();
        await purgeDueAccounts(env, now);
        for (const k of mine) expect(await env.CONTENT.head(k)).toBeNull();
        expect(await env.CONTENT.head(other)).not.toBeNull();
    });
});
