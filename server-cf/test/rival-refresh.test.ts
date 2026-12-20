/**
 * PROG-2-12550：通商節鉞刷新令的玉璧（gems）扣款改走伺服器。
 * 規則（使用者裁決第 19 項）：每個登入日（UTC+8）免費 1 次，超過的每次扣 60 gems；同季同國只能刷新一次。
 * 免費次數、扣款、同季同國紀錄都在伺服器；客戶端不能自報價格或免費次數。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../../assets/scripts/shared/api/ApiProtocol';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { EMPTY_PAID_FEATURE_QUOTA } from '../../assets/scripts/core/systems/PaidFeatureQuota';
import { planRivalRefresh, RIVAL_REFRESH_GEM_COST } from '../src/commands/RivalRefresh';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { FakeClock, deps, post, uniq } from './helpers';

const DAY1 = Date.UTC(2026, 10, 9, 4);

describe('planRivalRefresh（純函式）', () => {
    it('當日第一次免費、第二次 60 gems', () => {
        const first = planRivalRefresh({ nationId: 'wei', season: 7 }, EMPTY_PAID_FEATURE_QUOTA, () => false, DAY1, 0);
        expect(first.ok).toBe(true);
        if (!first.ok) return;
        expect(first.plan.cost).toBe(0);
        const second = planRivalRefresh({ nationId: 'shu', season: 7 }, first.plan.quotaAfter, () => false, DAY1, 100);
        expect(second.ok && second.plan.cost).toBe(RIVAL_REFRESH_GEM_COST);
    });

    it('gems 不足、同季同國已刷新、多送欄位、參數不對都拒絕', () => {
        const used = planRivalRefresh({ nationId: 'wei', season: 7 }, EMPTY_PAID_FEATURE_QUOTA, () => false, DAY1, 0);
        if (!used.ok) throw new Error('first should pass');
        expect(planRivalRefresh({ nationId: 'shu', season: 7 }, used.plan.quotaAfter, () => false, DAY1, 59).ok).toBe(false);
        expect(planRivalRefresh({ nationId: 'wei', season: 7 }, EMPTY_PAID_FEATURE_QUOTA, () => true, DAY1, 0).ok).toBe(false);
        expect(planRivalRefresh({ nationId: 'wei', season: 7, cost: 0 }, EMPTY_PAID_FEATURE_QUOTA, () => false, DAY1, 0).ok).toBe(false);
        expect(planRivalRefresh({ nationId: '', season: 7 }, EMPTY_PAID_FEATURE_QUOTA, () => false, DAY1, 0).ok).toBe(false);
        expect(planRivalRefresh({ nationId: 'wei', season: -1 }, EMPTY_PAID_FEATURE_QUOTA, () => false, DAY1, 0).ok).toBe(false);
        expect(planRivalRefresh({ nationId: 'wei', season: 1.5 }, EMPTY_PAID_FEATURE_QUOTA, () => false, DAY1, 0).ok).toBe(false);
    });
});

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    const guest = ((await res.json()) as { result: TokenPair }).result;
    const l = await route(post('/api/v1/auth/link', { v: 1, provider: 'google', credential: `ok:${uniq('sub')}`, deviceId: 'x', platform: 'android' }, { authorization: `Bearer ${guest.accessToken}` }), env, deps(clock));
    return ((await l.json()) as { result: TokenPair }).result;
}

function stub(pair: TokenPair): DurableObjectStub<PlayerAuthority> {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
}

interface RefreshResult { nationId: string; season: number; spent: { gems: number }; free: boolean; balance: { gems: number } }

async function refresh(clock: FakeClock, pair: TokenPair, args: Record<string, unknown>, idemKey = uniq('k')) {
    clock.advance(2_000);
    const body = { v: 1, reqId: uniq('r'), clientTime: 0, cmd: 'rival.refreshTrade', args, idemKey };
    const res = await route(post('/api/v1/cmd', body, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return (await res.json()) as ApiResult<RefreshResult>;
}

async function setup(gems: number, start = DAY1) {
    const clock = new FakeClock(start);
    const pair = await login(clock);
    if (gems > 0) await stub(pair).grant({ source: 'google', refKind: 'receipt', refId: uniq('rc'), productId: 'gems_test', grant: { gems } });
    return { clock, pair };
}

async function gemsOf(pair: TokenPair): Promise<number> {
    return (await stub(pair).walletInfo()).balance.gems ?? 0;
}

describe('rival.refreshTrade 走 /api/v1/cmd（PROG-2-12550）', () => {
    it('第一次免費不扣，第二次扣 60 gems，回傳伺服器餘額', async () => {
        const { clock, pair } = await setup(100);
        const first = await refresh(clock, pair, { nationId: 'wei', season: 7 });
        expect(first.ok).toBe(true);
        if (!first.ok) return;
        expect(first.result.free).toBe(true);
        expect(first.result.spent.gems).toBe(0);
        expect(await gemsOf(pair)).toBe(100);

        const second = await refresh(clock, pair, { nationId: 'shu', season: 7 });
        expect(second.ok).toBe(true);
        if (!second.ok) return;
        expect(second.result.spent.gems).toBe(60);
        expect(second.result.balance.gems).toBe(40);
        expect(await gemsOf(pair)).toBe(40);
    });

    it('同一 idemKey 重送不重複扣款', async () => {
        const { clock, pair } = await setup(200);
        await refresh(clock, pair, { nationId: 'wei', season: 7 });
        const key = uniq('k');
        const a = await refresh(clock, pair, { nationId: 'shu', season: 7 }, key);
        const b = await refresh(clock, pair, { nationId: 'shu', season: 7 }, key);
        expect(a.ok && b.ok).toBe(true);
        expect(await gemsOf(pair)).toBe(140);
    });

    it('gems 不足、同季同國第二次都拒絕且不扣款', async () => {
        const { clock, pair } = await setup(30);
        expect((await refresh(clock, pair, { nationId: 'wei', season: 7 })).ok).toBe(true);
        const again = await refresh(clock, pair, { nationId: 'wei', season: 7 });
        expect(again.ok).toBe(false);
        const poor = await refresh(clock, pair, { nationId: 'shu', season: 7 });
        expect(poor.ok).toBe(false);
        expect(await gemsOf(pair)).toBe(30);
    });

    it('客戶端自報價格被拒（多送欄位）', async () => {
        const { clock, pair } = await setup(100);
        const res = await refresh(clock, pair, { nationId: 'wei', season: 7, cost: 0, free: true });
        expect(res.ok).toBe(false);
        expect(await gemsOf(pair)).toBe(100);
    });

    it('免費次數照伺服器時鐘換日：隔日又免費', async () => {
        // 台北 23:55 開始，過 10 分鐘就換登入日（access token 還沒過期）
        const { clock, pair } = await setup(100, Date.UTC(2026, 10, 9, 15, 55));
        await runInDurableObject(stub(pair), async (inst: PlayerAuthority) => { inst.clock = clock; });
        expect((await refresh(clock, pair, { nationId: 'wei', season: 7 })).ok).toBe(true);
        clock.advance(10 * 60_000);
        const next = await refresh(clock, pair, { nationId: 'shu', season: 7 });
        expect(next.ok && next.result.free).toBe(true);
        expect(await gemsOf(pair)).toBe(100);
        await runInDurableObject(stub(pair), async (_i, state) => {
            const rows = state.storage.sql.exec('SELECT nation_id, season, cost_gems FROM rival_refresh ORDER BY created_at').toArray();
            expect(rows.map(r => `${r.nation_id}:${r.season}:${r.cost_gems}`)).toEqual(['wei:7:0', 'shu:7:0']);
        });
    });
});
