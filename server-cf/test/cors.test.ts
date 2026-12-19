/**
 * 跨來源（CORS，PROG-2-12501）：瀏覽器裡的遊戲（例：Cocos 預覽 http://localhost:7456）連本機伺服器 127.0.0.1:8787 要過預檢。
 * - ENV=development：本機開發主機（localhost／127.0.0.1，任意埠）放行。
 * - 其他環境：只放行 CORS_ORIGINS 逐字列出的來源；沒設就不加任何跨來源標頭（維持原狀）。
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { route } from '../src/worker';

const preflight = (origin: string) => new Request('https://api.test/api/v1/auth/guest', {
    method: 'OPTIONS',
    headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type,authorization,x-platform,x-client-version' },
});

describe('CORS（PROG-2-12501）', () => {
    it('開發環境：本機來源的預檢回 204 並放行遊戲用到的標頭', async () => {
        const res = await route(preflight('http://localhost:7456'), { ...env, ENV: 'development' });
        expect(res.status).toBe(204);
        expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:7456');
        expect(res.headers.get('access-control-allow-credentials')).toBe('true');
        const allowed = (res.headers.get('access-control-allow-headers') ?? '').toLowerCase();
        for (const h of ['content-type', 'authorization', 'x-platform', 'x-client-version', 'x-config-ver']) expect(allowed).toContain(h);
        expect(res.headers.get('vary')).toContain('Origin');
    });

    it('開發環境：本機來源的一般請求回應帶 allow-origin', async () => {
        const res = await route(new Request('https://api.test/healthz', { headers: { origin: 'http://127.0.0.1:7456' } }), { ...env, ENV: 'development' });
        expect(res.status).toBe(200);
        expect(res.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:7456');
    });

    it('開發環境也不放行非本機來源', async () => {
        const res = await route(preflight('https://evil.example'), { ...env, ENV: 'development' });
        expect(res.headers.get('access-control-allow-origin')).toBeNull();
    });

    it('正式環境沒設 CORS_ORIGINS：本機來源也不放行', async () => {
        const res = await route(preflight('http://localhost:7456'), { ...env, ENV: 'production' });
        expect(res.headers.get('access-control-allow-origin')).toBeNull();
    });

    it('CORS_ORIGINS 逐字列出的來源才放行', async () => {
        const e = { ...env, ENV: 'production', CORS_ORIGINS: 'https://play.example.com, https://studio.example.org' };
        expect((await route(preflight('https://play.example.com'), e)).headers.get('access-control-allow-origin')).toBe('https://play.example.com');
        expect((await route(preflight('https://play.example.com.evil.net'), e)).headers.get('access-control-allow-origin')).toBeNull();
    });
});
