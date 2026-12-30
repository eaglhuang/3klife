/**
 * PROG-2-11670：伺服器時間差夾制（E705）與內容包 manifest 下行。
 * 規格：SRV-01（doc_spec_1609）第 6、7 章；SRV-06（doc_spec_1614）第 5.5 節。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { CommandBatchResponse, CommandRecord, ManifestResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import { route } from '../src/worker';
import type { Env } from '../src/env';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { DEFAULT_COMMAND_POLICY, judgeBatch, refillCredit, type CommandPolicy } from '../src/commands/BatchJudge';
import { CONTENT_MANIFEST_KV_KEY, diffContentManifest, type ContentCatalog } from '../src/content/ContentManifest';
import { FakeClock, deps, post, uniq } from './helpers';

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 12, 6, 0, 0);

function rec(seq: number, over: Partial<CommandRecord> = {}): CommandRecord {
    return {
        seq, name: 'wallet.earn', args: { currency: 'gold', amount: 100, reason: 'idle' },
        idemKey: `k-${seq}-${Math.random().toString(36).slice(2, 8)}`, configVer: 'cfg-1', ruleVer: RULE_VER, clientTime: NOW, ...over,
    };
}

function policy(over: Partial<CommandPolicy> = {}): CommandPolicy {
    return { ...DEFAULT_COMMAND_POLICY, rateCaps: { gold: 1000 }, ...over };
}

const CATALOG: ContentCatalog = {
    config: { version: 'c2', md5: 'aa', bytes: 10 },
    dialogue: { version: 'd5', md5: 'bb', bytes: 20 },
    strategy: { version: 's1', md5: 'cc', bytes: 30 },
};

describe('時間差夾制（純函式）', () => {
    it('調快手機時鐘拿不到多餘額度：回補只看伺服器時間', () => {
        const p = policy();
        const a = refillCredit({ gold: 0 }, NOW, NOW + HOUR, p);
        expect(a.gold).toBe(1000);
        // 客戶端宣稱過了 10 小時，伺服器只過 1 小時：額度一樣是 1 小時份
        const out = judgeBatch({ commands: [rec(1, { clientTime: NOW + 10 * HOUR, args: { currency: 'gold', amount: 9000, reason: 'idle' } })], ackedSeq: 0, credit: a, policy: policy({ enforce: 'clamp' }), serverNow: NOW + HOUR });
        expect(out.rows[0].clamped).toEqual({ gold: 1000 });
    });

    it('clientTime 超前伺服器時間（超過容許值）記一筆 E705 異常，列出序號', () => {
        const out = judgeBatch({
            commands: [rec(1), rec(2, { clientTime: NOW + 3 * HOUR }), rec(3, { clientTime: NOW + 2 * HOUR })],
            ackedSeq: 0, credit: { gold: 1000 }, policy: policy(), serverNow: NOW,
        });
        const skew = out.anomalies.filter(a => a.code === 'E705');
        expect(skew).toHaveLength(1);
        expect(skew[0].detail).toMatchObject({ seqs: [2, 3], maxAheadMs: 3 * HOUR });
        expect(out.rows[1].reason).toBe('E705');
    });

    it('容許範圍內的時鐘誤差不算異常；沒給 serverNow 不檢查', () => {
        const ok = judgeBatch({ commands: [rec(1, { clientTime: NOW + DEFAULT_COMMAND_POLICY.clockSkewToleranceMs })], ackedSeq: 0, credit: { gold: 1000 }, policy: policy(), serverNow: NOW });
        expect(ok.anomalies).toEqual([]);
        const none = judgeBatch({ commands: [rec(1, { clientTime: NOW + 9 * HOUR })], ackedSeq: 0, credit: { gold: 1000 }, policy: policy() });
        expect(none.anomalies).toEqual([]);
    });
});

describe('內容包清單比對（純函式）', () => {
    it('只回版本不同的包，位址走 CDN', () => {
        const out = diffContentManifest({ config: 'c2', dialogue: 'd4' }, CATALOG, 'https://cdn.test/content/');
        expect(out.latest).toEqual({ config: 'c2', dialogue: 'd5', strategy: 's1' });
        expect(out.downloads).toEqual([
            { kind: 'dialogue', version: 'd5', url: 'https://cdn.test/content/dialogue/d5.json', md5: 'bb', bytes: 20 },
            { kind: 'strategy', version: 's1', url: 'https://cdn.test/content/strategy/s1.json', md5: 'cc', bytes: 30 },
        ]);
    });

    it('全部最新就沒有下載項', () => {
        expect(diffContentManifest({ config: 'c2', dialogue: 'd5', strategy: 's1' }, CATALOG, 'https://cdn.test').downloads).toEqual([]);
    });

    it('版本字串只接受安全字元，避免拼出別的路徑', () => {
        const bad: ContentCatalog = { config: { version: '../x', md5: 'aa', bytes: 1 } };
        expect(diffContentManifest({ config: 'c1' }, bad, 'https://cdn.test').downloads).toEqual([]);
    });
});

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}

function withCdn(): Env {
    return { ...env, CONTENT_CDN_BASE: 'https://cdn.test/content' } as Env;
}

describe('POST /api/v1/content/manifest', () => {
    it('從 KV 版本清單只回有變的包、帶 serverTime，不進 PlayerAuthority', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await env.HOT.put(CONTENT_MANIFEST_KV_KEY, JSON.stringify(CATALOG));
        const res = await route(post('/api/v1/content/manifest', { v: 1, have: { config: 'c1', dialogue: 'd5', strategy: 's1' } }, { authorization: `Bearer ${pair.accessToken}` }), withCdn(), deps(clock));
        expect(res.status).toBe(200);
        const body = (await res.json()) as { ok: boolean; result: ManifestResponse };
        expect(body.ok).toBe(true);
        expect(body.result.serverTime).toBe(clock.now());
        expect(body.result.downloads).toEqual([{ kind: 'config', version: 'c2', url: 'https://cdn.test/content/config/c2.json', md5: 'aa', bytes: 10 }]);
    });

    it('CDN 位址沒設定時回維護中，不由 Worker 直接送內容', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await env.HOT.put(CONTENT_MANIFEST_KV_KEY, JSON.stringify(CATALOG));
        const res = await route(post('/api/v1/content/manifest', { v: 1, have: { config: 'c1' } }, { authorization: `Bearer ${pair.accessToken}` }), { ...env, CONTENT_CDN_BASE: '' } as Env, deps(clock));
        expect(((await res.json()) as { errorCode: string }).errorCode).toBe('E104');
    });

    it('have 格式錯誤回 E001', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const res = await route(post('/api/v1/content/manifest', { v: 1, have: 'x' }, { authorization: `Bearer ${pair.accessToken}` }), withCdn(), deps(clock));
        expect(((await res.json()) as { errorCode: string }).errorCode).toBe('E001');
    });
});

describe('/api/v1/commands 時間差（PlayerAuthority）', () => {
    it('回應帶 serverTime；客戶端時鐘超前寫一筆 E705 到 anomaly_log', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await runInDurableObject(env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId)), async (inst: PlayerAuthority) => {
            inst.clock = clock;
            inst.commandPolicy = policy();
        });
        const res = await route(
            post('/api/v1/commands', { v: 1, reqId: uniq('r'), baseRev: 0, fromSeq: 1, commands: [rec(1, { clientTime: clock.now() + 5 * HOUR })], have: {} }, { authorization: `Bearer ${pair.accessToken}` }),
            env, deps(clock),
        );
        const body = (await res.json()) as CommandBatchResponse;
        expect(body.serverTime).toBe(clock.now());
        const log = await env.DB.prepare('SELECT code FROM anomaly_log WHERE player_id = ?').bind(pair.playerId).all<{ code: string }>();
        expect(log.results.map(r => r.code)).toContain('E705');
    });
});
