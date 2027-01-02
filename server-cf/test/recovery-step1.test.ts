/**
 * 帳號找回第 1 步（總PM 2027-01-02 12:17、13:08；使用者 1/2 14:05「寄出回信」）
 * 1. save.full 收 gzip：解壓時邊讀邊數，超過 1MB 回 E007，不存。
 * 2. 九個新欄位與不認得的欄位：存上去再拉下來一模一樣（一般與 gzip 都一樣）。
 * 3. 新手機用已綁定的 Google 身分登入（IDENTITY_SIGNIN=on 才開），拿回同一個帳號與整份存檔。
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../../assets/scripts/shared/api/ApiProtocol';
import type { SavePullResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route } from '../src/worker';
import { FakeClock, deps, post, uniq } from './helpers';

const on = { ...env, IDENTITY_SIGNIN: 'on' } as typeof env;

const NINE = {
    instructorShards: { zhuge: 12 },
    instructorPity: { pool1: 37 },
    instructorStory: ['ch1', 'ch2'],
    academySchoolId: 'school-3',
    minigameBest: { fishing: 820 },
    equipAffixes: { sword1: [{ k: 'atk', v: 3 }] },
    relicGrowth: { relic7: { lv: 4, xp: 91 } },
    caravanCargo: [{ item: 'silk', n: 5 }],
    besiegedCities: ['luoyang'],
};
const SNAP = { npcPlayerId: 'game-A', clearedStages: ['s1'], ...NINE, someFutureField: { nested: [1, 2, { x: 'y' }] } };

async function gz(text: string): Promise<ArrayBuffer> {
    return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
}

async function guest(clock: FakeClock, e = env, deviceId = uniq('dev')) {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId, platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), e, deps(clock));
    return { deviceId, pair: ((await res.json()) as { result: TokenPair }).result };
}

async function call<T>(clock: FakeClock, pair: TokenPair, path: string, body: Record<string, unknown>, e = env) {
    clock.advance(2_000);
    const res = await route(post(path, { v: 1, reqId: uniq('r'), clientTime: 0, ...body }, { authorization: `Bearer ${pair.accessToken}` }), e, deps(clock));
    return { status: res.status, body: (await res.json()) as ApiResult<T> & { errorCode?: string } };
}

async function saveGz(clock: FakeClock, pair: TokenPair, payload: unknown) {
    clock.advance(2_000);
    const text = JSON.stringify({ v: 1, reqId: uniq('r'), clientTime: 0, cmd: 'save.full', args: { snapshot: payload }, idemKey: uniq('s') });
    const req = new Request('https://api.test/api/v1/save/full', {
        method: 'POST', body: await gz(text),
        headers: { 'content-type': 'application/json', 'content-encoding': 'gzip', authorization: `Bearer ${pair.accessToken}` },
    });
    const res = await route(req, env, deps(clock));
    return { status: res.status, body: (await res.json()) as { ok: boolean; errorCode?: string } };
}

const pull = async (clock: FakeClock, pair: TokenPair, e = env) => {
    const p = await call<SavePullResponse>(clock, pair, '/api/v1/save/pull', { sinceRev: 0 }, e);
    return p.body.ok ? p.body.result.snapshot : undefined;
};

describe('帳號找回第 1 步：整份存檔雲端備份', () => {
    it('九個新欄位與不認得的欄位：存上去再拉下來一模一樣', async () => {
        const clock = new FakeClock();
        const { pair } = await guest(clock);
        expect((await call(clock, pair, '/api/v1/save/full', { cmd: 'save.full', args: { snapshot: SNAP }, idemKey: uniq('s') })).body.ok).toBe(true);
        expect(await pull(clock, pair)).toEqual(SNAP);
    });

    it('收 gzip 存檔：解開後一模一樣', async () => {
        const clock = new FakeClock();
        const { pair } = await guest(clock);
        const r = await saveGz(clock, pair, SNAP);
        expect(r.body.ok).toBe(true);
        expect(await pull(clock, pair)).toEqual(SNAP);
    });

    it('gzip 解開後超過 1MB：回 E007，不存', async () => {
        const clock = new FakeClock();
        const { pair } = await guest(clock);
        const big = { ...SNAP, pad: 'a'.repeat(1_100_000) };
        const r = await saveGz(clock, pair, big);
        expect(r.status).toBe(413);
        expect(r.body.errorCode).toBe('E007');
        expect(await pull(clock, pair)).toBeNull();
    });

    it('總PM 給的最壞大小（九類約 51KB＋第 1 年 118KB）放得下', async () => {
        const clock = new FakeClock();
        const { pair } = await guest(clock);
        const worst = { ...SNAP, pad: 'x'.repeat(170_000) };
        expect((await saveGz(clock, pair, worst)).body.ok).toBe(true);
    });
});

describe('帳號找回第 1 步：新手機用已綁定的 Google 身分登入', () => {
    it('預設關閉：回 E104', async () => {
        const clock = new FakeClock();
        const res = await route(post('/api/v1/auth/signin', { v: 1, provider: 'google', credential: 'ok:x', deviceId: uniq('dev'), platform: 'android' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
        expect(((await res.json()) as { errorCode?: string }).errorCode).toBe('E104');
    });

    it('舊手機綁過 Google，新手機登入拿回同一個帳號與整份存檔', async () => {
        const clock = new FakeClock();
        const sub = uniq('sub');
        const old = await guest(clock, on);
        await call(clock, old.pair, '/api/v1/save/full', { cmd: 'save.full', args: { snapshot: SNAP }, idemKey: uniq('s') }, on);
        expect((await call(clock, old.pair, '/api/v1/auth/link', { provider: 'google', credential: `ok:${sub}`, deviceId: old.deviceId, platform: 'android' }, on)).body.ok).toBe(true);

        const newDevice = uniq('dev');
        const res = await route(post('/api/v1/auth/signin', { v: 1, provider: 'google', credential: `ok:${sub}`, deviceId: newDevice, platform: 'ios' }, { 'cf-connecting-ip': uniq('ip') }), on, deps(clock));
        const body = (await res.json()) as { ok: boolean; result: TokenPair };
        expect(body.ok).toBe(true);
        expect(body.result.playerId).toBe(old.pair.playerId);
        expect(await pull(clock, body.result, on)).toEqual(SNAP);
    });

    it('新手機先玩了訪客，再登入已綁的帳號：這台改接到綁定的帳號', async () => {
        const clock = new FakeClock();
        const sub = uniq('sub');
        const old = await guest(clock, on);
        await call(clock, old.pair, '/api/v1/auth/link', { provider: 'google', credential: `ok:${sub}`, deviceId: old.deviceId, platform: 'android' }, on);
        const fresh = await guest(clock, on);
        expect(fresh.pair.playerId).not.toBe(old.pair.playerId);
        const res = await route(post('/api/v1/auth/signin', { v: 1, provider: 'google', credential: `ok:${sub}`, deviceId: fresh.deviceId, platform: 'android' }, { 'cf-connecting-ip': uniq('ip') }), on, deps(clock));
        expect(((await res.json()) as { result: TokenPair }).result.playerId).toBe(old.pair.playerId);
        const again = await guest(clock, on, fresh.deviceId);
        expect(again.pair.playerId).toBe(old.pair.playerId);
    });

    it('沒綁過的 Google 身分或憑證無效：不發權杖', async () => {
        const clock = new FakeClock();
        const none = await route(post('/api/v1/auth/signin', { v: 1, provider: 'google', credential: `ok:${uniq('nobody')}`, deviceId: uniq('dev'), platform: 'android' }, { 'cf-connecting-ip': uniq('ip') }), on, deps(clock));
        expect(((await none.json()) as { errorCode?: string }).errorCode).toBe('E795');
        const bad = await route(post('/api/v1/auth/signin', { v: 1, provider: 'google', credential: 'bad', deviceId: uniq('dev'), platform: 'android' }, { 'cf-connecting-ip': uniq('ip') }), on, deps(clock));
        expect(((await bad.json()) as { errorCode?: string }).errorCode).toBe('E791');
    });
});
