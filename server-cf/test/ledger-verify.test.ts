/**
 * PROG-2-12706：伺服器核對兩層領取紀錄（離線防弊規格書第 16 章；總PM 12/23 15:30 三點要求）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { LEDGER_VERIFY_ROUTE } from '../../assets/scripts/shared/reward/LedgerVerify';
import { ledgerKey, type RewardLedgerEntry } from '../../assets/scripts/shared/reward/RewardLedger';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { FakeClock, deps, post, uniq } from './helpers';

const GRAD_S: RewardLedgerEntry = { systemType: 'academy', sourceId: 'graduation:kid', rewardRef: 'BUNDLE_SUPPORT_TICKET_GRAD_S', kind: 'fixed', tableVer: 1, count: 2, syncedCount: 0 };
const FIRST: RewardLedgerEntry = { systemType: 'battle', sourceId: 'first-battle', rewardRef: 'BUNDLE_SUPPORT_TICKET_FIRST_BATTLE', kind: 'fixed', tableVer: 1, count: 1, syncedCount: 0 };
const BOX: RewardLedgerEntry = { systemType: 'box', sourceId: 'B1', rewardRef: 'X', kind: 'random', tableVer: 1, count: 3, syncedCount: 0 };

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    const pair = ((await res.json()) as { result: TokenPair }).result;
    await runInDurableObject(env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId)), async (inst: PlayerAuthority) => { inst.clock = clock; });
    return pair;
}

type VerifyBody = { ok: boolean; errorCode?: string; result?: { batchId: string; verified: Record<string, number>; unchecked: string[]; warnings: { key: string; code: string }[]; serverNow: number } };

async function verify(clock: FakeClock, pair: TokenPair, body: Record<string, unknown>): Promise<VerifyBody> {
    clock.advance(1_000);
    const res = await route(post(LEDGER_VERIFY_ROUTE, { v: 1, reqId: uniq('r'), ...body }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return (await res.json()) as VerifyBody;
}

async function anomalies(pair: TokenPair): Promise<number> {
    const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM anomaly_log WHERE player_id = ? AND code = 'LEDGER_CLAIM_EXCESS'").bind(pair.playerId).first<{ n: number }>();
    return Number(r?.n ?? 0);
}

describe('伺服器核對領取紀錄（PROG-2-12706）', () => {
    it('回承認次數、查不到清單與伺服器時間；超過的記一筆異常警示，不扣', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const r = await verify(clock, pair, { batchId: 'b1', entries: [GRAD_S, FIRST, BOX] });
        expect(r.ok).toBe(true);
        expect(r.result!.verified[ledgerKey(GRAD_S)]).toBe(1);
        expect(r.result!.verified[ledgerKey(FIRST)]).toBe(1);
        expect(r.result!.unchecked).toEqual([ledgerKey(BOX)]);
        expect(r.result!.warnings.map((w) => w.code)).toEqual(['excess']);
        expect(r.result!.serverNow).toBe(clock.now());
        expect(await anomalies(pair)).toBe(1);
    });

    it('同一批送兩次結果一樣，不重記警示', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const a = await verify(clock, pair, { batchId: 'same', entries: [GRAD_S] });
        const b = await verify(clock, pair, { batchId: 'same', entries: [GRAD_S] });
        expect(b.result).toEqual(a.result);
        expect(await anomalies(pair)).toBe(1);
    });

    it('換一批再送：之前承認的次數只增不減', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await verify(clock, pair, { batchId: 'p1', entries: [{ ...GRAD_S, count: 1 }] });
        const A: RewardLedgerEntry = { ...GRAD_S, rewardRef: 'BUNDLE_SUPPORT_TICKET_GRAD', count: 1 };
        const r = await verify(clock, pair, { batchId: 'p2', entries: [{ ...GRAD_S, count: 1 }, A] });
        expect(r.result!.verified[ledgerKey(GRAD_S)]).toBe(1);
        expect(r.result!.verified[ledgerKey(A)]).toBe(0);
    });

    it('格式錯誤回 E001：缺 batchId、entries 不是陣列、超過上限', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        expect((await verify(clock, pair, { entries: [] })).errorCode).toBe('E001');
        expect((await verify(clock, pair, { batchId: 'x', entries: 'no' })).errorCode).toBe('E001');
        const many = Array.from({ length: 501 }, (_, i) => ({ ...FIRST, sourceId: `s${i}` }));
        expect((await verify(clock, pair, { batchId: 'x', entries: many })).errorCode).toBe('E001');
    });

    it('沒有權杖不能核對', async () => {
        const clock = new FakeClock();
        const res = await route(post(LEDGER_VERIFY_ROUTE, { v: 1, reqId: uniq('r'), batchId: 'x', entries: [] }), env, deps(clock));
        expect(res.status).toBe(401);
    });
});
