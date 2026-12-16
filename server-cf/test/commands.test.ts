/**
 * PROG-2-11669：POST /api/v1/commands 批次上傳（M2：記錄＋每小時上限；重演屬 M3）。
 * 規格：SRV-01（doc_spec_1609）第 4、4.1、4.2、4.3、5 章；SRV-02（doc_spec_1610）第 4、5 章。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { CommandBatchResponse, CommandRecord, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { claimedOutputOf, DEFAULT_COMMAND_POLICY, judgeBatch, type CommandPolicy } from '../src/commands/BatchJudge';
import { FakeClock, deps, post, uniq } from './helpers';

const HOUR = 3_600_000;

function rec(seq: number, over: Partial<CommandRecord> = {}): CommandRecord {
    return {
        seq,
        name: 'wallet.earn',
        args: { currency: 'gold', amount: 100, reason: 'task' },
        idemKey: `k-${seq}-${Math.random().toString(36).slice(2, 8)}`,
        configVer: 'cfg-1',
        ruleVer: RULE_VER,
        clientTime: 0,
        ...over,
    };
}

function policy(over: Partial<CommandPolicy> = {}): CommandPolicy {
    return { ...DEFAULT_COMMAND_POLICY, rateCaps: { gold: 1000 }, ...over };
}

describe('BatchJudge（純函式）', () => {
    it('免費貨幣收入算產出；付費貨幣與其他命令不算', () => {
        expect(claimedOutputOf(rec(1))).toEqual({ gold: 100 });
        expect(claimedOutputOf(rec(1, { args: { currency: 'gems', amount: 5 } }))).toEqual({});
        expect(claimedOutputOf(rec(1, { name: 'item.grant', args: { itemId: 'a', qty: 3 } }))).toEqual({});
        expect(claimedOutputOf(rec(1, { args: { currency: 'gold', amount: -3 } }))).toEqual({});
    });

    it('全部在上限內：全記錄、ackSeq 到最後一筆、沒有 adjusted', () => {
        const out = judgeBatch({ commands: [rec(1), rec(2), rec(3)], ackedSeq: 0, credit: { gold: 1000 }, policy: policy({ enforce: 'clamp' }) });
        expect(out.ackSeq).toBe(3);
        expect(out.adjusted).toEqual([]);
        expect(out.errorCode).toBeUndefined();
        expect(out.rows.map(r => r.status)).toEqual(['logged', 'logged', 'logged']);
        expect(out.credit.gold).toBe(700);
        expect(out.anomalies).toEqual([]);
    });

    it('enforce=log：超上限只寫異常紀錄，不截斷、不列 adjusted', () => {
        const out = judgeBatch({ commands: [rec(1, { args: { currency: 'gold', amount: 900 } }), rec(2, { args: { currency: 'gold', amount: 900 } })], ackedSeq: 0, credit: { gold: 1000 }, policy: policy({ enforce: 'log' }) });
        expect(out.rows.map(r => r.status)).toEqual(['logged', 'logged']);
        expect(out.adjusted).toEqual([]);
        expect(out.errorCode).toBeUndefined();
        expect(out.anomalies).toHaveLength(1);
        expect(out.anomalies[0]).toMatchObject({ code: 'E702', detail: { enforce: 'log', fromSeq: 2, toSeq: 2, count: 1 } });
    });

    it('enforce=clamp：超上限截斷到剩餘額度、記一筆異常、後續連鎖只列摘要並回 E106', () => {
        const cmds = [rec(1, { args: { currency: 'gold', amount: 800 } }), rec(2, { args: { currency: 'gold', amount: 500 } }), rec(3), rec(4)];
        const out = judgeBatch({ commands: cmds, ackedSeq: 0, credit: { gold: 1000 }, policy: policy({ enforce: 'clamp' }) });
        expect(out.ackSeq).toBe(4);
        expect(out.rows.map(r => r.status)).toEqual(['logged', 'clamped', 'clamped', 'clamped']);
        expect(out.rows[1].clamped).toEqual({ gold: 200 });
        expect(out.rows[2].clamped).toEqual({ gold: 0 });
        expect(out.errorCode).toBe('E106');
        expect(out.adjusted).toEqual([
            { seq: 2, reason: 'E702', clamped: { gold: 200 } },
            { seq: 3, reason: 'E106', fromSeq: 2, count: 3 },
        ]);
        expect(out.anomalies).toHaveLength(1);
        expect(out.anomalies[0]).toMatchObject({ code: 'E702', detail: { enforce: 'clamp', breakSeq: 2, fromSeq: 2, toSeq: 4, count: 3 } });
        expect(out.credit.gold).toBe(0);
    });

    it('本機種子產生的結果上限減半', () => {
        const out = judgeBatch({ commands: [rec(1, { args: { currency: 'gold', amount: 600 }, seedRef: { kind: 'local', seed: 1 } })], ackedSeq: 0, credit: { gold: 1000 }, policy: policy({ enforce: 'clamp' }) });
        expect(out.rows[0]).toMatchObject({ status: 'clamped', clamped: { gold: 500 } });
    });

    it('已確認過的序號視為重送略過；序號斷號回 E001', () => {
        const again = judgeBatch({ commands: [rec(1), rec(2)], ackedSeq: 2, credit: { gold: 1000 }, policy: policy() });
        expect(again.rows).toEqual([]);
        expect(again.ackSeq).toBe(2);
        const gap = judgeBatch({ commands: [rec(3), rec(5)], ackedSeq: 2, credit: { gold: 1000 }, policy: policy() });
        expect(gap.errorCode).toBe('E001');
        expect(gap.rows).toEqual([]);
        const skip = judgeBatch({ commands: [rec(4)], ackedSeq: 2, credit: { gold: 1000 }, policy: policy() });
        expect(skip.errorCode).toBe('E001');
    });

    it('ruleVer 比伺服器新：停在那一筆，之後都不確認（E708）；不在保留範圍：照收但標 E707', () => {
        const out = judgeBatch({ commands: [rec(1, { ruleVer: 0 }), rec(2, { ruleVer: RULE_VER + 1 }), rec(3)], ackedSeq: 0, credit: { gold: 1000 }, policy: policy() });
        expect(out.ackSeq).toBe(1);
        expect(out.rows).toHaveLength(1);
        expect(out.rows[0]).toMatchObject({ seq: 1, status: 'logged', reason: 'E707' });
        expect(out.deferredSeq).toBe(2);
    });

    it('A 級命令混進批次：拒絕該筆、其餘照收、回 E106', () => {
        const out = judgeBatch({ commands: [rec(1), rec(2, { name: 'wallet.spend', args: { currency: 'gems', amount: 1 } }), rec(3)], ackedSeq: 0, credit: { gold: 1000 }, policy: policy() });
        expect(out.rows.map(r => r.status)).toEqual(['logged', 'rejected', 'logged']);
        expect(out.rows[1].reason).toBe('E105');
        expect(out.errorCode).toBe('E106');
        expect(out.ackSeq).toBe(3);
    });

    it('沒設上限的指標不截斷（上限數值待企劃 Q-SRV-21）', () => {
        const out = judgeBatch({ commands: [rec(1, { args: { currency: 'silver', amount: 1e6 } })], ackedSeq: 0, credit: {}, policy: policy({ enforce: 'clamp' }) });
        expect(out.rows[0].status).toBe('logged');
    });

    it('一批 200 筆的裁決 CPU 紀錄', () => {
        const cmds = Array.from({ length: 200 }, (_, i) => rec(i + 1, { args: { currency: 'gold', amount: 1 } }));
        const t0 = performance.now();
        for (let i = 0; i < 20; i++) judgeBatch({ commands: cmds, ackedSeq: 0, credit: { gold: 1e9 }, policy: policy({ enforce: 'clamp' }) });
        const per = (performance.now() - t0) / 20;
        console.log(`[PROG-2-11669] judgeBatch 200 筆平均 ${per.toFixed(3)} ms（Workers 計時精度有限，僅供參考）`);
        expect(per).toBeLessThan(10);
    });
});

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}

function stub(pair: TokenPair): DurableObjectStub<PlayerAuthority> {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
}

async function upload(clock: FakeClock, pair: TokenPair, baseRev: number, commands: CommandRecord[]) {
    clock.advance(1_000);
    const res = await route(
        post('/api/v1/commands', { v: 1, reqId: uniq('r'), baseRev, fromSeq: commands[0]?.seq ?? 0, commands, have: {} }, { authorization: `Bearer ${pair.accessToken}` }),
        env,
        deps(clock),
    );
    return { status: res.status, body: (await res.json()) as CommandBatchResponse };
}

/** DO 用自己的時鐘；測試裡換成可控時鐘與政策 */
async function rig(pair: TokenPair, clock: FakeClock, over: Partial<CommandPolicy>) {
    await runInDurableObject(stub(pair), async (inst: PlayerAuthority) => {
        inst.clock = clock;
        inst.commandPolicy = policy(over);
    });
}

