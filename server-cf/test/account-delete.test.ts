/**
 * PROG-2-12291：帳號刪除（SRV-12 doc_spec_1620 第 4 章）。先寫測試再實作（使用者 2026-12-13 規則）。
 * - 申請：已綁定帳號要重新驗證本人；設 deletion_requested_at、撤銷更新權杖。
 * - 冷靜期 7 天：guest／refresh 回 E796；同一裝置呼叫 /auth/restore 取消並拿到新權杖。
 * - 到期：每日 Cron 清 DO、D1 個資、R2 快照；交易改成刪除代號保留；同裝置可重新註冊新帳號。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route, runScheduled } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { DELETION_COOLDOWN_MS, deletionCodeOf } from '../src/auth/AccountDeletion';
import { FakeClock, deps, post, uniq } from './helpers';

interface Res<T = unknown> { ok: boolean; errorCode?: string; result?: T }

async function call<T = unknown>(path: string, body: unknown, clock: FakeClock, headers: Record<string, string> = {}): Promise<Res<T>> {
    const res = await route(post(path, body, { 'cf-connecting-ip': uniq('ip'), ...headers }), env, deps(clock));
    return (await res.json()) as Res<T>;
}

async function guest(clock: FakeClock, deviceId = uniq('dev')): Promise<{ deviceId: string; r: Res<TokenPair> }> {
    return { deviceId, r: await call<TokenPair>('/api/v1/auth/guest', { v: 1, deviceId, platform: 'android', clientVersion: '1' }, clock) };
}

function bearer(pair: TokenPair): Record<string, string> {
    return { authorization: `Bearer ${pair.accessToken}` };
}

async function requestDelete(pair: TokenPair, clock: FakeClock, credential?: string) {
    return call<{ deletionRequestedAt: number; purgeAt: number }>('/api/v1/account/delete', { v: 1, reqId: uniq('r'), ...(credential ? { credential } : {}) }, clock, bearer(pair));
}

describe('帳號刪除：申請與冷靜期', () => {
    it('訪客申請刪除：回刪除時間；之後 refresh 與 guest 都回 E796', async () => {
        const clock = new FakeClock();
        const { deviceId, r } = await guest(clock);
        const pair = r.result!;
        const del = await requestDelete(pair, clock);
        expect(del.ok).toBe(true);
        expect(del.result).toEqual({ deletionRequestedAt: clock.t, purgeAt: clock.t + DELETION_COOLDOWN_MS });
        expect(DELETION_COOLDOWN_MS).toBe(7 * 24 * 3_600_000);

        const refreshed = await call('/api/v1/auth/refresh', { v: 1, refreshToken: pair.refreshToken, deviceId }, clock);
        expect(refreshed.errorCode).toBe('E796');
        expect((await guest(clock, deviceId)).r.errorCode).toBe('E796');
        // 申請刪除不是被盜：不寫 E792 異常
        const anomalies = await env.DB.prepare("SELECT code FROM anomaly_log WHERE player_id = ? AND code = 'E792'").bind(pair.playerId).all();
        expect(anomalies.results).toHaveLength(0);
    });

    it('已綁定帳號要重新驗證本人：沒帶或帶錯憑證回 E791，對的才受理', async () => {
        const clock = new FakeClock();
        const sub = uniq('sub');
        const pair0 = (await guest(clock)).r.result!;
        const linked = await call<TokenPair>('/api/v1/auth/link', { v: 1, provider: 'google', credential: `ok:${sub}`, deviceId: 'x', platform: 'android' }, clock, bearer(pair0));
        const pair = linked.result!;
        expect((await requestDelete(pair, clock)).errorCode).toBe('E791');
        expect((await requestDelete(pair, clock, `ok:${uniq('other')}`)).errorCode).toBe('E791');
        expect((await requestDelete(pair, clock, 'bad')).errorCode).toBe('E791');
        expect((await requestDelete(pair, clock, `ok:${sub}`)).ok).toBe(true);
    });

    it('冷靜期內同一裝置取消：拿到新權杖，guest 恢復正常；沒申請時取消回錯', async () => {
        const clock = new FakeClock();
        const { deviceId, r } = await guest(clock);
        const notPending = await call('/api/v1/auth/restore', { v: 1, deviceId, platform: 'android' }, clock);
        expect(notPending.ok).toBe(false);
        await requestDelete(r.result!, clock);
        clock.advance(3 * 24 * 3_600_000);
        const restored = await call<TokenPair>('/api/v1/auth/restore', { v: 1, deviceId, platform: 'android' }, clock);
        expect(restored.ok).toBe(true);
        expect(restored.result!.playerId).toBe(r.result!.playerId);
        const again = await guest(clock, deviceId);
        expect(again.r.ok).toBe(true);
        expect(again.r.result!.playerId).toBe(r.result!.playerId);
        const row = await env.DB.prepare('SELECT deletion_requested_at FROM accounts WHERE player_id = ?').bind(r.result!.playerId).first<{ deletion_requested_at: number | null }>();
        expect(row!.deletion_requested_at).toBeNull();
    });

    it('冷靜期過了就不能取消（E797）', async () => {
        const clock = new FakeClock();
        const { deviceId, r } = await guest(clock);
        await requestDelete(r.result!, clock);
        clock.advance(DELETION_COOLDOWN_MS + 1);
        expect((await call('/api/v1/auth/restore', { v: 1, deviceId, platform: 'android' }, clock)).errorCode).toBe('E797');
    });
});

describe('帳號刪除：到期清除（每日 Cron）', () => {
    it('清掉 DO、D1 個資與 R2 快照；交易改成刪除代號；同裝置重新註冊是新帳號', async () => {
        const clock = new FakeClock();
        const { deviceId, r } = await guest(clock);
        const pair = r.result!;
        const pid = pair.playerId;
        const stub = env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pid));
        await runInDurableObject(stub, async (_i: PlayerAuthority, state) => {
            state.storage.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('probe', 'x')");
        });
        const now0 = clock.t;
        await env.DB.batch([
            env.DB.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)').bind(pid, 'E700', '{}', now0),
            env.DB.prepare("INSERT INTO leaderboard (season_id, board, player_id, score, battle_id, status, updated_at) VALUES ('s-del', 'kills', ?, 5, 'b', 'public', ?)").bind(pid, now0),
            env.DB.prepare("INSERT INTO leaderboard_snapshot (season_id, board, rank, player_id, score) VALUES ('s-del', 'kills', 1, ?, 5)").bind(pid),
            env.DB.prepare("INSERT INTO purchase_ledger (provider, receipt_id, player_id, product_id, state, created_at, updated_at) VALUES ('google', ?, ?, 'p1', 'granted', ?, ?)").bind(uniq('rc'), pid, now0, now0),
            env.DB.prepare("INSERT INTO orders (order_no, player_id, product_id, amount_twd, status, created_at) VALUES (?, ?, 'p1', 30, 'granted', ?)").bind(uniq('o'), pid, now0),
            env.DB.prepare("INSERT INTO dialogue_index (key_hash, key_json, status, owner_player, created_at, updated_at) VALUES (?, '{}', 'private', ?, ?, ?)").bind(uniq('kh'), pid, now0, now0),
        ]);
        await env.CONTENT.put(`backup/save/${pid}/1.json.gz`, 'x');
        await requestDelete(pair, clock);

        // 冷靜期還沒到：Cron 不動
        clock.advance(DELETION_COOLDOWN_MS - 1000);
        await runScheduled('10 19 * * *', env, { clock, googlePlay: undefined });
        expect(await env.DB.prepare('SELECT player_id FROM accounts WHERE player_id = ?').bind(pid).first()).not.toBeNull();

        clock.advance(2000);
        await runScheduled('10 19 * * *', env, { clock, googlePlay: undefined });
        const code = await deletionCodeOf(pid);
        expect(code.startsWith('deleted:')).toBe(true);
        for (const table of ['accounts', 'devices', 'refresh_tokens', 'anomaly_log', 'leaderboard', 'leaderboard_snapshot', 'purchase_ledger', 'orders']) {
            const left = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE player_id = ?`).bind(pid).first<{ n: number }>();
            expect([table, left!.n]).toEqual([table, 0]);
        }
        const ledger = await env.DB.prepare('SELECT COUNT(*) AS n FROM purchase_ledger WHERE player_id = ?').bind(code).first<{ n: number }>();
        const orders = await env.DB.prepare('SELECT COUNT(*) AS n FROM orders WHERE player_id = ?').bind(code).first<{ n: number }>();
        expect([ledger!.n, orders!.n]).toEqual([1, 1]);
        const proof = await env.DB.prepare("SELECT detail_json FROM anomaly_log WHERE player_id = ? AND code = 'E797'").bind(code).first<{ detail_json: string }>();
        expect(JSON.parse(proof!.detail_json)).toEqual({ kind: 'account-deleted', deletedAt: clock.t });
        expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM dialogue_index WHERE owner_player = ?').bind(pid).first<{ n: number }>()).toEqual({ n: 0 });
        expect(await env.CONTENT.get(`backup/save/${pid}/1.json.gz`)).toBeNull();
        await runInDurableObject(stub, async (_i, state) => {
            // deleteAll 後玩家自己的表全部不在（_cf_ 開頭是平台內部表）
            const tables = state.storage.sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").toArray().map(r => r.name);
            expect(tables.filter(n => !n.startsWith('_cf') && !n.startsWith('sqlite'))).toEqual([]);
        });

        const fresh = await guest(clock, deviceId);
        expect(fresh.r.ok).toBe(true);
        expect(fresh.r.result!.playerId).not.toBe(pid);
    });
});
