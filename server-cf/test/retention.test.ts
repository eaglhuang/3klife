/**
 * PROG-2-12292：資料保存期限到期清除（SRV-12 doc_spec_1620 第 3 章；SRV-07 Q-SRV-70）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 * - command_log：保留 90 天內或最近 5000 筆（取較多者），更舊的壓縮封存到 R2 `archive/cmd/<玩家>/`；待重演的不動。
 * - anomaly_log：180 天前的刪除；帳號刪除證明（player_id 以 deleted: 開頭）保留。
 * - R2：`backup/save/`、`archive/cmd/` 上傳超過 1 年的刪除。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route, runScheduled } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { DEFAULT_RETENTION, commandArchiveCutoff, purgeOldAnomalies, sweepR2 } from '../src/retention/Retention';
import { FakeClock, deps, post, uniq } from './helpers';

const DAY = 24 * 3_600_000;

describe('Retention（純函式與預設值）', () => {
    it('預設值照 SRV-12 第 3 章', () => {
        expect(DEFAULT_RETENTION).toEqual({ commandKeepRows: 5000, commandKeepDays: 90, anomalyDays: 180, archiveDays: 365 });
    });

    it('封存分界：超過最近 N 筆「而且」超過 90 天的才封存', () => {
        // 最新 seq 100、保留 10 筆 → 90 以前可封存；90 天前最後一筆是 50 → 取較小者 50
        expect(commandArchiveCutoff(100, 50, 10)).toBe(50);
        // 90 天前的有 95 筆，但最近 10 筆要留 → 90
        expect(commandArchiveCutoff(100, 95, 10)).toBe(90);
        // 沒有超過 90 天的 → 不封存
        expect(commandArchiveCutoff(100, 0, 10)).toBe(0);
        // 總筆數不到保留數 → 不封存
        expect(commandArchiveCutoff(8, 8, 10)).toBe(0);
    });
});

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}

describe('command_log 封存（PlayerAuthority）', () => {
    it('舊的封存到 R2 並從 DO 刪掉；最近的與待重演的留著；再跑一次不重複封存', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const stub = env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
        const now = clock.t;
        await runInDurableObject(stub, async (inst: PlayerAuthority, state) => {
            const sql = state.storage.sql;
            for (let seq = 1; seq <= 30; seq++) {
                // 1～20 是 100 天前，21～30 是昨天；第 5 筆還在等重演
                const t = seq <= 20 ? now - 100 * DAY : now - DAY;
                sql.exec(
                    "INSERT INTO command_log (seq, name, args_json, idem_key, config_ver, rule_ver, client_time, server_time, status) VALUES (?, 'wallet.earn', '{}', ?, 'c', 1, ?, ?, ?)",
                    seq, `k${seq}`, t, t, seq === 5 ? 'pending_replay' : 'logged',
                );
            }
            const r1 = await inst.trimCommandLog(now, { ...DEFAULT_RETENTION, commandKeepRows: 15 });
            // 最近 15 筆＝16～30；90 天前的是 1～20 → 封存 1～15，第 5 筆待重演跳過
            expect(r1).toEqual({ archived: 14, fromSeq: 1, toSeq: 15 });
            const left = sql.exec<{ seq: number }>('SELECT seq FROM command_log ORDER BY seq').toArray().map(r => r.seq);
            expect(left).toEqual([5, ...Array.from({ length: 15 }, (_, i) => i + 16)]);
            expect(await inst.trimCommandLog(now, { ...DEFAULT_RETENTION, commandKeepRows: 15 })).toEqual({ archived: 0 });
        });
        const list = await env.CONTENT.list({ prefix: `archive/cmd/${pair.playerId}/` });
        expect(list.objects.map(o => o.key)).toEqual([`archive/cmd/${pair.playerId}/1-15.json.gz`]);
        const obj = await env.CONTENT.get(list.objects[0].key);
        const text = await new Response(obj!.body.pipeThrough(new DecompressionStream('gzip'))).text();
        const rows = JSON.parse(text) as Array<{ seq: number }>;
        expect(rows.map(r => r.seq)).toEqual([1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    });
});

describe('每日 Cron 清除', () => {
    it('anomaly_log 180 天前刪除，刪除證明保留', async () => {
        const now = 1000 * DAY;
        const pid = uniq('p');
        await env.DB.batch([
            env.DB.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)').bind(pid, 'E700', '{}', now - 181 * DAY),
            env.DB.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)').bind(pid, 'E700', '{}', now - 179 * DAY),
            env.DB.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)').bind('deleted:abc', 'E797', '{}', now - 400 * DAY),
        ]);
        expect(await purgeOldAnomalies(env.DB, now)).toBeGreaterThanOrEqual(1);
        const left = await env.DB.prepare('SELECT player_id, created_at FROM anomaly_log WHERE player_id IN (?, ?) ORDER BY created_at').bind(pid, 'deleted:abc').all<{ player_id: string; created_at: number }>();
        expect(left.results.map(r => [r.player_id, r.created_at])).toEqual([['deleted:abc', now - 400 * DAY], [pid, now - 179 * DAY]]);
    });

    it('R2 掃描：上傳滿一年才刪；只掃指定前綴；續掃位置存在 KV', async () => {
        const pid = uniq('p');
        await env.CONTENT.put(`backup/save/${pid}/1.json.gz`, 'a');
        await env.CONTENT.put(`backup/save/${pid}/2.json.gz`, 'b');
        await env.CONTENT.put(`content/${pid}.bin`, 'keep');
        const uploaded = (await env.CONTENT.head(`backup/save/${pid}/1.json.gz`))!.uploaded.getTime();
        const prefix = `backup/save/${pid}/`;
        expect(await sweepR2(env.CONTENT, env.HOT, prefix, uploaded + 364 * DAY, 365)).toBe(0);
        expect(await env.CONTENT.head(`backup/save/${pid}/1.json.gz`)).not.toBeNull();
        // 每次最多看 1 個：第一次刪 1 個並記住位置，第二次接著刪下一個
        expect(await sweepR2(env.CONTENT, env.HOT, prefix, uploaded + 366 * DAY, 365, 1)).toBe(1);
        expect(await sweepR2(env.CONTENT, env.HOT, prefix, uploaded + 366 * DAY, 365, 1)).toBe(1);
        expect((await env.CONTENT.list({ prefix })).objects).toHaveLength(0);
        expect(await env.CONTENT.head(`content/${pid}.bin`)).not.toBeNull();
    });

    it('runScheduled 每日任務會跑 anomaly 清除', async () => {
        const clock = new FakeClock();
        const pid = uniq('p');
        await env.DB.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)').bind(pid, 'E700', '{}', clock.t - 200 * DAY).run();
        await runScheduled('10 19 * * *', env, { clock, googlePlay: undefined });
        const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM anomaly_log WHERE player_id = ?').bind(pid).first<{ n: number }>();
        expect(left!.n).toBe(0);
    });
});
