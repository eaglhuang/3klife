/**
 * PROG-2-12540～12542：使用者 2026-12-20 對總PM 裁定信回「都對，照改」。
 * (a) gems 池十連 1350；(b) 限定池與 gems 池天命兌換改由伺服器扣款與驗證；(c) 舊紅顏保底搬到伺服器保底，不歸零。
 * 先寫測試：純函式（輪替焦點、兌換、舊保底匯入）與 /api/v1/cmd 實跑。
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../../assets/scripts/shared/api/ApiProtocol';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { configVerOf, serverConfigObjectKey, SERVER_CONFIG_BUNDLE_VERSION, type ServerConfigBundle } from '../../assets/scripts/shared/api/ServerConfigBundle';
import { normalizeRewardConfig } from '../../assets/scripts/shared/reward/RewardConfig';
import { route } from '../src/worker';
import { planLegacyPityImport, planServerRedeem, planServerRoll } from '../src/commands/ServerGacha';
import { clearServerConfigCache } from '../src/config/ServerConfig';
import { FakeClock, deps, post, uniq } from './helpers';

const DAY = 86_400_000;
const general = (id: string, tier: string, group?: string) => ({ id, tier, weight: 1, ...(group ? { group } : {}), effect: { kind: 'general', generalId: id } });

const BUNDLE: ServerConfigBundle = {
    v: SERVER_CONFIG_BUNDLE_VERSION,
    reward: normalizeRewardConfig({
        pools: [
            {
                // 限定池：只出 SSR，且 SSR 全給 up 群組 → 每一抽都是本期焦點
                id: 'POOL_L', currency: ['gems'], tiers: ['SSR'], sources: ['shop'], maxCount: 10,
                entries: [general('a', 'SSR', 'normal'), general('b', 'SSR', 'normal')],
                tierGroups: { SSR: [{ group: 'up', share: 1 }] },
                rotation: { anchorMs: 0, periodDays: 7, generalIds: ['a', 'b'] },
                price: { gems: { single: 150, ten: 1350 } },
            },
            {
                id: 'POOL_G', currency: ['gems'], tiers: ['R', 'SSR'], sources: ['shop'], maxCount: 10,
                entries: [general('r1', 'R'), general('s1', 'SSR')],
                price: { gems: { single: 150, ten: 1350 } },
                tallies: [{ counterKey: 'g.pulls', creditEvery: 10, spentKey: 'g.spent' }],
                pity: [{ counterKey: 'g.ssr', tier: 'SSR', hard: { count: 90, guaranteeTier: 'SSR' } }],
                acceptsLegacyPity: true,
            },
            { id: 'POOL_BRONZE', currency: ['bronze'], tiers: ['R'], sources: ['shop'], entries: [general('r1', 'R')], acceptsLegacyPity: true },
        ],
        bundles: [],
    }),
};
const VER = configVerOf(BUNDLE);
const SEED = '00'.repeat(32);

describe('限定池輪替焦點由伺服器時間決定（PROG-2-12541）', () => {
    it('第一週焦點 a、第二週 b、第三週回到 a；十連扣 1350', () => {
        const at = (ms: number) => planServerRoll({ poolId: 'POOL_L', count: 10, grantKey: 'k' }, BUNDLE, {}, SEED, ms);
        const w1 = at(1 * DAY);
        expect(w1.ok).toBe(true);
        if (!w1.ok) return;
        expect(w1.plan.cost).toBe(1350);
        expect(new Set(w1.plan.items.map((i) => i.effect.generalId))).toEqual(new Set(['a']));
        const w2 = at(8 * DAY);
        expect(w2.ok && w2.plan.items.every((i) => i.effect.generalId === 'b')).toBe(true);
        const w3 = at(15 * DAY);
        expect(w3.ok && w3.plan.items.every((i) => i.effect.generalId === 'a')).toBe(true);
    });

    it('十連用券抵掉幾抽：剩下的每抽照十連價 ÷ 10；十抽或亂帶值不收', () => {
        const at = (count: number, tenPull: unknown) => planServerRoll({ poolId: 'POOL_G', count, grantKey: 'k', tenPull }, BUNDLE, {}, SEED, 1);
        const r9 = at(9, true);
        expect(r9.ok && r9.plan.cost).toBe(1215);
        const r1 = at(1, true);
        expect(r1.ok && r1.plan.cost).toBe(135);
        for (const bad of [at(10, true), at(7, 'yes'), at(7, false)]) expect(bad.ok ? '' : bad.err.code).toBe('E001');
    });

    it('還沒到起算時刻：池未開放（E322），不抽、不扣', () => {
        const res = planServerRoll({ poolId: 'POOL_L', count: 1, grantKey: 'k' }, { ...BUNDLE, reward: { ...BUNDLE.reward, pools: BUNDLE.reward.pools.map((p) => (p.id === 'POOL_L' ? { ...p, rotation: { ...p.rotation!, anchorMs: 10 * DAY } } : p)) } }, {}, SEED, 1 * DAY);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.err.code).toBe('E322');
    });

    it('客戶端不能指定焦點或時間（多帶欄位回 E103）', () => {
        const res = planServerRoll({ poolId: 'POOL_L', count: 1, grantKey: 'k', focus: 'b' }, BUNDLE, {}, SEED, 1 * DAY);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.err.code).toBe('E103');
    });

    it('抽完回傳本池所有計數（含天命累計），客戶端照它顯示', () => {
        const res = planServerRoll({ poolId: 'POOL_G', count: 10, grantKey: 'k' }, BUNDLE, { 'g.pulls': 5, other: 9 }, SEED, 1 * DAY);
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(res.plan.counters['g.pulls']).toBe(15);
        expect(res.plan.counters.other).toBeUndefined();
        expect(res.plan.tallies[0].credits).toBe(1);
    });
});

describe('gems 池天命兌換由伺服器扣資格、驗目標（PROG-2-12541）', () => {
    it('資格夠且目標是本池 SSR：已兌換次數 +1', () => {
        const res = planServerRedeem({ poolId: 'POOL_G', grantKey: 'r', targetId: 's1' }, BUNDLE, { 'g.pulls': 25, 'g.spent': 1 });
        expect(res.ok).toBe(true);
        if (res.ok) {
            expect(res.plan.counters['g.spent']).toBe(2);
            expect(res.plan.tally.credits).toBe(0);
        }
    });

    it('資格不足回 E323；目標不是本池 SSR 回 E320；不收 gems 的池回 E105', () => {
        const noCredit = planServerRedeem({ poolId: 'POOL_G', grantKey: 'r', targetId: 's1' }, BUNDLE, { 'g.pulls': 9 });
        expect(!noCredit.ok && noCredit.err.code).toBe('E323');
        const notSsr = planServerRedeem({ poolId: 'POOL_G', grantKey: 'r', targetId: 'r1' }, BUNDLE, { 'g.pulls': 25 });
        expect(!notSsr.ok && notSsr.err.code).toBe('E320');
        const bronze = planServerRedeem({ poolId: 'POOL_BRONZE', grantKey: 'r', targetId: 'r1' }, BUNDLE, {});
        expect(!bronze.ok && bronze.err.code).toBe('E105');
    });
});

describe('舊紅顏保底搬到伺服器（PROG-2-12542）', () => {
    it('只收標記的池、只收本池計數；保底截在硬保底前一抽、累計截在兌換門檻前一抽，已兌換次數不收', () => {
        const res = planLegacyPityImport({ poolId: 'POOL_G', counters: { 'g.ssr': 500, 'g.pulls': 999, 'g.spent': 3, other: 7 } }, BUNDLE, {}, false);
        expect(res.ok).toBe(true);
        if (res.ok) expect(res.plan.write).toEqual({ 'g.ssr': 89, 'g.pulls': 9 });
    });

    it('伺服器已經有值的 key 不覆蓋；伺服器已在這池抽過就不收（回 imported=false）', () => {
        const keep = planLegacyPityImport({ poolId: 'POOL_G', counters: { 'g.ssr': 40, 'g.pulls': 5 } }, BUNDLE, { 'g.ssr': 3 }, false);
        expect(keep.ok && keep.plan.write).toEqual({ 'g.pulls': 5 });
        const late = planLegacyPityImport({ poolId: 'POOL_G', counters: { 'g.ssr': 40 } }, BUNDLE, {}, true);
        expect(late.ok && late.plan.write).toEqual({});
    });

    it('不收 gems 的池回 E105；沒標記的池回 E105', () => {
        const bronze = planLegacyPityImport({ poolId: 'POOL_BRONZE', counters: {} }, BUNDLE, {}, false);
        expect(!bronze.ok && bronze.err.code).toBe('E105');
        const limited = planLegacyPityImport({ poolId: 'POOL_L', counters: {} }, BUNDLE, {}, false);
        expect(!limited.ok && limited.err.code).toBe('E105');
    });
});

// ── 實跑 /api/v1/cmd ──

async function login(clock: FakeClock): Promise<TokenPair> {
    clearServerConfigCache();
    await env.CONTENT.put(serverConfigObjectKey(VER), JSON.stringify(BUNDLE));
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    const guest = ((await res.json()) as { result: TokenPair }).result;
    const l = await route(post('/api/v1/auth/link', { v: 1, provider: 'google', credential: `ok:${uniq('sub')}`, deviceId: 'x', platform: 'android' }, { authorization: `Bearer ${guest.accessToken}` }), env, deps(clock));
    const pair = ((await l.json()) as { result: TokenPair }).result;
    await env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId)).grant({ source: 'google', refKind: 'receipt', refId: uniq('rc'), productId: 'gems_test', grant: { gems: 5000 } });
    return pair;
}

async function cmd<T>(clock: FakeClock, pair: TokenPair, name: string, args: Record<string, unknown>, idemKey = uniq('k')) {
    clock.advance(2_000);
    const body = { v: 1, reqId: uniq('r'), clientTime: 0, cmd: name, args, idemKey, configVer: VER };
    const res = await route(post('/api/v1/cmd', body, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return (await res.json()) as ApiResult<T>;
}

describe('/api/v1/cmd 實跑（PROG-2-12541、12532）', () => {
    it('匯入舊保底一次後，第一次伺服器抽從匯入值往上累計；第二次匯入不再生效', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const first = await cmd<{ imported: boolean; written: Record<string, number> }>(clock, pair, 'reward.importLegacyPity', { poolId: 'POOL_G', counters: { 'g.pulls': 8 } });
        expect(first.ok).toBe(true);
        if (first.ok) expect(first.result.written).toEqual({ 'g.pulls': 8 });
        const again = await cmd<{ imported: boolean }>(clock, pair, 'reward.importLegacyPity', { poolId: 'POOL_G', counters: { 'g.pulls': 9 } });
        expect(again.ok && again.result.imported).toBe(false);
        const roll = await cmd<{ counters: Record<string, number>; spent: Record<string, number> }>(clock, pair, 'reward.roll', { poolId: 'POOL_G', count: 10, grantKey: uniq('g'), source: { kind: 'shop' } });
        expect(roll.ok).toBe(true);
        if (roll.ok) {
            expect(roll.result.spent.gems).toBe(1350);
            expect(roll.result.counters['g.pulls']).toBe(18);
        }
        const redeem = await cmd<{ counters: Record<string, number> }>(clock, pair, 'reward.pity.redeem', { poolId: 'POOL_G', grantKey: uniq('rd'), targetId: 's1' });
        expect(redeem.ok).toBe(true);
        if (redeem.ok) expect(redeem.result.counters['g.spent']).toBe(1);
        const twice = await cmd(clock, pair, 'reward.pity.redeem', { poolId: 'POOL_G', grantKey: uniq('rd'), targetId: 's1' });
        expect(!twice.ok && twice.errorCode).toBe('E323');
    });

    it('限定池用伺服器時間抽：結果都是本期焦點', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const roll = await cmd<{ items: Array<{ effect: { generalId: string } }> }>(clock, pair, 'reward.roll', { poolId: 'POOL_L', count: 1, grantKey: uniq('g'), source: { kind: 'shop' } });
        expect(roll.ok).toBe(true);
        if (roll.ok) {
            const weeks = Math.floor(Date.now() / (7 * DAY));
            expect(roll.result.items[0].effect.generalId).toBe(weeks % 2 === 0 ? 'a' : 'b');
        }
    });
});
