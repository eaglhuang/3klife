/**
 * PROG-2-12290：配表版本保留與 E703 判定。
 * 規格：SRV-01（doc_spec_1609）第 3、9 章（E703 不重演、只套上限）；資料表 config_versions（doc_spec_1615 第 3.7 節）；
 * 保留政策 Q-SRV-10 建議值（最近 3 版或 30 天取較長）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { CommandBatchResponse, CommandRecord, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import { commandResultHash } from '../../assets/scripts/shared/api/CommandResultHash';
import { route, runScheduled } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { DEFAULT_COMMAND_POLICY, judgeBatch } from '../src/commands/BatchJudge';
import { DEFAULT_REPLAY_POLICY } from '../src/commands/ReplayRunner';
import { DEFAULT_CONFIG_RETENTION, decideConfigVer, versionsToRetire, type ConfigVersionRow } from '../src/commands/ConfigVersions';
import { FakeClock, deps, post, uniq } from './helpers';

const DAY = 24 * 3_600_000;

function row(ver: string, publishedAt: number, retiredAt: number | null = null): ConfigVersionRow {
    return { config_ver: ver, published_at: publishedAt, retired_at: retiredAt };
}

function rec(seq: number, configVer: string): CommandRecord {
    return {
        seq, name: 'wallet.earn', args: { currency: 'gold', amount: 10, reason: 't' }, idemKey: `k-${seq}-${Math.random().toString(36).slice(2, 8)}`,
        configVer, ruleVer: RULE_VER, clientTime: 0, localResultHash: commandResultHash('wallet.earn', { gold: 10 }),
    };
}

describe('ConfigVersions（純函式）', () => {
    it('預設保留政策：最近 3 版或 30 天取較長（Q-SRV-10 建議值）', () => {
        expect(DEFAULT_CONFIG_RETENTION).toEqual({ keepLatest: 3, keepDays: 30 });
    });

    it('判定：已發布未退役 ok；已退役或沒發布過 expired；表是空的就不檢查', () => {
        const rows = [row('c1', 0, 5), row('c2', 10)];
        expect(decideConfigVer('c2', rows)).toBe('ok');
        expect(decideConfigVer('c1', rows)).toBe('expired');
        expect(decideConfigVer('c9', rows)).toBe('expired');
        expect(decideConfigVer('c9', [])).toBe('unchecked');
    });

    it('退役：保留最新 3 版，30 天內發布的也保留，其餘退役；已退役的不重複', () => {
        const now = 100 * DAY;
        const rows = [
            row('old1', 10 * DAY), row('old2', 20 * DAY), row('gone', 5 * DAY, 50 * DAY),
            row('m1', 75 * DAY), row('n1', 90 * DAY), row('n2', 95 * DAY), row('n3', 99 * DAY),
        ];
        // 最新 3 版：n3、n2、n1；30 天內（≥ 70 天）：m1 也保留
        expect(versionsToRetire(rows, now, DEFAULT_CONFIG_RETENTION).sort()).toEqual(['old1', 'old2']);
    });

    it('版本少於 3 版時一律不退役，即使很舊', () => {
        expect(versionsToRetire([row('a', 0), row('b', DAY)], 400 * DAY, DEFAULT_CONFIG_RETENTION)).toEqual([]);
    });

    it('批次裁決：過期版本的命令標 E703（照收、套上限）', () => {
        const status = (v: string) => decideConfigVer(v, [row('cfg-new', 0)]);
        const out = judgeBatch({ commands: [rec(1, 'cfg-old'), rec(2, 'cfg-new')], ackedSeq: 0, credit: {}, policy: { ...DEFAULT_COMMAND_POLICY }, configStatus: status });
        expect(out.rows.map(r => [r.seq, r.status, r.reason])).toEqual([[1, 'logged', 'E703'], [2, 'logged', undefined]]);
        expect(out.ackSeq).toBe(2);
    });
});

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}

function stub(pair: TokenPair): DurableObjectStub<PlayerAuthority> {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
}

async function publish(ver: string, publishedAt: number, retiredAt: number | null = null): Promise<void> {
    await env.DB.prepare('INSERT OR REPLACE INTO config_versions (config_ver, manifest_md5, r2_prefix, published_at, retired_at) VALUES (?, ?, ?, ?, ?)')
        .bind(ver, 'md5', `config/${ver}/`, publishedAt, retiredAt).run();
}

describe('PlayerAuthority 與 Cron', () => {
    it('過期版本的命令寫 command_log reason E703，且不重演', async () => {
        await env.DB.prepare('DELETE FROM config_versions').run();
        await publish('cfg-live', 0);
        const clock = new FakeClock();
        const pair = await login(clock);
        await runInDurableObject(stub(pair), async (inst: PlayerAuthority) => {
            inst.clock = clock;
            inst.replayPolicy = { ...DEFAULT_REPLAY_POLICY, sampleRate: 1 };
        });
        const bad = { ...rec(1, 'cfg-dead'), localResultHash: 'f'.repeat(64) };
        const res = await route(
            post('/api/v1/commands', { v: 1, reqId: uniq('r'), baseRev: 0, fromSeq: 1, commands: [bad, rec(2, 'cfg-live')], have: {} }, { authorization: `Bearer ${pair.accessToken}` }),
            env, deps(clock),
        );
        expect((await res.json()) as CommandBatchResponse).toMatchObject({ ok: true, ackSeq: 2 });
        await runInDurableObject(stub(pair), async (_i, state) => {
            const rows = state.storage.sql.exec<{ seq: number; reason: string | null }>('SELECT seq, reason FROM command_log ORDER BY seq').toArray();
            expect(rows.map(r => [r.seq, r.reason])).toEqual([[1, 'E703'], [2, null]]);
        });
        // 第 1 筆摘要是錯的，但過期版本不重演，所以沒有 E700
        const log = await env.DB.prepare("SELECT code FROM anomaly_log WHERE player_id = ? AND code = 'E700'").bind(pair.playerId).all();
        expect(log.results).toHaveLength(0);
        await env.DB.prepare('DELETE FROM config_versions').run();
    });

    it('每日 Cron 退役超出保留範圍的版本', async () => {
        await env.DB.prepare('DELETE FROM config_versions').run();
        const now = 200 * DAY;
        for (const [v, d] of [['v1', 10], ['v2', 20], ['v3', 150], ['v4', 160], ['v5', 199]] as const) await publish(v, d * DAY);
        const clock = new FakeClock();
        clock.t = now;
        await runScheduled('10 19 * * *', env, { clock, googlePlay: undefined });
        const r = await env.DB.prepare('SELECT config_ver, retired_at FROM config_versions ORDER BY config_ver').all<{ config_ver: string; retired_at: number | null }>();
        expect(r.results.map(x => [x.config_ver, x.retired_at])).toEqual([['v1', now], ['v2', now], ['v3', null], ['v4', null], ['v5', null]]);
        await env.DB.prepare('DELETE FROM config_versions').run();
    });
});
