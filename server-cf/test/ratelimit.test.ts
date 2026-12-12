import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RATE_LIMITS } from '../src/ratelimit/policies';
import { EMPTY_COOLDOWN, cooldownDelay, decayed, gate, onSuccess, strike, type CooldownState } from '../src/ratelimit/cooldown';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { FakeClock } from './helpers';

const pay = DEFAULT_RATE_LIMITS.classes.pay;

describe('防轟炸冷卻（PROG-2-11665，SRV-10 第 4 章）', () => {
    it('TC-SRV-FLOOD-01 冷卻內再送：429＋E008，retryAfterMs 逐次變長並含錯開', async () => {
        const clock = new FakeClock();
        const stub = env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName('p_flood01'));
        // 亂數依序 0.1、0.9、0.3…：同一位玩家每次被擋的秒數不是固定倍數
        const seq = [0.1, 0.9, 0.3, 0.7, 0.2, 0.8];
        await runInDurableObject(stub, async (obj: PlayerAuthority) => {
            let i = 0;
            obj.clock = clock;
            obj.random = () => seq[i++ % seq.length];
        });
        const call = () => stub.handle({ path: '/api/v1/shop/order', cls: 'pay', reqId: 'r', playerId: 'p_flood01', body: {} });

        // pay 桶容量 3：前三次通過（骨架階段端點回維護中，但不被限流）
        for (let k = 0; k < 3; k++) expect((await call()).kind).toBe('fail');
        const retryAfters: number[] = [];
        const notBefores: number[] = [];
        for (let k = 0; k < 5; k++) {
            clock.advance(200); // 冷卻內硬送
            const res = await call();
            expect(res.kind).toBe('rateLimited');
            if (res.kind !== 'rateLimited') return;
            expect(res.detail.scope).toBe('player');
            expect(res.detail.class).toBe('pay');
            expect(res.detail.level).toBe(k + 1);
            retryAfters.push(res.detail.retryAfterMs);
            notBefores.push(res.detail.notBefore);
        }
        for (let k = 1; k < retryAfters.length; k++) {
            expect(notBefores[k]).toBeGreaterThanOrEqual(notBefores[k - 1]);
            expect(retryAfters[k]).toBeGreaterThan(retryAfters[k - 1]);
        }
        // 錯開：等待秒數不是 base×2^(level−1) 的整數倍
        expect(retryAfters.some((ms, k) => ms % (pay.baseCooldownMs * 2 ** k) !== 0)).toBe(true);

        // pay 的冷卻寫進 DO 儲存：DO 重啟後照樣擋
        await runInDurableObject(stub, async (_obj: PlayerAuthority, state) => {
            const stored = await state.storage.get<CooldownState>('cooldown:pay');
            expect(stored?.level).toBe(5);
        });
    });

    it('Worker 回 429 時帶 Retry-After（無條件進位秒）與 detail', async () => {
        const { rateLimited } = await import('../src/http');
        const res = rateLimited('r1', { scope: 'player', class: 'pay', retryAfterMs: 6400, notBefore: 1_000, level: 2 }, 0);
        expect(res.status).toBe(429);
        expect(res.headers.get('retry-after')).toBe('7');
        const body = (await res.json()) as { ok: boolean; errorCode: string; retryable: boolean; detail: { level: number } };
        expect(body).toMatchObject({ ok: false, errorCode: 'E008', retryable: true });
        expect(body.detail.level).toBe(2);
    });

    it('冷卻秒數：3、6、12…上限 300 秒，乘上 0.5～1.5 倍，且不低於起始秒數', () => {
        expect(cooldownDelay(1, pay, () => 0)).toBe(3_000);
        expect(cooldownDelay(2, pay, () => 0.5)).toBe(6_000);
        expect(cooldownDelay(3, pay, () => 0.5)).toBe(12_000);
        expect(cooldownDelay(20, pay, () => 0.5)).toBe(300_000);
        expect(cooldownDelay(20, pay, () => 0.999999)).toBeLessThanOrEqual(450_000);
        expect(cooldownDelay(1, pay, () => 0)).toBeGreaterThanOrEqual(pay.baseCooldownMs);
    });

    it('notBefore 只往後推，成功後歸零，十分鐘沒再被擋也歸零', () => {
        const now = 1_000_000;
        let s = strike(EMPTY_COOLDOWN, now, pay, () => 0.5);
        const first = s.notBefore;
        s = strike(s, now + 10, pay, () => 0);
        expect(s.notBefore).toBeGreaterThanOrEqual(first);
        expect(onSuccess(s)).toEqual(EMPTY_COOLDOWN);
        expect(decayed(s, now + pay.decayMs + 1_000_000, pay)).toEqual(EMPTY_COOLDOWN);
    });

    it('同時進行中已達上限也算被擋', () => {
        const d = gate('pay', pay, EMPTY_COOLDOWN, undefined, 1, 0, () => 0.5);
        expect(d.ok).toBe(false);
    });
});
