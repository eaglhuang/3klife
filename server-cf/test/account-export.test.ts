/**
 * PROG-2-12340：玩家資料匯出（SRV-12 doc_spec_1620 第 5 章）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 * - POST /api/v1/account/export：產生 JSON 放 R2 `export/<玩家>/<代碼>.json.gz`，回一次性下載連結（24 小時）。
 * - 內容：帳號、裝置、交易（D1）；存檔快照、命令紀錄、錢包與帳本、轉蛋、個人台詞、記憶標籤（DO）。不含 refresh token 等憑證。
 * - 每位玩家每 30 天一次，太早回 E008 與可再要求的時間。
 * - GET /api/v1/account/export/download?t=：只能下載一次，過了 24 小時或代碼錯回 404。
 * - 每日 Cron 刪滿 1 天的匯出檔；帳號刪除一併刪。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { EXPORT_COOLDOWN_MS, EXPORT_LINK_TTL_MS, EXPORT_PREFIX, exportDownloadPath } from '../src/auth/AccountExport';
import { purgeDueAccounts } from '../src/auth/AccountDeletion';
import { route, runScheduled } from '../src/worker';
import { FakeClock, deps, post, uniq } from './helpers';

const DAY = 24 * 3_600_000;
type Res<T> = { ok: boolean; errorCode?: string; result?: T; detail?: { notBefore: number; retryAfterMs: number } };
type ExportResult = { downloadPath: string; expiresAt: number; nextAllowedAt: number };

/** 登入，並讓這位玩家的 DO 用同一個測試時鐘 */
async function guest(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    const pair = ((await res.json()) as { result: TokenPair }).result;
    await runInDurableObject(env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId)), async (inst: PlayerAuthority) => {
        inst.clock = clock;
    });
    return pair;
}

