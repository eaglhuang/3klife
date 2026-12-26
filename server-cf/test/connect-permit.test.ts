/**
 * PROG-2-12704：強制連線開關第 0 階段——伺服器固定回「可離線」（離線防弊規格書第 19 章第 9 點）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { connectModeFor, normalizeConnectPermit } from '../../assets/scripts/shared/net/ConnectPermit';
import { route } from '../src/worker';
import { FakeClock, deps, post, uniq } from './helpers';

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}

describe('POST /api/v1/connect/permit', () => {
    it('登入後拿到合格許可，內容是「可離線」、簽章欄空、發放時間是伺服器時間', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const res = await route(post('/api/v1/connect/permit', { v: 1, reqId: 'p1' }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
        expect(res.status).toBe(200);
        const body = (await res.json()) as { ok: boolean; result: unknown };
        expect(body.ok).toBe(true);
        const permit = normalizeConnectPermit(body.result);
        expect(permit).not.toBeNull();
        expect(permit!.sig).toBe('');
        expect(permit!.issuedAt).toBe(clock.now());
        expect(connectModeFor(permit!, { system: 'box', version: '1', playerId: pair.playerId })).toBe('offline-ok');
    });

    it('沒權杖不給', async () => {
        const res = await route(post('/api/v1/connect/permit', { v: 1, reqId: 'p2' }), env, deps(new FakeClock()));
        expect(((await res.json()) as { ok: boolean }).ok).toBe(false);
    });
});
