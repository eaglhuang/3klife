/**
 * PROG-2-11669（M3）：/commands 的伺服器重演與 localResultHash 比對。
 * 規格：SRV-01（doc_spec_1609）第 4、4.1、4.2、4.3、6.1、9 章。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { CommandBatchResponse, CommandRecord, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import { commandResultHash } from '../../assets/scripts/shared/api/CommandResultHash';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { DEFAULT_COMMAND_POLICY, judgeBatch, type CommandPolicy } from '../src/commands/BatchJudge';
import { DEFAULT_REPLAY_POLICY, REPLAYERS, runReplays, selectForReplay, type ReplayPolicy } from '../src/commands/ReplayRunner';
import { FakeClock, deps, post, uniq } from './helpers';

const DAY = 24 * 3_600_000;

function earn(seq: number, amount = 100, over: Partial<CommandRecord> = {}): CommandRecord {
    return {
        seq,
        name: 'wallet.earn',
        args: { currency: 'gold', amount, reason: 'task' },
        idemKey: `k-${seq}-${Math.random().toString(36).slice(2, 8)}`,
        configVer: 'cfg-1',
        ruleVer: RULE_VER,
        clientTime: 0,
        localResultHash: commandResultHash('wallet.earn', { gold: amount }),
        ...over,
    };
}

const cmdPolicy = (over: Partial<CommandPolicy> = {}): CommandPolicy => ({ ...DEFAULT_COMMAND_POLICY, ...over });
const allReplay = (over: Partial<ReplayPolicy> = {}): ReplayPolicy => ({ ...DEFAULT_REPLAY_POLICY, sampleRate: 1, ...over });

describe('ReplayRunner（純函式）', () => {
    it('預設政策：抽樣 2%、單次預算 6 毫秒、不一致後全量 24 小時（SRV-01 第 4.1 節）', () => {
        expect(DEFAULT_REPLAY_POLICY).toMatchObject({ sampleRate: 0.02, cpuBudgetMs: 6, fullReplayMs: DAY });
    });

    it('選樣：只選有 localResultHash、有重演器、在第一筆截斷或拒絕之前的命令', () => {
        const judged = judgeBatch({
            commands: [earn(1), earn(2, 100, { localResultHash: undefined }), earn(3, 100, { name: 'item.grant', args: { itemId: 'a', qty: 1 } }), earn(4, 900), earn(5)],
            ackedSeq: 0, credit: { gold: 1000 }, policy: cmdPolicy({ enforce: 'clamp', rateCaps: { gold: 1000 } }),
        });
        // 第 4 筆超上限被截斷（breakSeq＝4），第 5 筆在連鎖內（第 4.3 節）
        const picked = selectForReplay(judged.rows, { policy: allReplay(), full: false, random: () => 0 });
        expect(picked.map(r => r.seq)).toEqual([1]);
    });

    it('選樣：抽樣比例、必重演清單、全量模式', () => {
        const judged = judgeBatch({ commands: [earn(1), earn(2), earn(3)], ackedSeq: 0, credit: {}, policy: cmdPolicy() });
        const none = selectForReplay(judged.rows, { policy: { ...DEFAULT_REPLAY_POLICY, sampleRate: 0.02 }, full: false, random: () => 0.5 });
        expect(none).toEqual([]);
        const must = selectForReplay(judged.rows, { policy: { ...DEFAULT_REPLAY_POLICY, mustReplay: ['wallet.earn'] }, full: false, random: () => 0.5 });
        expect(must.map(r => r.seq)).toEqual([1, 2, 3]);
        const full = selectForReplay(judged.rows, { policy: DEFAULT_REPLAY_POLICY, full: true, random: () => 0.5 });
        expect(full.map(r => r.seq)).toEqual([1, 2, 3]);
    });

    it('ruleVer／configVer 超出保留範圍的命令不重演（E707、E703）', () => {
        const judged = judgeBatch({ commands: [earn(1, 100, { ruleVer: 0 })], ackedSeq: 0, credit: {}, policy: cmdPolicy() });
        expect(judged.rows[0].reason).toBe('E707');
        expect(selectForReplay(judged.rows, { policy: allReplay(), full: false, random: () => 0 })).toEqual([]);
    });

    it('重演一致回 match；不一致回 mismatch 並帶兩邊摘要', () => {
        const ok = earn(1, 100);
        const bad = earn(2, 100, { localResultHash: commandResultHash('wallet.earn', { gold: 999 }) });
        const out = runReplays([{ record: ok }, { record: bad }], 6, REPLAYERS);
        expect(out.pending).toEqual([]);
        expect(out.verdicts[0]).toMatchObject({ seq: 1, match: true });
        expect(out.verdicts[1]).toMatchObject({ seq: 2, match: false, localHash: bad.localResultHash, serverHash: commandResultHash('wallet.earn', { gold: 100 }) });
    });

    it('CPU 預算用完就停，剩下的留到 alarm（pending_replay）', () => {
        const items = Array.from({ length: 10 }, (_, i) => ({ record: earn(i + 1) }));
        const per = REPLAYERS['wallet.earn'].cpuMs;
        const out = runReplays(items, per * 3, REPLAYERS);
        expect(out.verdicts).toHaveLength(3);
        expect(out.pending).toEqual([4, 5, 6, 7, 8, 9, 10]);
    });

    it('一批 200 筆全量重演的 CPU 紀錄', () => {
        const items = Array.from({ length: 200 }, (_, i) => ({ record: earn(i + 1, 1) }));
        const t0 = performance.now();
        for (let i = 0; i < 10; i++) runReplays(items, 1e9, REPLAYERS);
        const per = (performance.now() - t0) / 10;
        console.log(`[PROG-2-11669] runReplays 200 筆平均 ${per.toFixed(3)} ms（Workers 計時精度有限，僅供參考）`);
        expect(per).toBeLessThan(50);
    });
});

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}

function stub(pair: TokenPair): DurableObjectStub<PlayerAuthority> {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
}

async function upload(clock: FakeClock, pair: TokenPair, commands: CommandRecord[]) {
    clock.advance(1_000);
    const res = await route(
        post('/api/v1/commands', { v: 1, reqId: uniq('r'), baseRev: 0, fromSeq: commands[0]?.seq ?? 0, commands, have: {} }, { authorization: `Bearer ${pair.accessToken}` }),
        env,
        deps(clock),
    );
    return (await res.json()) as CommandBatchResponse;
}

async function rig(pair: TokenPair, clock: FakeClock, cmd: Partial<CommandPolicy>, replay: Partial<ReplayPolicy>) {
    await runInDurableObject(stub(pair), async (inst: PlayerAuthority) => {
        inst.clock = clock;
        inst.commandPolicy = cmdPolicy(cmd);
        inst.replayPolicy = allReplay(replay);
    });
}

async function anomalies(pair: TokenPair) {
    const r = await env.DB.prepare('SELECT code, detail_json FROM anomaly_log WHERE player_id = ? ORDER BY id').bind(pair.playerId).all<{ code: string; detail_json: string }>();
    return r.results.map(x => ({ code: x.code, detail: JSON.parse(x.detail_json) as Record<string, unknown> }));
}

describe('POST /api/v1/commands 重演（PlayerAuthority）', () => {
    it('重演結果與本機一致時沒有 adjusted、沒有異常紀錄', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await rig(pair, clock, { enforce: 'clamp' }, {});
        const res = await upload(clock, pair, [earn(1), earn(2, 300)]);
        expect(res).toMatchObject({ ok: true, ackSeq: 2, adjusted: [] });
        expect(res.errorCode).toBeUndefined();
        expect(await anomalies(pair)).toEqual([]);
    });

    it('不一致：寫 E700 異常、該玩家改全量重演 24 小時；enforce=log 不列 adjusted（第 4.2 節）', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await rig(pair, clock, { enforce: 'log' }, {});
        const res = await upload(clock, pair, [earn(1, 100, { localResultHash: commandResultHash('wallet.earn', { gold: 5000 }) })]);
        expect(res).toMatchObject({ ok: true, ackSeq: 1, adjusted: [] });
        const log = await anomalies(pair);
        expect(log).toHaveLength(1);
        expect(log[0]).toMatchObject({ code: 'E700', detail: { seq: 1, name: 'wallet.earn' } });
        await runInDurableObject(stub(pair), async (_i, state) => {
            const until = Number(state.storage.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'replay_full_until'").one().value);
            expect(until).toBe(clock.now() + DAY);
            const row = state.storage.sql.exec<{ reason: string | null }>('SELECT reason FROM command_log WHERE seq = 1').one();
            expect(row.reason).toBe('E700');
        });
    });

    it('不一致且 enforce=clamp：adjusted 列出 E700', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await rig(pair, clock, { enforce: 'clamp' }, {});
        const res = await upload(clock, pair, [earn(1, 100, { localResultHash: 'f'.repeat(64) })]);
        expect(res.adjusted).toEqual([{ seq: 1, reason: 'E700' }]);
    });

    it('全量模式期間，抽樣比例為 0 也照樣重演', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await rig(pair, clock, { enforce: 'log' }, {});
        await upload(clock, pair, [earn(1, 100, { localResultHash: 'f'.repeat(64) })]);
        await runInDurableObject(stub(pair), async (inst: PlayerAuthority) => { inst.replayPolicy = { ...DEFAULT_REPLAY_POLICY, sampleRate: 0 }; });
        await upload(clock, pair, [earn(2, 100, { localResultHash: 'e'.repeat(64) })]);
        expect((await anomalies(pair)).filter(a => a.code === 'E700')).toHaveLength(2);
    });

    it('預發種子查不到回 E701 異常；跳號回 E710 異常（第 6.1 節）', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await rig(pair, clock, { enforce: 'log' }, {});
        await runInDurableObject(stub(pair), async (_i, state) => {
            state.storage.sql.exec("INSERT INTO seed_batch (batch_id, purpose, seeds_json, issued_at, used_upto) VALUES ('b1', 'train', '[\"s0\",\"s1\",\"s2\"]', 0, -1)");
        });
        await upload(clock, pair, [
            earn(1, 100, { seedRef: { kind: 'issued', batchId: 'nope', index: 0 } }),
            earn(2, 100, { seedRef: { kind: 'issued', batchId: 'b1', index: 0 } }),
            earn(3, 100, { seedRef: { kind: 'issued', batchId: 'b1', index: 2 } }),
        ]);
        const codes = (await anomalies(pair)).map(a => a.code);
        expect(codes).toContain('E701');
        expect(codes).toContain('E710');
        await runInDurableObject(stub(pair), async (_i, state) => {
            expect(state.storage.sql.exec<{ used_upto: number }>("SELECT used_upto FROM seed_batch WHERE batch_id = 'b1'").one().used_upto).toBe(2);
        });
    });

    it('超過單次 CPU 預算：剩下的標 pending_replay，DO alarm 接著跑完', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const per = REPLAYERS['wallet.earn'].cpuMs;
        await rig(pair, clock, { enforce: 'log' }, { cpuBudgetMs: per * 2 });
        const cmds = Array.from({ length: 5 }, (_, i) => earn(i + 1, 100, i === 4 ? { localResultHash: 'f'.repeat(64) } : {}));
        await upload(clock, pair, cmds);
        await runInDurableObject(stub(pair), async (_i, state) => {
            const pending = state.storage.sql.exec<{ seq: number }>("SELECT seq FROM command_log WHERE status = 'pending_replay' ORDER BY seq").toArray();
            expect(pending.map(r => r.seq)).toEqual([3, 4, 5]);
        });
        await runInDurableObject(stub(pair), async (inst: PlayerAuthority) => { inst.replayPolicy = allReplay({ cpuBudgetMs: 1e9 }); });
        expect(await runDurableObjectAlarm(stub(pair))).toBe(true);
        await runInDurableObject(stub(pair), async (_i, state) => {
            expect(state.storage.sql.exec("SELECT COUNT(*) AS n FROM command_log WHERE status = 'pending_replay'").one().n).toBe(0);
            expect(state.storage.sql.exec<{ status: string; reason: string | null }>('SELECT status, reason FROM command_log WHERE seq = 5').one()).toEqual({ status: 'logged', reason: 'E700' });
        });
        expect((await anomalies(pair)).map(a => a.code)).toEqual(['E700']);
    });
});
