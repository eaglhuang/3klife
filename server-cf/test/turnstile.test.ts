/**
 * PROG-2-12345：Web 訪客建立帳號時驗 Cloudflare Turnstile（Q-SRV-101，總PM 2026-12-15 裁定）。
 * 規格：SRV-10（doc_spec_1618）第 7 章人機驗證；SRV-06（doc_spec_1614）第 5.1.1、7 章（E798）。
 * 預設關閉：TURNSTILE_ENABLED 未設＝不驗。只對 platform 為 web 的「新帳號」要求；android／ios 不要求。
 * siteverify 一律用假的（FakeTurnstile、假 fetch），測試不連外網。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route, type WorkerDeps } from '../src/worker';
import type { Env } from '../src/env';
import {
    CloudflareTurnstileVerifier,
    TURNSTILE_SITEVERIFY_URL,
    turnstileEnabled,
    type TurnstileResult,
    type TurnstileVerifier,
} from '../src/auth/turnstile';
import { FakeClock, deps, post, uniq } from './helpers';

type Ok<T> = { ok: true; result: T };
type Fail = { ok: false; errorCode: string; retryable: boolean };

/** token 格式：`pass` 通過、`down` 模擬 siteverify 連不上，其他都不通過 */
class FakeTurnstile implements TurnstileVerifier {
    calls: Array<{ token: string; ip: string | undefined }> = [];
    async verify(token: string, remoteIp: string | undefined): Promise<TurnstileResult> {
        this.calls.push({ token, ip: remoteIp });
        if (token === 'pass') return { ok: true };
        if (token === 'down') return { ok: false, reason: 'siteverify-unreachable', unavailable: true };
        return { ok: false, reason: 'invalid-input-response' };
    }
}

const ON: Env = { ...env, TURNSTILE_ENABLED: 'true', TURNSTILE_SECRET_KEY: 'test-only-not-a-secret' };

async function guest(
    e: Env,
    d: WorkerDeps,
    opts: { deviceId?: string; platform?: string; token?: string; ip?: string } = {},
): Promise<{ deviceId: string; ip: string; body: Ok<TokenPair> | Fail }> {
    const deviceId = opts.deviceId ?? uniq('dev-ts');
    const ip = opts.ip ?? uniq('ip-ts');
    const payload: Record<string, unknown> = { v: 1, reqId: 'g', deviceId, platform: opts.platform ?? 'web', clientVersion: '1.0.0' };
    if (opts.token !== undefined) payload.turnstileToken = opts.token;
    const res = await route(post('/api/v1/auth/guest', payload, { 'cf-connecting-ip': ip }), e, d);
    return { deviceId, ip, body: (await res.json()) as Ok<TokenPair> | Fail };
}

async function deviceCount(deviceId: string): Promise<number> {
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM devices WHERE device_id = ?').bind(deviceId).first<{ n: number }>();
    return row?.n ?? 0;
}

describe('turnstileEnabled（開關解析）', () => {
    it('未設、空字串、false、0 都是關閉；true、1、on 才是開啟', () => {
        for (const v of [undefined, '', 'false', '0', 'off', 'no']) expect(turnstileEnabled(v), String(v)).toBe(false);
        for (const v of ['true', 'TRUE', '1', 'on', ' true ']) expect(turnstileEnabled(v), v).toBe(true);
    });

    it('wrangler.toml 的預設值是關閉，而且沒有放密鑰', () => {
        expect(turnstileEnabled(env.TURNSTILE_ENABLED)).toBe(false);
        expect(env.TURNSTILE_SECRET_KEY).toBeUndefined();
    });
});

