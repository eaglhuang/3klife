import { describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:test';
import { REDACTED, redact, safeLog } from '../src/log/redact';
import { route } from '../src/worker';
import { deps, post } from './helpers';

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwX1hYWCIsImV4cCI6OTk5OTk5OTk5OX0.c2lnbmF0dXJlLXNpZ25hdHVyZQ';
const RECEIPT = 'gpa.purchase-token-abcdef-receipt-raw-0001';
const MEMORY = '趙雲說過要在長坂坡救阿斗的那段私人回憶';

describe('隱私：日誌與錯誤回報（PROG-2-11665，SRV-12）', () => {
    it('TC-SRV-PRIV-04 錯誤回報與日誌不含 JWT、收據原文、記憶原文', async () => {
        const lines: string[] = [];
        const spies = (['log', 'warn', 'error'] as const).map(m => vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void lines.push(a.map(String).join(' '))));
        try {
            safeLog('error', 'iap-verify-failed', {
                authorization: `Bearer ${JWT}`,
                purchaseToken: RECEIPT,
                memory: MEMORY,
                note: `client sent ${JWT}`,
                nested: { receipt: RECEIPT, lines: [MEMORY] },
                error: new Error(`token ${JWT} rejected`),
            });
            // 未預期錯誤：回應不帶細節，日誌去敏
            const broken = { ...env, DB: undefined, JWT_SIGNING_KEY: env.JWT_SIGNING_KEY } as unknown as typeof env;
            const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: 'device-priv-04', platform: 'android', clientVersion: '1', memory: MEMORY }, { authorization: `Bearer ${JWT}` }), broken, deps());
            expect(res.status).toBe(500);
            const body = await res.text();
            for (const secret of [JWT, RECEIPT, MEMORY]) expect(body).not.toContain(secret);
        } finally {
            spies.forEach(s => s.mockRestore());
        }
        const all = lines.join('\n');
        expect(all.length).toBeGreaterThan(0);
        for (const secret of [JWT, RECEIPT, MEMORY]) expect(all).not.toContain(secret);
        expect(all).toContain(REDACTED);
    });

    it('redact 遮掉欄位名稱與字串裡的權杖，其餘保留', () => {
        expect(redact({ refreshToken: 'abc', playerId: 'p_1', msg: `Bearer ${JWT}` })).toEqual({
            refreshToken: REDACTED,
            playerId: 'p_1',
            msg: `Bearer ${REDACTED}`,
        });
        expect(redact('cookie rt=secret-value; Path=/')).toBe(`cookie rt=${REDACTED}; Path=/`);
    });
});
