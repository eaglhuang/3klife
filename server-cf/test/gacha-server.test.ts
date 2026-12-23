/**
 * PROG-2-12527：伺服器抽 gems 池（使用者 2026-12-20 選「收 gems 的轉蛋池改由伺服器抽」「拆成兩個池」）。
 * reward.roll 走 /api/v1/cmd：伺服器依配表包的價格扣 gems、用伺服器的種子與保底抽、寫抽獎紀錄；客戶端不能自報價格或保底。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../../assets/scripts/shared/api/ApiProtocol';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { configVerOf, serverConfigObjectKey, SERVER_CONFIG_BUNDLE_VERSION, type ServerConfigBundle } from '../../assets/scripts/shared/api/ServerConfigBundle';
import { normalizeRewardConfig } from '../../assets/scripts/shared/reward/RewardConfig';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { clearServerConfigCache } from '../src/config/ServerConfig';
import { FakeClock, deps, post, uniq } from './helpers';

const entries = [
    { id: 'r1', tier: 'R', weight: 100, effect: { kind: 'general', generalId: 'r1' } },
    { id: 's1', tier: 'SR', weight: 1, effect: { kind: 'general', generalId: 's1' } },
];
const BUNDLE: ServerConfigBundle = {
    v: SERVER_CONFIG_BUNDLE_VERSION,
    reward: normalizeRewardConfig({
        pools: [
            {
                id: 'POOL_G', currency: ['gems'], tiers: ['R', 'SR'], sources: ['shop'], maxCount: 10, entries,
                price: { gems: { single: 150, ten: 1500 } },
                pity: [{ counterKey: 'g.sr', tier: 'SR', hard: { count: 3, guaranteeTier: 'SR' } }],
            },
            { id: 'POOL_BRONZE', currency: ['bronze'], tiers: ['R', 'SR'], sources: ['shop'], entries, price: { bronze: { single: 150, ten: 1500 } } },
            { id: 'POOL_NOPRICE', currency: ['gems'], tiers: ['R', 'SR'], sources: ['shop'], entries },
        ],
        bundles: [],
    }),
};
const VER = configVerOf(BUNDLE);

async function publish(): Promise<void> {
    clearServerConfigCache();
    await env.CONTENT.put(serverConfigObjectKey(VER), JSON.stringify(BUNDLE));
}

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    const guest = ((await res.json()) as { result: TokenPair }).result;
    // 付款相關命令要先綁帳號（E795）
    const l = await route(post('/api/v1/auth/link', { v: 1, provider: 'google', credential: `ok:${uniq('sub')}`, deviceId: 'x', platform: 'android' }, { authorization: `Bearer ${guest.accessToken}` }), env, deps(clock));
    return ((await l.json()) as { result: TokenPair }).result;
}

function stub(pair: TokenPair): DurableObjectStub<PlayerAuthority> {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
}

interface RollResult {
    grantKey: string; poolId: string; count: number; spent: Record<string, number>;
    items: Array<{ entryId: string; tier: string; effect: Record<string, unknown> }>;
    pities: Array<{ counterKey: string; counter: number }>;
}

async function roll(clock: FakeClock, pair: TokenPair, args: Record<string, unknown>, opts: { idemKey?: string; configVer?: string } = {}) {
    clock.advance(2_000);
    const body = { v: 1, reqId: uniq('r'), clientTime: 0, cmd: 'reward.roll', args: { grantKey: uniq('g'), source: { kind: 'shop', ref: 'x' }, ...args }, idemKey: opts.idemKey ?? uniq('k'), configVer: opts.configVer ?? VER };
    const res = await route(post('/api/v1/cmd', body, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return (await res.json()) as ApiResult<RollResult>;
}

async function setup(gems: number) {
    await publish();
    const clock = new FakeClock();
    const pair = await login(clock);
    if (gems > 0) await stub(pair).grant({ source: 'google', refKind: 'receipt', refId: uniq('rc'), productId: 'gems_test', grant: { gems } });
    return { clock, pair };
}

async function gemsOf(pair: TokenPair): Promise<number> {
    return (await stub(pair).walletInfo()).balance.gems ?? 0;
}

describe('伺服器抽 gems 池（PROG-2-12527）', () => {
    it('十連：照配表價格扣 1500 gems、回 10 個項目、保底存在伺服器、寫抽獎紀錄', async () => {
        const { clock, pair } = await setup(2000);
        const res = await roll(clock, pair, { poolId: 'POOL_G', count: 10 });
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(res.result).toMatchObject({ poolId: 'POOL_G', count: 10, spent: { gems: 1500 } });
        expect(res.result.items).toHaveLength(10);
        expect(await gemsOf(pair)).toBe(500);
        await runInDurableObject(stub(pair), async (_i, state) => {
            const g = state.storage.sql.exec<{ pool_id: string; count: number }>('SELECT pool_id, count FROM server_grant').toArray();
            expect(g).toEqual([{ pool_id: 'POOL_G', count: 10 }]);
            expect(state.storage.sql.exec("SELECT value FROM reward_pity WHERE counter_key = 'g.sr'").toArray()).toHaveLength(1);
        });
    });

    it('保底由伺服器累計：連三次單抽沒出 SR，第三抽必出 SR', async () => {
        const { clock, pair } = await setup(1000);
        const tiers: string[] = [];
        for (let i = 0; i < 6; i++) {
            const res = await roll(clock, pair, { poolId: 'POOL_G', count: 1 });
            expect(res.ok).toBe(true);
            if (res.ok) tiers.push(res.result.items[0].tier);
        }
        // 每三抽內至少一個 SR（硬保底 3）
        for (let i = 0; i + 3 <= tiers.length; i++) expect(tiers.slice(i, i + 3)).toContain('SR');
    });

    it('gems 不足：回 E301，不扣款、保底不動、沒有抽獎紀錄', async () => {
        const { clock, pair } = await setup(100);
        const res = await roll(clock, pair, { poolId: 'POOL_G', count: 1 });
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.errorCode).toBe('E301');
        expect(await gemsOf(pair)).toBe(100);
        await runInDurableObject(stub(pair), async (_i, state) => {
            expect(state.storage.sql.exec('SELECT 1 FROM server_grant').toArray()).toHaveLength(0);
            expect(state.storage.sql.exec('SELECT 1 FROM reward_pity').toArray()).toHaveLength(0);
        });
    });

    it('同 idemKey 重送：回原結果、只扣一次', async () => {
        const { clock, pair } = await setup(500);
        const a = await roll(clock, pair, { poolId: 'POOL_G', count: 1 }, { idemKey: 'same-key' });
        const b = await roll(clock, pair, { poolId: 'POOL_G', count: 1 }, { idemKey: 'same-key' });
        expect(a.ok && b.ok).toBe(true);
        if (a.ok && b.ok) expect(b.result.items).toEqual(a.result.items);
        expect(await gemsOf(pair)).toBe(350);
    });

    it('不收 gems 的池（銅錢池）：E105，請本機抽', async () => {
        const { clock, pair } = await setup(500);
        const res = await roll(clock, pair, { poolId: 'POOL_BRONZE', count: 1 });
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.errorCode).toBe('E105');
        expect(await gemsOf(pair)).toBe(500);
    });

    it('配表沒有 gems 價格：不抽（E105），不扣款', async () => {
        const { clock, pair } = await setup(500);
        const res = await roll(clock, pair, { poolId: 'POOL_NOPRICE', count: 1 });
        expect(res.ok).toBe(false);
        expect(await gemsOf(pair)).toBe(500);
    });

    it('配表版本查不到：E703，不扣款', async () => {
        const { clock, pair } = await setup(500);
        const res = await roll(clock, pair, { poolId: 'POOL_G', count: 1 }, { configVer: 'cfg1-ffffffffffffffff' });
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.errorCode).toBe('E703');
        expect(await gemsOf(pair)).toBe(500);
    });

    it('客戶端帶的多餘參數（自報價格）一律拒收', async () => {
        const { clock, pair } = await setup(500);
        const res = await roll(clock, pair, { poolId: 'POOL_G', count: 1, cost: 0 });
        expect(res.ok).toBe(false);
        expect(await gemsOf(pair)).toBe(500);
    });

    it('同時送三筆單抽、配表要重新讀取：保底照樣逐抽累計，三抽內必出 SR', async () => {
        const { clock, pair } = await setup(1000);
        clearServerConfigCache();
        const all = await Promise.all([1, 2, 3].map(() => roll(clock, pair, { poolId: 'POOL_G', count: 1 })));
        expect(all.every((r) => r.ok)).toBe(true);
        expect(all.map((r) => (r.ok ? r.result.items[0].tier : ''))).toContain('SR');
        expect(await gemsOf(pair)).toBe(1000 - 3 * 150);
    });

    it('同一筆同時重送兩次、配表要重新讀取：只扣一次，兩邊拿到同一個結果', async () => {
        const { clock, pair } = await setup(500);
        clearServerConfigCache();
        const send = () => roll(clock, pair, { poolId: 'POOL_G', count: 1, grantKey: 'same-grant' }, { idemKey: 'same-race' });
        const [a, b] = await Promise.all([send(), send()]);
        expect(a.ok && b.ok).toBe(true);
        if (a.ok && b.ok) expect(b.result.items).toEqual(a.result.items);
        expect(await gemsOf(pair)).toBe(350);
    });
});
