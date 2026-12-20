/**
 * PROG-2-12551：他國通商命令 rival.trade 由伺服器重演（Duet 12/20 錢莊兌換檢查第 5 點）。
 * 伺服器用共用報價（RivalTradePricing）重算付出與換得，檢查單筆糧草上限（100）與每季同國次數（含刷新令最多 4 次）。
 * 誠實的紀錄要對得上；竄改摘要、自報較低價格、超過上限、超過次數都記 E700。每筆都重演（必重演清單）。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { CommandBatchResponse, CommandRecord, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import { commandResultHash } from '../../assets/scripts/shared/api/CommandResultHash';
import { MAX_TRADES_PER_SEASON_WITH_REFRESH, rivalTradeOutput } from '../../assets/scripts/shared/economy/RivalTradePricing';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { DEFAULT_COMMAND_POLICY } from '../src/commands/BatchJudge';
import { DEFAULT_REPLAY_POLICY, REPLAYERS, emptyReplayContext } from '../src/commands/ReplayRunner';
import { FakeClock, deps, post, uniq } from './helpers';

function rec(seq: number, args: Record<string, unknown>, over: Partial<CommandRecord> = {}): CommandRecord {
    return {
        seq, name: 'rival.trade', args, idemKey: `t-${seq}`, configVer: 'cv', ruleVer: RULE_VER, clientTime: 0,
        localResultHash: commandResultHash('rival.trade', rivalTradeOutput(args)),
        ...over,
    };
}

const BUY = { nationId: 'wei', routeId: 'goldToFood', amount: 10, allied: false, season: 7 };

describe('rival.trade 重演器（純函式）', () => {
    it('登錄在重演清單、列為必重演', () => {
        expect(REPLAYERS['rival.trade']).toBeDefined();
        expect(DEFAULT_REPLAY_POLICY.mustReplay).toContain('rival.trade');
    });

    it('誠實紀錄對得上；同季同國超過次數上限丟錯；不同季、不同國分開算', () => {
        const ctx = emptyReplayContext();
        const r = REPLAYERS['rival.trade'];
        for (let i = 1; i <= MAX_TRADES_PER_SEASON_WITH_REFRESH; i++) {
            expect(commandResultHash('rival.trade', r.replay(rec(i, BUY), undefined, ctx))).toBe(rec(i, BUY).localResultHash);
        }
        expect(() => r.replay(rec(9, BUY), undefined, ctx)).toThrow();
        expect(() => r.replay(rec(10, { ...BUY, season: 8 }), undefined, ctx)).not.toThrow();
        expect(() => r.replay(rec(11, { ...BUY, nationId: 'shu' }), undefined, ctx)).not.toThrow();
    });

    it('超過單筆糧草上限、多送欄位都丟錯', () => {
        const ctx = emptyReplayContext();
        const r = REPLAYERS['rival.trade'];
        expect(() => r.replay({ ...rec(1, BUY), args: { ...BUY, amount: 101 } }, undefined, ctx)).toThrow();
        expect(() => r.replay({ ...rec(2, BUY), args: { ...BUY, cost: 1 } }, undefined, ctx)).toThrow();
    });
});

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}

function stub(pair: TokenPair): DurableObjectStub<PlayerAuthority> {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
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

async function setup() {
    const clock = new FakeClock();
    const pair = await login(clock);
    await runInDurableObject(stub(pair), async (inst: PlayerAuthority) => {
        inst.clock = clock;
        inst.commandPolicy = { ...DEFAULT_COMMAND_POLICY, enforce: 'log' };
        inst.replayPolicy = { ...DEFAULT_REPLAY_POLICY, sampleRate: 0 };
    });
    return { clock, pair };
}

describe('rival.trade 上傳後伺服器重演（PROG-2-12551）', () => {
    it('誠實的紀錄全部對得上，沒有 E700', async () => {
        const { clock, pair } = await setup();
        const res = await upload(clock, pair, [rec(1, BUY), rec(2, { ...BUY, routeId: 'foodToGold', amount: 40 })]);
        expect(res.ok).toBe(true);
        expect(await mismatches(pair)).toEqual([]);
    });

    it('自報結盟拿折扣但摘要用原價、竄改摘要都記 E700', async () => {
        const { clock, pair } = await setup();
        const cheat = rec(1, { ...BUY, allied: true }, { localResultHash: rec(1, BUY).localResultHash });
        await upload(clock, pair, [cheat, rec(2, BUY, { localResultHash: 'x' })]);
        const m = await mismatches(pair);
        expect(m.length).toBe(2);
    });

    it('每季同國次數跨批次累計：第 5 筆記 E700', async () => {
        const { clock, pair } = await setup();
        await upload(clock, pair, [rec(1, BUY), rec(2, BUY)]);
        await upload(clock, pair, [rec(3, BUY), rec(4, BUY), rec(5, BUY)]);
        const m = await mismatches(pair);
        expect(m.length).toBe(1);
        expect(m[0].seq).toBe(5);
    });
});
