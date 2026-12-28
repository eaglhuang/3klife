/**
 * PROG-2-12722：登入斷線或伺服器回錯，絕不可當成新帳號（總PM 12/28 13:00、14:49；使用者 12/29 04:04「三件做」）。
 * 伺服器這一側的保證：只有「成功＋snapshot 為 null」才代表沒有進度；其餘一律是錯誤，客戶端不可據此開新局。
 * 這份測試鎖住現況，並用 it.todo 記下規則還沒做到的伺服器部分（差距表另附）。
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../../assets/scripts/shared/api/ApiProtocol';
import type { SaveFullResponse, SavePullResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route } from '../src/worker';
import { FakeClock, deps, post, uniq } from './helpers';

type Fail = { ok: false; errorCode: string };

async function guest(clock: FakeClock, deviceId = uniq('dev')): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId, platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}

async function call(clock: FakeClock, token: string, path: string, body: Record<string, unknown> = {}): Promise<{ status: number; json: ApiResult<unknown> | Fail }> {
    clock.advance(2_000);
    const res = await route(post(path, { v: 1, reqId: uniq('r'), clientTime: 0, ...body }, { authorization: `Bearer ${token}` }), env, deps(clock));
    return { status: res.status, json: (await res.json()) as ApiResult<unknown> | Fail };
}

/** 客戶端唯一可以判成「沒有進度」的回應 */
const saysNoProgress = (r: { json: ApiResult<unknown> | Fail }): boolean =>
    r.json.ok === true && (r.json as { result: SavePullResponse }).result.snapshot === null;

describe('登入後問進度：錯誤不等於沒有進度（PROG-2-12722）', () => {
    it('新帳號：成功且 snapshot 為 null，saveRev 0（唯一的「明確沒有進度」）', async () => {
        const clock = new FakeClock();
        const pair = await guest(clock);
        const r = await call(clock, pair.accessToken, '/api/v1/save/pull');
        expect(saysNoProgress(r)).toBe(true);
        expect((r.json as { result: SavePullResponse }).result.saveRev).toBe(0);
    });

    it('有進度：pull 一定拿到 snapshot，不會回 null', async () => {
        const clock = new FakeClock();
        const pair = await guest(clock);
        const snapshot = { savedAt: 1, roster: [{ id: 'guanyu' }] };
        const saved = await call(clock, pair.accessToken, '/api/v1/save/full', { cmd: 'save.full', args: { snapshot }, idemKey: uniq('s') });
        expect(saved.json.ok).toBe(true);
        expect((saved.json as { result: SaveFullResponse }).result.saveRev).toBe(1);
        const r = await call(clock, pair.accessToken, '/api/v1/save/pull');
        expect(saysNoProgress(r)).toBe(false);
        expect((r.json as { result: SavePullResponse }).result.snapshot).not.toBeNull();
    });

    it('權杖壞掉、過期、沒帶：回 401 錯誤碼，不是「沒有進度」', async () => {
        const clock = new FakeClock();
        const pair = await guest(clock);
        for (const token of ['', 'garbage', `${pair.accessToken}x`]) {
            const r = await call(clock, token, '/api/v1/save/pull');
            expect(r.status).toBe(401);
            expect(r.json.ok).toBe(false);
            expect(saysNoProgress(r)).toBe(false);
        }
        clock.advance(24 * 3600 * 1000);
        const expired = await call(clock, pair.accessToken, '/api/v1/save/pull');
        expect(expired.json.ok).toBe(false);
        expect(saysNoProgress(expired)).toBe(false);
    });

    it('登入服務沒設定好（維護中）：回錯誤，不發新帳號', async () => {
        const clock = new FakeClock();
        const broken = { ...env, JWT_SIGNING_KEY: '', JWT_SIGNING_KEY_PREV: '' } as typeof env;
        const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), broken, deps(clock));
        const json = (await res.json()) as Fail;
        expect(json.ok).toBe(false);
        expect(json.errorCode).toBe('E104');
    });

    it('格式錯的請求：回錯誤，不是「沒有進度」', async () => {
        const clock = new FakeClock();
        const pair = await guest(clock);
        const res = await route(new Request('https://x/api/v1/save/pull', { method: 'POST', headers: { authorization: `Bearer ${pair.accessToken}`, 'content-type': 'application/json' }, body: '{bad' }), env, deps(clock));
        const json = (await res.json()) as Fail;
        expect(json.ok).toBe(false);
    });

    // 規則還沒做到的伺服器部分（見差距表；只設計，不部署）
    it.todo('第二台手機用同一個身分（Google／引繼碼）登入，拿回同一個帳號（現在只有 auth/link，綁到已有帳號回 E793）');
    it.todo('帳號已有進度時，拒收新開局的存檔（遊戲編號不同或流水號倒退）');
    it.todo('上傳先收件（只看大小、帳號、流水號）立刻回收到，之後再排隊驗證');
});