describe('auth/guest 的 Turnstile 驗證（PROG-2-12345）', () => {
    it('預設關閉：Web 新訪客不帶 token 也能建立帳號，不呼叫驗證', async () => {
        const fake = new FakeTurnstile();
        const out = await guest(env, { ...deps(new FakeClock()), turnstile: fake });
        expect(out.body.ok).toBe(true);
        expect(fake.calls).toHaveLength(0);
    });

    it('開啟後 Web 新訪客沒帶 token → E798，不建立帳號', async () => {
        const fake = new FakeTurnstile();
        const out = await guest(ON, { ...deps(new FakeClock()), turnstile: fake });
        expect(out.body).toMatchObject({ ok: false, errorCode: 'E798', retryable: true });
        expect(fake.calls).toHaveLength(0);
        expect(await deviceCount(out.deviceId)).toBe(0);
    });

    it('開啟後 token 驗證不過 → E798，不建立帳號；驗證收到 token 與 IP', async () => {
        const fake = new FakeTurnstile();
        const out = await guest(ON, { ...deps(new FakeClock()), turnstile: fake }, { token: 'bad' });
        expect(out.body).toMatchObject({ ok: false, errorCode: 'E798' });
        expect(fake.calls).toEqual([{ token: 'bad', ip: out.ip }]);
        expect(await deviceCount(out.deviceId)).toBe(0);
    });

    it('開啟後 token 通過 → 建立帳號；同一台裝置再登入回原帳號，不必再驗', async () => {
        const fake = new FakeTurnstile();
        const d = { ...deps(new FakeClock()), turnstile: fake };
        const first = await guest(ON, d, { token: 'pass' });
        expect(first.body.ok).toBe(true);
        expect(await deviceCount(first.deviceId)).toBe(1);
        const again = await guest(ON, d, { deviceId: first.deviceId });
        expect(again.body.ok).toBe(true);
        if (first.body.ok && again.body.ok) expect(again.body.result.playerId).toBe(first.body.result.playerId);
        expect(fake.calls).toHaveLength(1);
    });

    it('開啟後 android、ios 不要求 Turnstile', async () => {
        const fake = new FakeTurnstile();
        const d = { ...deps(new FakeClock()), turnstile: fake };
        for (const platform of ['android', 'ios']) {
            const out = await guest(ON, d, { platform });
            expect(out.body.ok, platform).toBe(true);
        }
        expect(fake.calls).toHaveLength(0);
    });

    it('siteverify 連不上 → E104（可重試），不建立帳號', async () => {
        const out = await guest(ON, { ...deps(new FakeClock()), turnstile: new FakeTurnstile() }, { token: 'down' });
        expect(out.body).toMatchObject({ ok: false, errorCode: 'E104', retryable: true });
        expect(await deviceCount(out.deviceId)).toBe(0);
    });

    it('開關打開但沒設密鑰 → E104（擋下新 Web 帳號，不放行）', async () => {
        const noSecret: Env = { ...env, TURNSTILE_ENABLED: 'true' };
        const out = await guest(noSecret, deps(new FakeClock()), { token: 'pass' });
        expect(out.body).toMatchObject({ ok: false, errorCode: 'E104' });
        expect(await deviceCount(out.deviceId)).toBe(0);
    });
});

describe('CloudflareTurnstileVerifier（假 fetch，不連外網）', () => {
    function fakeFetch(respond: (url: string, init: RequestInit | undefined) => Response | Promise<Response>) {
        const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
        const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            calls.push({ url, init });
            return respond(url, init);
        }) as typeof fetch;
        return { fn, calls };
    }

    it('POST 到 siteverify，表單帶 secret、response、remoteip；success:true 通過', async () => {
        const f = fakeFetch(() => Response.json({ success: true, 'error-codes': [] }));
        const v = new CloudflareTurnstileVerifier('sk-test', f.fn);
        expect(await v.verify('tok', '203.0.113.9')).toEqual({ ok: true });
        expect(f.calls).toHaveLength(1);
        expect(f.calls[0].url).toBe(TURNSTILE_SITEVERIFY_URL);
        expect(f.calls[0].init?.method).toBe('POST');
        const form = f.calls[0].init?.body as FormData;
        expect(form.get('secret')).toBe('sk-test');
        expect(form.get('response')).toBe('tok');
        expect(form.get('remoteip')).toBe('203.0.113.9');
    });

    it('success:false 不通過，原因取 error-codes；IP 未知就不送 remoteip', async () => {
        const f = fakeFetch(() => Response.json({ success: false, 'error-codes': ['timeout-or-duplicate'] }));
        const v = new CloudflareTurnstileVerifier('sk-test', f.fn);
        expect(await v.verify('tok', undefined)).toEqual({ ok: false, reason: 'timeout-or-duplicate' });
        expect((f.calls[0].init?.body as FormData).has('remoteip')).toBe(false);
    });

    it('siteverify 回 5xx 或連線失敗 → unavailable', async () => {
        const down = new CloudflareTurnstileVerifier('sk-test', fakeFetch(() => new Response('x', { status: 503 })).fn);
        expect(await down.verify('tok', undefined)).toMatchObject({ ok: false, unavailable: true });
        const broken = new CloudflareTurnstileVerifier(
            'sk-test',
            fakeFetch(() => {
                throw new Error('network');
            }).fn,
        );
        expect(await broken.verify('tok', undefined)).toMatchObject({ ok: false, unavailable: true });
    });

    it('空 token 或過長 token 不呼叫 siteverify，直接不通過', async () => {
        const f = fakeFetch(() => Response.json({ success: true }));
        const v = new CloudflareTurnstileVerifier('sk-test', f.fn);
        expect(await v.verify('', undefined)).toMatchObject({ ok: false });
        expect(await v.verify('x'.repeat(2049), undefined)).toMatchObject({ ok: false });
        expect(f.calls).toHaveLength(0);
    });
});
