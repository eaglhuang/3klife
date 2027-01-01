/**
 * PROG-2-12720 跨裝置測試（總PM 12/30 01:58：#5429 補跨裝置測試）。#5429 已在 12/30 01:05 併入 v13，這份另開分支補。
 * 同一個帳號、兩台手機的待上傳清單：
 * 1. 換手機接回後，新手機從伺服器水位往後接著送：照收。
 * 2. 舊手機沒接回、還送自己的舊序號（小於等於水位、idemKey 不同）：回 E717，不重複入帳；同一台重送照舊略過。
 * 3. 新帳號對齊只發生一次：第一台對齊後，第二台從 1 開始送不會再對齊。
 * 4. 合併過的那筆跨過水位：拒收，不重複計算。
 * 目前沒有「同一身分在第二台登入」的端點，兩台用同一組權杖模擬。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { CommandBatchResponse, CommandRecord, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { FakeClock, deps, post, uniq } from './helpers';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import { DEFAULT_COMMAND_POLICY } from '../src/commands/BatchJudge';

const policy = { ...DEFAULT_COMMAND_POLICY, enforce: 'log' as const };
const rec = (seq: number, device: string, over: Partial<CommandRecord> = {}): CommandRecord => ({
    seq, name: 'wallet.earn', args: { currency: 'gold', amount: 10, reason: 'task' }, idemKey: `${device}-${seq}`, configVer: 'cfg-1', ruleVer: RULE_VER, clientTime: 0, ...over,
});

async function account() {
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
    const logged = () => runInDurableObject(stub, async (_i, state) =>
        state.storage.sql.exec<{ seq: number; idem_key: string }>('SELECT seq, idem_key FROM command_log ORDER BY seq').toArray().map((r) => `${r.seq}:${r.idem_key}`));
    return { upload, logged };
}

describe('待上傳清單序號：兩台手機（PROG-2-12720）', () => {
    it('換手機接回後，新手機從水位往後接著送：照收', async () => {
        const { upload, logged } = await account();
        expect(await upload([rec(1, 'A'), rec(2, 'A'), rec(3, 'A')])).toMatchObject({ ok: true, ackSeq: 3 });
        expect(await upload([rec(4, 'B'), rec(5, 'B')])).toMatchObject({ ok: true, ackSeq: 5 });
        expect(await logged()).toEqual(['1:A-1', '2:A-2', '3:A-3', '4:B-4', '5:B-5']);
    });

    it('舊手機沒接回、送自己的舊序號：回 E717 進度已被接走，不重複入帳（總PM 1/1 13:22 選 B）', async () => {
        const { upload, logged } = await account();
        await upload([rec(1, 'A'), rec(2, 'A'), rec(3, 'A')]);
        const stale = await upload([rec(1, 'B'), rec(2, 'B')]);
        expect(stale.ok).toBe(false);
        expect(stale.errorCode).toBe('E717');
        expect(await logged()).toEqual(['1:A-1', '2:A-2', '3:A-3']);
    });

    it('同一台重送已確認的紀錄（網路重試）：照舊略過、回成功', async () => {
        const { upload, logged } = await account();
        await upload([rec(1, 'A'), rec(2, 'A'), rec(3, 'A')]);
        expect(await upload([rec(2, 'A'), rec(3, 'A'), rec(4, 'A')])).toMatchObject({ ok: true, ackSeq: 4 });
        expect(await logged()).toEqual(['1:A-1', '2:A-2', '3:A-3', '4:A-4']);
    });

    it('新帳號對齊只發生一次：第二台從 1 開始送，不會再對齊', async () => {
        const { upload, logged } = await account();
        expect(await upload([rec(41, 'A'), rec(42, 'A')])).toMatchObject({ ok: true, ackSeq: 42 });
        await upload([rec(1, 'B'), rec(2, 'B')]);
        expect(await logged()).toEqual(['41:A-41', '42:A-42']);
    });

    it('合併過的那筆跨過水位：拒收，不重複計算', async () => {
        const { upload, logged } = await account();
        await upload([rec(1, 'A'), rec(2, 'A'), rec(3, 'A')]);
        const merged = rec(5, 'B', { merged: { fromSeq: 2, firstIdemKey: 'B-2', count: 4 } });
        expect((await upload([merged])).ok).toBe(false);
        expect(await logged()).toEqual(['1:A-1', '2:A-2', '3:A-3']);
    });
});
