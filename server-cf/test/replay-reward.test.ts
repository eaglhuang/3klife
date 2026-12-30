/**
 * PROG-2-12525：伺服器重演抽獎、自己累計保底（使用者 2026-12-20 選「伺服器自己算保底」）。
 * 用 shared 函式模擬誠實的客戶端（同種子、同配表、保底接續）產生命令紀錄，上傳後伺服器應完全對得上；
 * 竄改摘要、拿掉摘要、配表查不到都記 E700；保底由伺服器自己累計，跨批次、排隊重演也照序號接續。
 */
import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { CommandBatchResponse, CommandRecord, SeedBatchResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import { commandResultHash } from '../../assets/scripts/shared/api/CommandResultHash';
import { configVerOf, serverConfigObjectKey, SERVER_CONFIG_BUNDLE_VERSION, type ServerConfigBundle } from '../../assets/scripts/shared/api/ServerConfigBundle';
import { DeterministicRngSession } from '../../assets/scripts/shared/foundation/DeterministicRng';
import { normalizeRewardConfig } from '../../assets/scripts/shared/reward/RewardConfig';
import { rewardRollOutput, rewardRollSeedHex, rollPool } from '../../assets/scripts/shared/reward/RewardRules';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { DEFAULT_COMMAND_POLICY } from '../src/commands/BatchJudge';
import { DEFAULT_REPLAY_POLICY, REPLAYERS } from '../src/commands/ReplayRunner';
import { clearServerConfigCache } from '../src/config/ServerConfig';
import { FakeClock, deps, post, uniq } from './helpers';

const BUNDLE: ServerConfigBundle = {
    v: SERVER_CONFIG_BUNDLE_VERSION,
    reward: normalizeRewardConfig({
        pools: [{
            id: 'POOL_P', tiers: ['R', 'SR'], sources: ['quest'], maxCount: 10,
            entries: [
                { id: 'r1', tier: 'R', weight: 90, effect: { kind: 'currency', id: 'bronze', amount: { min: 1, max: 100 } } },
                { id: 's1', tier: 'SR', weight: 10, effect: { kind: 'currency', id: 'bronze', amount: 1000 } },
            ],
            pity: [{ counterKey: 'p.sr', tier: 'SR', hard: { count: 3, guaranteeTier: 'SR' } }],
            tallies: [{ counterKey: 'p.pulls', creditEvery: 100, spentKey: 'p.exchanged' }],
        }],
        bundles: [],
    }),
};
const VER = configVerOf(BUNDLE);
const POOL = BUNDLE.reward.pools[0];

async function publishConfig(): Promise<void> {
    clearServerConfigCache();
    await env.CONTENT.put(serverConfigObjectKey(VER), JSON.stringify(BUNDLE));
    await env.DB.prepare("INSERT OR IGNORE INTO config_versions (config_ver, manifest_md5, r2_prefix, published_at) VALUES (?, '', ?, 0)").bind(VER, `config/${VER}/`).run();
}

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}

