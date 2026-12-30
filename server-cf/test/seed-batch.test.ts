/**
 * PROG-2-12472：預發種子批次端點與本機種子驗證。
 * 規格：SRV-01（doc_spec_1609）第 6.1 節、SRV-06 第 5.4 節；測試：TC-SRV-SYNC-15、17（doc_spec_1621）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { CommandBatchResponse, CommandRecord, SeedBatchResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { DEFAULT_SEED_BATCH_COUNT, SEED_BATCH_MAX } from '../../assets/scripts/shared/api/ServerProtocol';
import { deriveLocalSeed } from '../../assets/scripts/shared/api/LocalSeed';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import { commandResultHash } from '../../assets/scripts/shared/api/CommandResultHash';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { DEFAULT_REPLAY_POLICY } from '../src/commands/ReplayRunner';
import { FakeClock, deps, post, uniq } from './helpers';

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}

function stub(pair: TokenPair): DurableObjectStub<PlayerAuthority> {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
}

async function seeds(clock: FakeClock, pair: TokenPair, body: Record<string, unknown>) {
    clock.advance(1_000);
    const res = await route(post('/api/v1/rng/seeds', { v: 1, reqId: uniq('r'), ...body }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return (await res.json()) as { ok: boolean; errorCode?: string; result?: SeedBatchResponse };
}

function earn(seq: number, seedRef: CommandRecord['seedRef']): CommandRecord {
    return {
        seq, name: 'wallet.earn', args: { currency: 'gold', amount: 10, reason: 'task' }, idemKey: uniq(`k${seq}`),
        configVer: 'cfg-1', ruleVer: RULE_VER, clientTime: 0, localResultHash: commandResultHash('wallet.earn', { gold: 10 }), seedRef,
    };
}

async function upload(clock: FakeClock, pair: TokenPair, commands: CommandRecord[]) {
    clock.advance(1_000);
    const res = await route(
        post('/api/v1/commands', { v: 1, reqId: uniq('r'), baseRev: 0, fromSeq: commands[0].seq, commands, have: {} }, { authorization: `Bearer ${pair.accessToken}` }),
        env, deps(clock),
    );
    return (await res.json()) as CommandBatchResponse;
}

async function setup(clock: FakeClock): Promise<TokenPair> {
    const pair = await login(clock);
    await runInDurableObject(stub(pair), async (inst: PlayerAuthority) => {
        inst.clock = clock;
        inst.replayPolicy = { ...DEFAULT_REPLAY_POLICY, sampleRate: 1 };
    });
    return pair;
}

async function e710(pair: TokenPair) {
    const r = await env.DB.prepare("SELECT detail_json FROM anomaly_log WHERE player_id = ? AND code = 'E710' ORDER BY id").bind(pair.playerId).all<{ detail_json: string }>();
    return r.results.map(x => JSON.parse(x.detail_json) as Record<string, unknown>);
}

describe('POST /api/v1/rng/seeds（SRV-06 第 5.4 節）', () => {
    it('預設一批 50 個 uint32 種子，寫入 seed_batch 並綁用途', async () => {
        const clock = new FakeClock();
        const pair = await setup(clock);
        const res = await seeds(clock, pair, { purpose: 'train' });
        expect(res.ok).toBe(true);
        const batch = res.result!;
        expect(DEFAULT_SEED_BATCH_COUNT).toBe(50);
        expect(batch.seeds).toHaveLength(50);
        expect(batch.seeds.every(s => Number.isInteger(s) && s >= 0 && s <= 0xffffffff)).toBe(true);
        expect(batch).toMatchObject({ purpose: 'train', issuedAt: clock.now(), serverTime: clock.now(), usedUpto: -1 });
        await runInDurableObject(stub(pair), async (_i, state) => {
            const row = state.storage.sql.exec<{ purpose: string; seeds_json: string; used_upto: number }>('SELECT purpose, seeds_json, used_upto FROM seed_batch WHERE batch_id = ?', batch.batchId).one();
            expect(row.purpose).toBe('train');
            expect(JSON.parse(row.seeds_json)).toEqual(batch.seeds);
            expect(row.used_upto).toBe(-1);
        });
    });

    it('count、purpose 格式錯誤回 E001', async () => {
        const clock = new FakeClock();
        const pair = await setup(clock);
        for (const body of [{ purpose: 'train', count: 0 }, { purpose: 'train', count: SEED_BATCH_MAX + 1 }, { purpose: 'train', count: 2.5 }, {}, { purpose: 'Bad Purpose!' }]) {
            const res = await seeds(clock, pair, body);
            expect(res, JSON.stringify(body)).toMatchObject({ ok: false, errorCode: 'E001' });
        }
    });

    it('同用途還有沒用完的批次：回同一批與進度，不另發（防止反覆領種子挑結果）；不同用途另發', async () => {
        const clock = new FakeClock();
        const pair = await setup(clock);
        const a = (await seeds(clock, pair, { purpose: 'train', count: 3 })).result!;
        const again = (await seeds(clock, pair, { purpose: 'train', count: 10 })).result!;
        expect(again.batchId).toBe(a.batchId);
        expect(again.seeds).toEqual(a.seeds);
        const other = (await seeds(clock, pair, { purpose: 'quest', count: 3 })).result!;
        expect(other.batchId).not.toBe(a.batchId);
    });

    it('批次用完才發新批', async () => {
        const clock = new FakeClock();
        const pair = await setup(clock);
        const a = (await seeds(clock, pair, { purpose: 'train', count: 2 })).result!;
        await upload(clock, pair, [earn(1, { kind: 'issued', batchId: a.batchId, index: 0 })]);
        const mid = (await seeds(clock, pair, { purpose: 'train', count: 2 })).result!;
        expect(mid).toMatchObject({ batchId: a.batchId, usedUpto: 0 });
        await upload(clock, pair, [earn(2, { kind: 'issued', batchId: a.batchId, index: 1 })]);
        const next = (await seeds(clock, pair, { purpose: 'train', count: 2 })).result!;
        expect(next.batchId).not.toBe(a.batchId);
        expect(next.usedUpto).toBe(-1);
    });
});

describe('本機種子驗證（SRV-01 第 6.1 節第 4 條，TC-SRV-SYNC-17）', () => {
    it('預發種子依序用完後，本機種子＝deriveLocalSeed(最後一個, seq) 不記異常', async () => {
        const clock = new FakeClock();
        const pair = await setup(clock);
        const a = (await seeds(clock, pair, { purpose: 'train', count: 2 })).result!;
        const last = a.seeds[1];
        const res = await upload(clock, pair, [
            earn(1, { kind: 'issued', batchId: a.batchId, index: 0 }),
            earn(2, { kind: 'issued', batchId: a.batchId, index: 1 }),
            earn(3, { kind: 'local', seed: deriveLocalSeed(last, 3) }),
            earn(4, { kind: 'local', seed: deriveLocalSeed(last, 4) }),
        ]);
        expect(res).toMatchObject({ ok: true, ackSeq: 4 });
        expect(await e710(pair)).toEqual([]);
    });

    it('客戶端自填的本機種子回 E710 異常', async () => {
        const clock = new FakeClock();
        const pair = await setup(clock);
        const a = (await seeds(clock, pair, { purpose: 'train', count: 1 })).result!;
        await upload(clock, pair, [
            earn(1, { kind: 'issued', batchId: a.batchId, index: 0 }),
            earn(2, { kind: 'local', seed: (deriveLocalSeed(a.seeds[0], 2) + 1) >>> 0 }),
        ]);
        expect(await e710(pair)).toEqual([expect.objectContaining({ seq: 2, reason: 'local_seed_mismatch' })]);
    });

    it('預發種子還沒用完就改用本機種子：E710', async () => {
        const clock = new FakeClock();
        const pair = await setup(clock);
        const a = (await seeds(clock, pair, { purpose: 'train', count: 3 })).result!;
        await upload(clock, pair, [
            earn(1, { kind: 'issued', batchId: a.batchId, index: 0 }),
            earn(2, { kind: 'local', seed: deriveLocalSeed(a.seeds[2], 2) }),
        ]);
        expect(await e710(pair)).toEqual([expect.objectContaining({ seq: 2, reason: 'issued_seed_available' })]);
    });

    it('從未領過預發種子就用本機種子：E710', async () => {
        const clock = new FakeClock();
        const pair = await setup(clock);
        await upload(clock, pair, [earn(1, { kind: 'local', seed: 12345 })]);
        expect(await e710(pair)).toEqual([expect.objectContaining({ seq: 1, reason: 'no_issued_batch' })]);
    });
});

describe('本機種子帶批號（PROG-2-12480）', () => {
    it('seedRef 帶 batchId 時以該批檢查：其他用途有未用完的批次也不影響', async () => {
        const clock = new FakeClock();
        const pair = await setup(clock);
        const a = (await seeds(clock, pair, { purpose: 'train', count: 1 })).result!;
        await upload(clock, pair, [earn(1, { kind: 'issued', batchId: a.batchId, index: 0 })]);
        await seeds(clock, pair, { purpose: 'quest', count: 3 });
        await upload(clock, pair, [earn(2, { kind: 'local', seed: deriveLocalSeed(a.seeds[0], 2), batchId: a.batchId })]);
        expect(await e710(pair)).toEqual([]);
    });

    it('帶的批號查不到或還沒用完：E710', async () => {
        const clock = new FakeClock();
        const pair = await setup(clock);
        const a = (await seeds(clock, pair, { purpose: 'train', count: 2 })).result!;
        await upload(clock, pair, [
            earn(1, { kind: 'local', seed: 1, batchId: 'sb-none' }),
            earn(2, { kind: 'local', seed: deriveLocalSeed(a.seeds[1], 2), batchId: a.batchId }),
        ]);
        expect((await e710(pair)).map(d => [d.seq, d.reason])).toEqual([[1, 'unknown_batch'], [2, 'issued_seed_available']]);
    });
});
