/**
 * 重新開始後的新局（總PM 2027-01-01 18:29 第 1 題）：用存檔現有的遊戲編號 npcPlayerId 認新局，
 * 不加存檔欄位。換了編號、又不是退場過的舊局＝新局：舊局的伺服器狀態先備份再收起，命令序號重新起算。
 * 退場過的舊局（舊手機還開著）再送存檔或命令＝E717，兩局不混。
 * 命令批次可帶 gameId（請求欄位，不是存檔欄位）；舊客戶端不帶就照舊。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../../assets/scripts/shared/api/ApiProtocol';
import type { CommandBatchResponse, CommandRecord, SaveFullResponse, SavePullResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { FakeClock, deps, post, uniq } from './helpers';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import { DEFAULT_COMMAND_POLICY } from '../src/commands/BatchJudge';

const policy = { ...DEFAULT_COMMAND_POLICY, enforce: 'log' as const };
const rec = (seq: number, tag: string): CommandRecord => ({
    seq, name: 'wallet.earn', args: { currency: 'gold', amount: 10, reason: 'task' }, idemKey: `${tag}-${seq}`, configVer: 'cfg-1', ruleVer: RULE_VER, clientTime: 0,
});
const snap = (game: string, stage: string) => ({ npcPlayerId: game, clearedStages: [stage] });

async function account() {
    const clock = new FakeClock();
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    const pair = ((await res.json()) as { result: TokenPair }).result;
    const stub = env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId)) as DurableObjectStub<PlayerAuthority>;
    await runInDurableObject(stub, async (inst: PlayerAuthority) => { inst.clock = clock; inst.commandPolicy = policy; });
    const call = async <T>(path: string, body: Record<string, unknown>) => {
        clock.advance(2_000);
        const r = await route(post(path, { v: 1, reqId: uniq('r'), clientTime: 0, ...body }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
        return (await r.json()) as ApiResult<T> & { errorCode?: string };
    };
    const saveRev = async () => {
        const p = await call<SavePullResponse>('/api/v1/save/pull', { sinceRev: 0 });
        return p.ok ? p.result.saveRev : -1;
    };
    const save = (snapshot: unknown) => call<SaveFullResponse>('/api/v1/save/full', { cmd: 'save.full', args: { snapshot }, idemKey: uniq('s') });
    const upload = async (cmds: CommandRecord[], gameId?: string) => {
        const baseRev = await saveRev();
        return call<never>('/api/v1/commands', { baseRev, fromSeq: cmds[0].seq, commands: cmds, have: {}, ...(gameId ? { gameId } : {}) }) as unknown as Promise<CommandBatchResponse & { ok: boolean; errorCode?: string }>;
    };
    const pulled = async () => {
        const p = await call<SavePullResponse>('/api/v1/save/pull', { sinceRev: 0 });
        return p.ok ? (p.result.snapshot as { npcPlayerId?: string } | null)?.npcPlayerId : undefined;
    };
    const logged = () => runInDurableObject(stub, async (_i, state) =>
        state.storage.sql.exec<{ seq: number; idem_key: string }>('SELECT seq, idem_key FROM command_log ORDER BY seq').toArray().map((r) => `${r.seq}:${r.idem_key}`));
    const archived = () => runInDurableObject(stub, async (_i, state) =>
        state.storage.sql.exec<{ game_id: string; acked_seq: number }>('SELECT game_id, acked_seq FROM game_archive ORDER BY retired_at').toArray().map((r) => `${r.game_id}:${r.acked_seq}`));
    const archivedCmds = (game: string) => runInDurableObject(stub, async (_i, state) =>
        state.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM command_log_archive WHERE game_id = ?', game).one().n);
    return { save, upload, pulled, logged, archived, archivedCmds };
}

describe('重新開始後的新局（總PM 2027-01-01 第 1 題）', () => {
    it('同一支手機連續重新開始兩次：每局都從序號 1 起算，舊局先備份再收起', async () => {
        const a = await account();
        expect((await a.save(snap('game-A', 'a1'))).ok).toBe(true);
        expect(await a.upload([rec(1, 'A'), rec(2, 'A'), rec(3, 'A')], 'game-A')).toMatchObject({ ok: true, ackSeq: 3 });

        expect((await a.save(snap('game-B', 'b1'))).ok).toBe(true);
        expect(await a.upload([rec(1, 'B'), rec(2, 'B')], 'game-B')).toMatchObject({ ok: true, ackSeq: 2 });
        expect(await a.logged()).toEqual(['1:B-1', '2:B-2']);

        expect((await a.save(snap('game-C', 'c1'))).ok).toBe(true);
        expect(await a.upload([rec(1, 'C')], 'game-C')).toMatchObject({ ok: true, ackSeq: 1 });
        expect(await a.logged()).toEqual(['1:C-1']);
        expect(await a.archived()).toEqual(['game-A:3', 'game-B:2']);
        expect(await a.archivedCmds('game-A')).toBe(3);
        expect(await a.archivedCmds('game-B')).toBe(2);
        expect(await a.pulled()).toBe('game-C');
    });

    it('舊手機還開著舊局、新手機已是新局：舊局的命令與存檔都回 E717，兩局不混', async () => {
        const a = await account();
        await a.save(snap('game-A', 'a1'));
        await a.upload([rec(1, 'A'), rec(2, 'A'), rec(3, 'A')], 'game-A');
        // 新手機重新開始
        await a.save(snap('game-B', 'b1'));
        expect(await a.upload([rec(1, 'B')], 'game-B')).toMatchObject({ ok: true, ackSeq: 1 });
        // 舊手機接著送舊局：序號比新局大也不能接上
        const oldCmd = await a.upload([rec(2, 'A'), rec(3, 'A'), rec(4, 'A')], 'game-A');
        expect(oldCmd.ok).toBe(false);
        expect(oldCmd.errorCode).toBe('E717');
        const oldSave = await a.save(snap('game-A', 'a9'));
        expect(oldSave.ok).toBe(false);
        expect(oldSave.errorCode).toBe('E717');
        expect(await a.logged()).toEqual(['1:B-1']);
        expect(await a.pulled()).toBe('game-B');
    });

    it('新局的命令比存檔先到：一樣認得是新局', async () => {
        const a = await account();
        await a.save(snap('game-A', 'a1'));
        await a.upload([rec(1, 'A'), rec(2, 'A')], 'game-A');
        expect(await a.upload([rec(1, 'B')], 'game-B')).toMatchObject({ ok: true, ackSeq: 1 });
        expect(await a.archived()).toEqual(['game-A:2']);
        expect((await a.save(snap('game-B', 'b1'))).ok).toBe(true);
    });

    it('舊客戶端不帶遊戲編號：照舊', async () => {
        const a = await account();
        await a.save({ clearedStages: ['x'] });
        expect(await a.upload([rec(1, 'L'), rec(2, 'L')])).toMatchObject({ ok: true, ackSeq: 2 });
        expect(await a.archived()).toEqual([]);
    });
});