async function requestExport(pair: TokenPair, clock: FakeClock): Promise<Res<ExportResult>> {
    const res = await route(post('/api/v1/account/export', { v: 1, reqId: uniq('r') }, { 'cf-connecting-ip': uniq('ip'), authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return (await res.json()) as Res<ExportResult>;
}

function download(path: string, clock: FakeClock): Promise<Response> {
    return route(new Request(`https://api.test${path}`, { method: 'GET', headers: { 'cf-connecting-ip': uniq('ip') } }), env, deps(clock));
}

async function seed(pair: TokenPair, clock: FakeClock): Promise<void> {
    const stub = env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
    await runInDurableObject(stub, async (_inst: PlayerAuthority, state) => {
        const sql = state.storage.sql;
        sql.exec('INSERT INTO save_snapshot (rev, body, body_hash, bytes, created_at) VALUES (1, ?, ?, 9, ?)', '{"lv":3}', 'h1', clock.t);
        sql.exec("INSERT INTO wallet_ledger (currency, delta, balance_after, reason, created_at) VALUES ('gem', 50, 50, 'test', ?)", clock.t);
        sql.exec("INSERT INTO wallet (currency, balance, updated_at) VALUES ('gem', 50, ?)", clock.t);
        sql.exec("INSERT INTO personal_dialogue (key_hash, lines_json, created_at) VALUES ('k1', '[\"嗨\"]', ?)", clock.t);
        sql.exec("INSERT INTO command_log (seq, name, args_json, idem_key, config_ver, rule_ver, client_time, server_time, status) VALUES (1, 'wallet.earn', '{}', 'i1', 'c', 1, ?, ?, 'logged')", clock.t, clock.t);
    });
    await env.DB.prepare("INSERT INTO purchase_ledger (provider, receipt_id, player_id, product_id, state, created_at, updated_at) VALUES ('google', ?, ?, 'gem_60', 'granted', ?, ?)")
        .bind(uniq('rc'), pair.playerId, clock.t, clock.t).run();
}

describe('AccountExport（預設值）', () => {
    it('冷卻 30 天、連結 24 小時、路徑', () => {
        expect(EXPORT_COOLDOWN_MS).toBe(30 * DAY);
        expect(EXPORT_LINK_TTL_MS).toBe(DAY);
        expect(EXPORT_PREFIX).toBe('export/');
        expect(exportDownloadPath('abc')).toBe('/api/v1/account/export/download?t=abc');
    });
});

describe('玩家資料匯出', () => {
    it('匯出內容齊全、不含憑證；連結只能用一次', async () => {
        const clock = new FakeClock(Date.now());
        const pair = await guest(clock);
        await seed(pair, clock);
        const r = await requestExport(pair, clock);
        expect(r.ok).toBe(true);
        expect(r.result!.expiresAt).toBe(clock.t + DAY);
        expect(r.result!.nextAllowedAt).toBe(clock.t + 30 * DAY);

        const res = await download(r.result!.downloadPath, clock);
        expect(res.status).toBe(200);
        expect(res.headers.get('content-disposition')).toContain('attachment');
        const text = await res.text();
        expect(text).not.toContain(pair.refreshToken);
        expect(text).not.toContain('token_hash');
        const data = JSON.parse(text) as Record<string, any>;
        expect(data.playerId).toBe(pair.playerId);
        expect(data.exportedAt).toBe(clock.t);
        expect(data.account.player_id).toBe(pair.playerId);
        expect(data.devices).toHaveLength(1);
        expect(data.purchases).toHaveLength(1);
        expect(data.save.snapshot.body).toBe('{"lv":3}');
        expect(data.save.commands).toHaveLength(1);
        expect(data.wallet.balance).toEqual({ gem: 50 });
        expect(data.wallet.ledger).toHaveLength(1);
        expect(data.dialogue.personal).toHaveLength(1);
        expect(data).toHaveProperty('gacha');
        expect(data).toHaveProperty('memoryTags');

        // 一次性
        expect((await download(r.result!.downloadPath, clock)).status).toBe(404);
        expect((await download('/api/v1/account/export/download?t=nope', clock)).status).toBe(404);
    });

    it('30 天內再要求回 E008；滿 30 天可以', async () => {
        const clock = new FakeClock(Date.now());
        const pair = await guest(clock);
        expect((await requestExport(pair, clock)).ok).toBe(true);
        const again = await requestExport(pair, clock);
        expect(again.ok).toBe(false);
        expect(again.errorCode).toBe('E008');
        expect(again.detail?.notBefore).toBe(clock.t + 30 * DAY);
        // 把上次匯出時間往前推到 30 天又 1 毫秒前（權杖 15 分鐘就過期，不推時鐘）
        const stub = env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
        await runInDurableObject(stub, async (_inst: PlayerAuthority, state) => {
            state.storage.sql.exec("UPDATE meta SET value = ? WHERE key = 'export_at'", String(clock.t - 30 * DAY - 1));
        });
        expect((await requestExport(pair, clock)).ok).toBe(true);
    });

    it('連結 24 小時後失效', async () => {
        const clock = new FakeClock(Date.now());
        const pair = await guest(clock);
        const r = await requestExport(pair, clock);
        clock.advance(DAY + 1);
        expect((await download(r.result!.downloadPath, clock)).status).toBe(404);
    });
});

describe('匯出檔清除', () => {
    it('每日 Cron 刪滿 1 天的匯出檔', async () => {
        const key = `${EXPORT_PREFIX}${uniq('p')}/x.json.gz`;
        await env.CONTENT.put(key, 'x');
        await env.HOT.delete(`retention:r2cursor:${EXPORT_PREFIX}`);
        await runScheduled('0 19 * * *', env, { clock: new FakeClock(Date.now() + 2 * DAY) });
        expect(await env.CONTENT.head(key)).toBeNull();
    });

    it('帳號刪除一併刪匯出檔', async () => {
        const clock = new FakeClock(Date.now());
        const pair = await guest(clock);
        const key = `${EXPORT_PREFIX}${pair.playerId}/x.json.gz`;
        await env.CONTENT.put(key, 'x');
        await env.DB.prepare('UPDATE accounts SET deletion_requested_at = ? WHERE player_id = ?').bind(clock.t - 8 * DAY, pair.playerId).run();
        await purgeDueAccounts(env, clock.t);
        expect(await env.CONTENT.head(key)).toBeNull();
    });
});
