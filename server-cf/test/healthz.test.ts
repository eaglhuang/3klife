import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

describe('healthz（PROG-2-11665）', () => {
    it('TC-SRV-HEALTH-01 GET /healthz 回 200 與服務名稱', async () => {
        const res = await SELF.fetch('https://api.test/healthz');
        expect(res.status).toBe(200);
        const body = (await res.json()) as { ok: boolean; service: string; env: string; serverTime: number };
        expect(body.ok).toBe(true);
        expect(body.service).toBe('3klife-api');
        expect(body.env).toBe('test');
        expect(typeof body.serverTime).toBe('number');
    });

    it('不在 /api/v1 底下的未知路徑回 404', async () => {
        const res = await SELF.fetch('https://api.test/nope');
        expect(res.status).toBe(404);
    });
});