async function seedBatch(clock: FakeClock, pair: TokenPair): Promise<SeedBatchResponse> {
    clock.advance(1_000);
    const res = await route(post('/api/v1/rng/seeds', { v: 1, reqId: uniq('r'), purpose: 'reward' }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return ((await res.json()) as { result: SeedBatchResponse }).result;
}

function stub(pair: TokenPair): DurableObjectStub<PlayerAuthority> {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
}

async function rig(pair: TokenPair, clock: FakeClock, budget = DEFAULT_REPLAY_POLICY.cpuBudgetMs) {
    await runInDurableObject(stub(pair), async (inst: PlayerAuthority) => {
        inst.clock = clock;
        inst.commandPolicy = { ...DEFAULT_COMMAND_POLICY, enforce: 'log' };
        // 抽樣 0：只有必重演的 reward.roll 會被重演
        inst.replayPolicy = { ...DEFAULT_REPLAY_POLICY, sampleRate: 0, cpuBudgetMs: budget };
    });
}

/** 誠實的客戶端：依序抽，保底接續 */
class HonestClient {
    public pity: Record<string, number> = {};
    public seq = 0;
    public constructor(private readonly batch: SeedBatchResponse) {}
    public roll(count: number, over: Partial<CommandRecord> = {}): CommandRecord {
        this.seq += 1;
        const index = this.seq - 1;
        const rolled = rollPool(POOL, count, DeterministicRngSession.restore({ seedHex: rewardRollSeedHex(this.batch.seeds[index]), stepIndex: 0 }), this.pity);
        this.pity = rolled.pity;
        return {
            seq: this.seq, name: 'reward.roll',
            args: { poolId: 'POOL_P', count, grantKey: `g${this.seq}`, source: { kind: 'quest', ref: 'Q1' } },
            idemKey: `k-${this.seq}`, seedRef: { kind: 'issued', batchId: this.batch.batchId, index },
            configVer: VER, ruleVer: RULE_VER, clientTime: 0,
            localResultHash: commandResultHash('reward.roll', rewardRollOutput(POOL, count, rolled)),
            ...over,
        };
    }
}

async function upload(clock: FakeClock, pair: TokenPair, commands: CommandRecord[]): Promise<CommandBatchResponse> {
    clock.advance(1_000);
    const res = await route(
        post('/api/v1/commands', { v: 1, reqId: uniq('r'), baseRev: 0, fromSeq: commands[0].seq, commands, have: {} }, { authorization: `Bearer ${pair.accessToken}` }),
        env, deps(clock),
    );
    return (await res.json()) as CommandBatchResponse;
}

async function mismatches(pair: TokenPair): Promise<Array<Record<string, unknown>>> {
    const r = await env.DB.prepare("SELECT detail_json FROM anomaly_log WHERE player_id = ? AND code = 'E700' ORDER BY id").bind(pair.playerId).all<{ detail_json: string }>();
    return r.results.map(x => JSON.parse(x.detail_json) as Record<string, unknown>);
}

async function serverPity(pair: TokenPair): Promise<Record<string, number>> {
    return runInDurableObject(stub(pair), async (_i, state) => {
        const rows = state.storage.sql.exec<{ counter_key: string; value: number }>('SELECT counter_key, value FROM reward_pity').toArray();
        return Object.fromEntries(rows.map(r => [r.counter_key, r.value]));
    });
}

async function setup() {
    await publishConfig();
    const clock = new FakeClock();
    const pair = await login(clock);
    await rig(pair, clock);
    const client = new HonestClient(await seedBatch(clock, pair));
    return { clock, pair, client };
}

describe('伺服器重演抽獎、累計保底（PROG-2-12525）', () => {
    it('reward.roll 有登錄重演器，而且預設必重演（不抽樣）', () => {
        expect(REPLAYERS['reward.roll']).toBeDefined();
        expect(DEFAULT_REPLAY_POLICY.mustReplay).toContain('reward.roll');
    });

    it('誠實的客戶端：每筆都對得上，伺服器保底等於客戶端保底', async () => {
        const { clock, pair, client } = await setup();
        const res = await upload(clock, pair, [client.roll(2), client.roll(3), client.roll(1)]);
        expect(res).toMatchObject({ ok: true, ackSeq: 3 });
        expect(await mismatches(pair)).toEqual([]);
        expect(await serverPity(pair)).toEqual(client.pity);
    });

    it('保底跨批次接續', async () => {
        const { clock, pair, client } = await setup();
        await upload(clock, pair, [client.roll(4)]);
        await upload(clock, pair, [client.roll(4), client.roll(2)]);
        expect(await mismatches(pair)).toEqual([]);
        expect(await serverPity(pair)).toEqual(client.pity);
    });

    it('竄改摘要：記 E700；伺服器保底照自己算的走，後面誠實的抽獎仍對得上', async () => {
        const { clock, pair, client } = await setup();
        const a = client.roll(2);
        const b = client.roll(2, { localResultHash: 'f'.repeat(64) });
        const c = client.roll(2);
        await upload(clock, pair, [a, b, c]);
        const bad = await mismatches(pair);
        expect(bad.map(d => d.seq)).toEqual([2]);
        expect(await serverPity(pair)).toEqual(client.pity);
    });

    it('拿掉摘要也照樣重演：記 E700，保底不斷', async () => {
        const { clock, pair, client } = await setup();
        const a = client.roll(2, { localResultHash: undefined });
        const b = client.roll(3);
        await upload(clock, pair, [a, b]);
        expect((await mismatches(pair)).map(d => d.seq)).toEqual([1]);
        expect(await serverPity(pair)).toEqual(client.pity);
    });

    it('配表版本查不到：分不出免費或付費池，當 A 級拒收（E105），保底不動', async () => {
        const { clock, pair, client } = await setup();
        await env.CONTENT.delete(serverConfigObjectKey(VER));
        clearServerConfigCache();
        await upload(clock, pair, [client.roll(1)]);
        await runInDurableObject(stub(pair), async (_i, state) => {
            const row = state.storage.sql.exec<{ status: string; reason: string | null }>('SELECT status, reason FROM command_log WHERE seq = 1').one();
            expect(row).toEqual({ status: 'rejected', reason: 'E105' });
        });
        expect(await serverPity(pair)).toEqual({});
    });

    it('配表在但種子查不到（重演不了）：記 E700，serverHash＝invalid', async () => {
        const { clock, pair, client } = await setup();
        await upload(clock, pair, [client.roll(1, { seedRef: undefined })]);
        const bad = await mismatches(pair);
        expect(bad).toHaveLength(1);
        expect(bad[0]).toMatchObject({ seq: 1, serverHash: 'invalid' });
    });

    it('付費池（gems）是 A 級：批次上傳一律拒收，不進重演', async () => {
        const { clock, pair, client } = await setup();
        const paid: ServerConfigBundle = { v: SERVER_CONFIG_BUNDLE_VERSION, reward: normalizeRewardConfig({
            pools: [{ id: 'POOL_P', currency: ['gems'], sources: ['quest'], entries: [{ id: 'c', weight: 1, effect: { kind: 'currency', id: 'bronze', amount: 1 } }] }], bundles: [] }) };
        const paidVer = configVerOf(paid);
        await env.CONTENT.put(serverConfigObjectKey(paidVer), JSON.stringify(paid));
        await env.DB.prepare("INSERT OR IGNORE INTO config_versions (config_ver, manifest_md5, r2_prefix, published_at) VALUES (?, '', ?, 0)").bind(paidVer, `config/${paidVer}/`).run();
        await upload(clock, pair, [client.roll(1, { configVer: paidVer })]);
        await runInDurableObject(stub(pair), async (_i, state) => {
            expect(state.storage.sql.exec<{ status: string }>('SELECT status FROM command_log WHERE seq = 1').one().status).toBe('rejected');
        });
    });

    it('CPU 預算不夠時排隊：新一批排在舊的後面，alarm 跑完後保底仍對得上', async () => {
        const { clock, pair, client } = await setup();
        const per = REPLAYERS['reward.roll'].cpuMs;
        await rig(pair, clock, per * 1.5);
        await upload(clock, pair, [client.roll(2), client.roll(2), client.roll(2)]);
        await upload(clock, pair, [client.roll(2)]);
        for (let i = 0; i < 10 && await runDurableObjectAlarm(stub(pair)); i++) { /* 跑到沒有排隊的重演 */ }
        expect(await mismatches(pair)).toEqual([]);
        expect(await serverPity(pair)).toEqual(client.pity);
    });
});
