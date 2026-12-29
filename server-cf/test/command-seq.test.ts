/**
 * PROG-2-12720：待上傳清單的兩個序號問題（總PM 12/28 03:30；使用者 12/28 07:45「開卡修序號問題」、10:26「按照你的建議去做」）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 * - 客戶端合併過的那筆（merged.fromSeq..seq）用起始序號算連號，整段照收。
 * - 部分已確認的合併紀錄（起點 ≤ 已確認 < 終點）仍拒收，免得重複計算。
 * - 新帳號：伺服器水位 0、還沒有任何命令紀錄時，從第一筆的序號對齊，記一筆異常；有紀錄後照舊要連號。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { CommandBatchResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { FakeClock, deps, post, uniq } from './helpers';
import type { CommandRecord } from '../../assets/scripts/shared/api/ServerProtocol';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import { DEFAULT_COMMAND_POLICY, judgeBatch } from '../src/commands/BatchJudge';

const rec = (seq: number, over: Partial<CommandRecord> = {}): CommandRecord => ({
    seq, name: 'wallet.earn', args: { currency: 'gold', amount: 10, reason: 'task' }, idemKey: `k${seq}`, configVer: 'cfg-1', ruleVer: RULE_VER, clientTime: 0, ...over,
});
const policy = { ...DEFAULT_COMMAND_POLICY, enforce: 'log' as const };

describe('命令序號（合併紀錄與新帳號對齊）', () => {
    it('合併過的那筆用起始序號算連號，後面接著收', () => {
        const merged = rec(5, { merged: { fromSeq: 2, firstIdemKey: 'k2', count: 4 } });
        const out = judgeBatch({ commands: [rec(1), merged, rec(6)], ackedSeq: 0, credit: {}, policy });
        expect(out.errorCode).toBeUndefined();
        expect(out.rows.map((r) => r.seq)).toEqual([1, 5, 6]);
        expect(out.ackSeq).toBe(6);
    });

    it('合併紀錄筆數和序號範圍對不上：拒收', () => {
        const bad = rec(5, { merged: { fromSeq: 2, firstIdemKey: 'k2', count: 3 } });
        expect(judgeBatch({ commands: [rec(1), bad], ackedSeq: 0, credit: {}, policy }).errorCode).toBeDefined();
    });

    it('合併紀錄只有一部分已確認：拒收', () => {
        const merged = rec(5, { merged: { fromSeq: 2, firstIdemKey: 'k2', count: 4 } });
        expect(judgeBatch({ commands: [merged], ackedSeq: 3, credit: {}, policy }).errorCode).toBeDefined();
    });

    it('新帳號（水位 0、沒有紀錄）：從第一筆對齊並記異常', () => {
        const out = judgeBatch({ commands: [rec(41), rec(42)], ackedSeq: 0, credit: {}, policy, rebaseIfEmpty: true });
        expect(out.errorCode).toBeUndefined();
        expect(out.ackSeq).toBe(42);
        expect(out.anomalies.map((a) => a.code)).toContain('CMD_SEQ_REBASED');
    });

    it('已有紀錄時不對齊：不從 1 開始照舊拒收', () => {
        expect(judgeBatch({ commands: [rec(41)], ackedSeq: 0, credit: {}, policy }).errorCode).toBeDefined();
    });

    it('端到端：新帳號第一次上傳從 41 開始也收；第二次跳號照舊拒收', async () => {
        const clock = new FakeClock();
        const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
        const pair = ((await res.json()) as { result: TokenPair }).result;
        const stub = env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId)) as DurableObjectStub<PlayerAuthority>;
        await runInDurableObject(stub, async (inst: PlayerAuthority) => { inst.clock = clock; inst.commandPolicy = policy; });
        const upload = async (cmds: CommandRecord[]) => {
            clock.advance(1_000);
            const r = await route(post('/api/v1/commands', { v: 1, reqId: uniq('r'), baseRev: 0, fromSeq: cmds[0].seq, commands: cmds, have: {} }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
            return (await r.json()) as CommandBatchResponse & { errorCode?: string };
        };
        const first = await upload([rec(41), rec(42)]);
        expect(first).toMatchObject({ ok: true, ackSeq: 42 });
        const second = await upload([rec(50)]);
        expect(second.ok).toBe(false);
    });
});