describe('POST /api/v1/commands（PlayerAuthority）', () => {
    it('寫進 command_log、回 ackSeq；重送同一批冪等、不重複寫', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await rig(pair, clock, { enforce: 'log' });
        const cmds = [rec(1), rec(2), rec(3, { name: 'item.grant', args: { itemId: 'a', qty: 1 }, seedRef: { kind: 'issued', batchId: 'b1', index: 0 } })];
        const first = await upload(clock, pair, 0, cmds);
        expect(first.status).toBe(200);
        expect(first.body).toMatchObject({ ok: true, ackSeq: 3, adjusted: [], saveRev: 0 });
        const again = await upload(clock, pair, 0, cmds);
        expect(again.body).toMatchObject({ ok: true, ackSeq: 3 });
        await runInDurableObject(stub(pair), async (_i, state) => {
            const rows = state.storage.sql.exec<{ seq: number; status: string; seed_ref_json: string | null }>('SELECT seq, status, seed_ref_json FROM command_log ORDER BY seq').toArray();
            expect(rows.map(r => [r.seq, r.status])).toEqual([[1, 'logged'], [2, 'logged'], [3, 'logged']]);
            expect(JSON.parse(rows[2].seed_ref_json!)).toEqual({ kind: 'issued', batchId: 'b1', index: 0 });
        });
    });

    it('baseRev 對不上回 E102，附伺服器 saveRev，不寫任何紀錄', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await rig(pair, clock, {});
        const res = await upload(clock, pair, 7, [rec(1)]);
        expect(res.body).toMatchObject({ ok: false, errorCode: 'E102', saveRev: 0 });
        await runInDurableObject(stub(pair), async (_i, state) => {
            expect(state.storage.sql.exec('SELECT COUNT(*) AS n FROM command_log').one().n).toBe(0);
        });
    });

    it('超上限被截斷並記 anomaly_log（enforce=clamp）；額度隨伺服器時間回補', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        // DO 另用一個時鐘：只推進伺服器時間，不讓存取權杖過期
        const doClock = new FakeClock();
        await rig(pair, doClock, { enforce: 'clamp' });
        const res = await upload(clock, pair, 0, [rec(1, { args: { currency: 'gold', amount: 1500 } })]);
        expect(res.body).toMatchObject({ ok: true, ackSeq: 1, errorCode: 'E106', adjusted: [{ seq: 1, reason: 'E702', clamped: { gold: 1000 } }] });
        const log = await env.DB.prepare('SELECT code, detail_json FROM anomaly_log WHERE player_id = ?').bind(pair.playerId).all<{ code: string; detail_json: string }>();
        expect(log.results).toHaveLength(1);
        expect(log.results[0].code).toBe('E702');
        expect(JSON.parse(log.results[0].detail_json)).toMatchObject({ fromSeq: 1, toSeq: 1, configVer: 'cfg-1', claimed: { gold: 1500 }, allowed: { gold: 1000 } });

        // 過 2 小時回補 2,000，這次 1,500 全收
        doClock.advance(2 * HOUR);
        const later = await upload(clock, pair, 0, [rec(2, { args: { currency: 'gold', amount: 1500 } })]);
        expect(later.body).toMatchObject({ ok: true, ackSeq: 2, adjusted: [] });
        await runInDurableObject(stub(pair), async (_i, state) => {
            const win = state.storage.sql.exec<{ metric: string; amount: number }>('SELECT metric, amount FROM rate_window ORDER BY window_start').toArray();
            expect(win.reduce((s, r) => s + r.amount, 0)).toBe(2500);
        });
    });

    it('enforce 預設是 log（SRV-01 第 4.2 節）', () => {
        expect(DEFAULT_COMMAND_POLICY.enforce).toBe('log');
    });

    it('批次超過 200 筆回 E001', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await rig(pair, clock, {});
        const cmds = Array.from({ length: 201 }, (_, i) => rec(i + 1));
        const res = await upload(clock, pair, 0, cmds);
        expect(res.body).toMatchObject({ ok: false, errorCode: 'E001' });
    });
});
