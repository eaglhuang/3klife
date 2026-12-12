import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route } from '../src/worker';
import { sha256Hex } from '../src/auth/tokens';
import { FakeClock, deps, post, uniq } from './helpers';

type Ok<T> = { ok: true; result: T };
type Fail = { ok: false; errorCode: string };

async function guest(clock: FakeClock, opts: { deviceId?: string; platform?: string; ip?: string } = {}) {
    const deviceId = opts.deviceId ?? uniq('dev');
    const res = await route(
        post('/api/v1/auth/guest', { v: 1, reqId: 'g', deviceId, platform: opts.platform ?? 'android', clientVersion: '1.0.0' }, { 'cf-connecting-ip': opts.ip ?? uniq('ip') }),
        env,
        deps(clock),
    );
    return { res, deviceId, body: (await res.clone().json()) as Ok<TokenPair> | Fail };
}

function pairOf(body: Ok<TokenPair> | Fail): TokenPair {
    if (!body.ok) throw new Error(`guest failed ${body.errorCode}`);
    return body.result;
}

describe('訪客帳號與 JWT（PROG-2-11666，SRV-06 第 5.1 節）', () => {
    it('同一個 deviceId 第二次登入回原帳號，不開新帳號', async () => {
        const clock = new FakeClock();
        const a = await guest(clock);
        const b = await guest(clock, { deviceId: a.deviceId });
        expect(pairOf(b.body).playerId).toBe(pairOf(a.body).playerId);
        expect(pairOf(a.body).playerId).toMatch(/^p_[0-9A-HJKMNP-TV-Z]{26}$/);
        const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM devices WHERE device_id = ?').bind(a.deviceId).first<{ n: number }>();
        expect(count?.n).toBe(1);
    });

    it('更新權杖只存雜湊，不存明文', async () => {
        const clock = new FakeClock();
        const { body } = await guest(clock);
        const pair = pairOf(body);
        const plain = await env.DB.prepare('SELECT COUNT(*) AS n FROM refresh_tokens WHERE token_hash = ?').bind(pair.refreshToken).first<{ n: number }>();
        const hashed = await env.DB.prepare('SELECT COUNT(*) AS n FROM refresh_tokens WHERE token_hash = ?').bind(await sha256Hex(pair.refreshToken)).first<{ n: number }>();
        expect(plain?.n).toBe(0);
        expect(hashed?.n).toBe(1);
    });

    it('TC-SRV-AUTH-02 訪客註冊同一 IP 超量 → 429＋E008，換 IP 不受影響', async () => {
        const clock = new FakeClock();
        const ip = uniq('ip-flood');
        const statuses: number[] = [];
        let last: Response | undefined;
        for (let k = 0; k < 12; k++) {
            last = (await guest(clock, { ip })).res;
            statuses.push(last.status);
        }
        expect(statuses.slice(0, 10).every(s => s === 200)).toBe(true);
        expect(statuses[10]).toBe(429);
        const body = (await last!.json()) as { errorCode: string; detail: { scope: string; class: string; retryAfterMs: number } };
        expect(body.errorCode).toBe('E008');
        expect(body.detail).toMatchObject({ scope: 'route', class: 'auth' });
        expect(body.detail.retryAfterMs).toBeGreaterThanOrEqual(10_000);
        expect(last!.headers.get('retry-after')).not.toBeNull();
        expect((await guest(clock, { ip: uniq('ip-other') })).res.status).toBe(200);
    });

    it('TC-SRV-AUTH-03 存取權杖過期 → E790（401）；refresh 後用新權杖重送就過了 JWT 這關', async () => {
        const clock = new FakeClock();
        const { body, deviceId } = await guest(clock);
        const pair = pairOf(body);
        clock.advance(15 * 60 * 1000 + 1);
        const call = (token: string) =>
            route(post('/api/v1/query', { v: 1, reqId: 'q1', idemKey: 'idem-auth-03', cmd: 'wallet.get', args: {}, clientTime: 0 }, { authorization: `Bearer ${token}` }), env, deps(clock));
        const expired = await call(pair.accessToken);
        expect(expired.status).toBe(401);
        expect(((await expired.json()) as Fail).errorCode).toBe('E790');

        const refreshed = await route(post('/api/v1/auth/refresh', { v: 1, refreshToken: pair.refreshToken, deviceId }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
        expect(refreshed.status).toBe(200);
        const next = ((await refreshed.json()) as Ok<TokenPair>).result;
        expect(next.refreshToken).not.toBe(pair.refreshToken);
        const retried = await call(next.accessToken);
        // 同一個 idemKey 重送的冪等行為由 PROG-2-11667／11668 接上；這裡驗證已通過 JWT 與限流、進到 PlayerAuthority
        expect(retried.status).not.toBe(401);
        expect(((await retried.json()) as Fail).errorCode).toBe('E104');
    });

    it('簽章被竄改 → E791（401）', async () => {
        const clock = new FakeClock();
        const pair = pairOf((await guest(clock)).body);
        const parts = pair.accessToken.split('.');
        const forged = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -2)}AA`;
        const res = await route(post('/api/v1/query', { v: 1, reqId: 'q' }, { authorization: `Bearer ${forged}` }), env, deps(clock));
        expect(res.status).toBe(401);
        expect(((await res.json()) as Fail).errorCode).toBe('E791');
    });

    it('TC-SRV-AUTH-04 更新權杖重複使用 → E792，該帳號所有更新權杖作廢並寫異常紀錄', async () => {
        const clock = new FakeClock();
        const first = await guest(clock);
        const pair = pairOf(first.body);
        // 同帳號第二台裝置（同 deviceId 重登也會多一把權杖）
        const second = pairOf((await guest(clock, { deviceId: first.deviceId })).body);
        const refresh = (token: string) => route(post('/api/v1/auth/refresh', { v: 1, refreshToken: token, deviceId: first.deviceId }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));

        expect((await refresh(pair.refreshToken)).status).toBe(200);
        const reuse = await refresh(pair.refreshToken);
        expect(reuse.status).toBe(401);
        expect(((await reuse.json()) as Fail).errorCode).toBe('E792');

        const live = await env.DB.prepare('SELECT COUNT(*) AS n FROM refresh_tokens WHERE player_id = ? AND revoked_at IS NULL').bind(pair.playerId).first<{ n: number }>();
        expect(live?.n).toBe(0);
        expect((await refresh(second.refreshToken)).status).toBe(401);
        const anomaly = await env.DB.prepare("SELECT code FROM anomaly_log WHERE player_id = ? AND code = 'E792'").bind(pair.playerId).first<{ code: string }>();
        expect(anomaly?.code).toBe('E792');
    });

    it('TC-SRV-AUTH-05 Web 平台：更新權杖只在 HttpOnly cookie，本體為空字串；refresh 從 cookie 讀', async () => {
        const clock = new FakeClock();
        const { res, body, deviceId } = await guest(clock, { platform: 'web' });
        expect(res.status).toBe(200);
        expect(pairOf(body).refreshToken).toBe('');
        const cookie = res.headers.get('set-cookie') ?? '';
        expect(cookie).toMatch(/^rt=[A-Za-z0-9_-]{20,};/);
        for (const attr of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api/v1/auth/']) expect(cookie).toContain(attr);

        const token = /^rt=([^;]+)/.exec(cookie)![1];
        const refreshed = await route(
            post('/api/v1/auth/refresh', { v: 1, refreshToken: '', deviceId }, { cookie: `rt=${token}`, 'cf-connecting-ip': uniq('ip') }),
            env,
            deps(clock),
        );
        expect(refreshed.status).toBe(200);
        expect(((await refreshed.json()) as Ok<TokenPair>).result.refreshToken).toBe('');
        expect(refreshed.headers.get('set-cookie')).toMatch(/^rt=/);
    });

    it('原生 App：更新權杖放回應本體，不下 cookie', async () => {
        const { res, body } = await guest(new FakeClock(), { platform: 'android' });
        expect(pairOf(body).refreshToken.length).toBeGreaterThan(20);
        expect(res.headers.get('set-cookie')).toBeNull();
    });

    it('TC-SRV-AUTH-07 綁定已屬他人的 Google 帳號 → E793；成功綁定回 lnk:1 的新權杖', async () => {
        const clock = new FakeClock();
        const a = pairOf((await guest(clock)).body);
        const b = pairOf((await guest(clock)).body);
        const link = (pair: TokenPair, credential: string) =>
            route(post('/api/v1/auth/link', { v: 1, provider: 'google', credential, deviceId: 'x', platform: 'android' }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
        const sub = uniq('google-sub');
        const linked = await link(a, `ok:${sub}`);
        expect(linked.status).toBe(200);
        const newPair = ((await linked.json()) as Ok<TokenPair>).result;
        const claims = JSON.parse(atob(newPair.accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        expect(claims.lnk).toBe(1);

        const conflict = await link(b, `ok:${sub}`);
        expect(conflict.status).toBe(200);
        expect(((await conflict.json()) as Fail).errorCode).toBe('E793');
        // 同一位玩家重綁同一個身分不算衝突
        expect(((await (await link(a, `ok:${sub}`)).json()) as { ok: boolean }).ok).toBe(true);
        // 憑證無效 → E791
        expect(((await (await link(b, 'bad')).json()) as Fail).errorCode).toBe('E791');
    });
});
