/**
 * PROG-2-12719 跨裝置測試（總PM 12/30 01:58：#5427 併之前補跨裝置測試）。
 * 同一個帳號在兩台手機間：
 * - A 台存了城主字串，B 台下載拿得到（短字串照大地圖組規則也收）。
 * - B 台是還沒有城主欄位的舊版，存檔時沒帶這一塊：伺服器保留 A 台那份，A 台再下載不會丟。
 * - 新版寫空值（null）才清掉，不靠「不送」。
 * 目前沒有「同一身分在第二台登入」的端點，兩台用同一組權杖模擬（換手機接回後的狀態）。
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../../assets/scripts/shared/api/ApiProtocol';
import type { SavePullResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route } from '../src/worker';
import { FakeClock, deps, post, uniq } from './helpers';

async function guest(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}
async function call<T>(clock: FakeClock, pair: TokenPair, path: string, body: Record<string, unknown> = {}) {
    clock.advance(2_000);
    const res = await route(post(path, { v: 1, reqId: uniq('r'), clientTime: 0, ...body }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return (await res.json()) as ApiResult<T>;
}
const upload = (clock: FakeClock, pair: TokenPair, snapshot: unknown) => call(clock, pair, '/api/v1/save/full', { cmd: 'save.full', args: { snapshot }, idemKey: uniq('s') });
const pullOwners = async (clock: FakeClock, pair: TokenPair) => {
    const r = await call<SavePullResponse>(clock, pair, '/api/v1/save/pull');
    return ((r.ok ? r.result.snapshot : null) as { worldCityOwners?: unknown } | null)?.worldCityOwners;
};
const SHORT = 'W1:' + 'PPw-';

describe('worldCityOwners 跨裝置（PROG-2-12719）', () => {
    it('A 台存的城主字串（短字串也算），B 台下載拿得到', async () => {
        const clock = new FakeClock();
        const pair = await guest(clock);
        expect((await upload(clock, pair, { savedAt: 1, roster: [{ id: 'guanyu' }], worldCityOwners: SHORT })).ok).toBe(true);
        expect(await pullOwners(clock, pair)).toBe(SHORT);
    });

    it('B 台是舊版、沒帶城主欄位：伺服器保留 A 台那份，A 台再下載不會丟', async () => {
        const clock = new FakeClock();
        const pair = await guest(clock);
        await upload(clock, pair, { savedAt: 1, roster: [{ id: 'guanyu' }], worldCityOwners: SHORT });
        expect((await upload(clock, pair, { savedAt: 2, roster: [{ id: 'guanyu' }] })).ok).toBe(true);
        expect(await pullOwners(clock, pair)).toBe(SHORT);
    });

    it('新版明確寫空值才清掉', async () => {
        const clock = new FakeClock();
        const pair = await guest(clock);
        await upload(clock, pair, { savedAt: 1, roster: [{ id: 'guanyu' }], worldCityOwners: SHORT });
        expect((await upload(clock, pair, { savedAt: 2, roster: [{ id: 'guanyu' }], worldCityOwners: null })).ok).toBe(true);
        expect(await pullOwners(clock, pair)).toBeNull();
    });
});
