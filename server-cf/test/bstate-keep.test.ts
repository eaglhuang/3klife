/**
 * PROG-2-12712：舊版客戶端存檔少了整塊資料時，伺服器保留那一塊、記異常，不刪（總PM 12/26 15:20 天下征戰城池區塊）。
 * PROG-2-12713：保留清單放天下存檔七片（總PM 12/27 13:30 接受）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。保留只對「保留清單」裡的固定分片；名冊個別武將照舊可刪。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../../assets/scripts/shared/api/ApiProtocol';
import type { SaveFullResponse, SavePullResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { KEEP_WHEN_ABSENT } from '../src/do/BStateStore';
import { FakeClock, deps, post, uniq } from './helpers';

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}

async function call<T = unknown>(clock: FakeClock, pair: TokenPair, path: string, body: Record<string, unknown> = {}) {
    clock.advance(2_000);
    const res = await route(post(path, { v: 1, reqId: uniq('r'), clientTime: 0, ...body }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return (await res.json()) as ApiResult<T>;
}

const stub = (pair: TokenPair): DurableObjectStub<PlayerAuthority> => env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
const saveFull = (clock: FakeClock, pair: TokenPair, snapshot: unknown) =>
    call<SaveFullResponse>(clock, pair, '/api/v1/save/full', { cmd: 'save.full', args: { snapshot }, idemKey: uniq('s') });
const slices = (pair: TokenPair) => runInDurableObject(stub(pair), async (_i, state) =>
    state.storage.sql.exec<{ slice: string }>('SELECT slice FROM b_state ORDER BY slice').toArray().map((r) => r.slice));

async function setup(keep: readonly string[]) {
    const clock = new FakeClock();
    const pair = await login(clock);
    await runInDurableObject(stub(pair), async (inst: PlayerAuthority) => { inst.keepWhenAbsent = keep; });
    return { clock, pair };
}

const NEW = { savedAt: 1, roster: [{ id: 'guanyu' }, { id: 'zhangfei' }], questState: { active: ['q1'] }, marketListings: [{ id: 'm1' }] };
const WORLD_KEEP = ['world_cities', 'world_wars', 'world_pacts', 'world_lord_plans', 'world_officers', 'world_rulers', 'academy_year', 'world_city_owners', 'battle_claim'];
const OLD = { savedAt: 2, roster: [{ id: 'guanyu' }], questState: { active: ['q2'] } };

describe('舊版存檔少了整塊時保留伺服器那份（PROG-2-12712）', () => {
    it('保留清單＝天下存檔七片（總PM 12/27 接受；rivals 舊版也會寫，不放）', () => {
        expect([...KEEP_WHEN_ABSENT].sort()).toEqual([...WORLD_KEEP].sort());
    });

    it('在保留清單裡的分片：舊版存檔沒帶就保留，下載存檔時合回去；記一筆異常', async () => {
        const { clock, pair } = await setup(['market']);
        await saveFull(clock, pair, NEW);
        const r = await saveFull(clock, pair, OLD);
        expect(r.ok).toBe(true);
        expect(await slices(pair)).toContain('market');
        const pull = await call<SavePullResponse>(clock, pair, '/api/v1/save/pull');
        const snap = (pull.ok ? pull.result.snapshot : null) as Record<string, unknown>;
        expect(snap.marketListings).toEqual([{ id: 'm1' }]);
        expect(snap.questState).toEqual({ active: ['q2'] });
        const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM anomaly_log WHERE player_id = ? AND code = 'BSTATE_SLICE_KEPT'").bind(pair.playerId).first<{ n: number }>();
        expect(Number(n?.n)).toBe(1);
    });

    it('名冊個別武將照舊刪；不在保留清單的分片照舊刪', async () => {
        const { clock, pair } = await setup(['market']);
        await saveFull(clock, pair, { ...NEW, story: undefined, storyMeta: { a: 1 } });
        await saveFull(clock, pair, OLD);
        const s = await slices(pair);
        expect(s).not.toContain('roster:zhangfei');
        expect(s).not.toContain('story');
    });

    it('存檔有帶那一塊（就算內容變了）就照收，不用伺服器那份', async () => {
        const { clock, pair } = await setup(['market']);
        await saveFull(clock, pair, NEW);
        await saveFull(clock, pair, { ...OLD, marketListings: [] });
        const pull = await call<SavePullResponse>(clock, pair, '/api/v1/save/pull');
        expect(((pull.ok ? pull.result.snapshot : null) as Record<string, unknown>).marketListings).toEqual([]);
    });

    it('天下七片：舊版存檔沒帶就保留；新版寫空值（{}／[]／0）就照收，等於清空', async () => {
        const { clock, pair } = await setup(KEEP_WHEN_ABSENT);
        const world = { worldCities: { c1: { ownerId: 'player', garrison: 100 } }, worldWars: [{ warId: 'w1' }], pendingAcademyYearSeasons: 3 };
        await saveFull(clock, pair, { ...NEW, ...world });
        await saveFull(clock, pair, OLD);
        let pull = await call<SavePullResponse>(clock, pair, '/api/v1/save/pull');
        let snap = (pull.ok ? pull.result.snapshot : null) as Record<string, unknown>;
        expect(snap.worldCities).toEqual(world.worldCities);
        expect(snap.worldWars).toEqual(world.worldWars);
        expect(snap.pendingAcademyYearSeasons).toBe(3);
        await saveFull(clock, pair, { ...OLD, worldCities: {}, worldWars: [], pendingAcademyYearSeasons: 0 });
        pull = await call<SavePullResponse>(clock, pair, '/api/v1/save/pull');
        snap = (pull.ok ? pull.result.snapshot : null) as Record<string, unknown>;
        expect(snap.worldCities).toEqual({});
        expect(snap.worldWars).toEqual([]);
        expect(snap.pendingAcademyYearSeasons).toBe(0);
    });
});
