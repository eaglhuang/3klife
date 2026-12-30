import { env, listDurableObjectIds } from 'cloudflare:test';
import { afterEach, describe, expect, it } from 'vitest';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route } from '../src/worker';
import { QUOTA_MODE_KV_KEY, resetQuotaModeCache } from '../src/quota/degrade';
import { FakeClock, deps, post, uniq } from './helpers';

type Body = { ok: boolean; errorCode?: string; result?: unknown; detail?: { scope: string } };

async function login(clock: FakeClock, linked: boolean): Promise<TokenPair> {
    const res = await route(
        post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }),
        env,
        deps(clock),
    );
    let pair = ((await res.json()) as { result: TokenPair }).result;
    if (linked) {
        const l = await route(
            post('/api/v1/auth/link', { v: 1, provider: 'google', credential: `ok:${uniq('sub')}`, deviceId: 'x', platform: 'android' }, { authorization: `Bearer ${pair.accessToken}` }),
            env,
            deps(clock),
        );
        pair = ((await l.json()) as { result: TokenPair }).result;
    }
    return pair;
}

async function call(clock: FakeClock, pair: TokenPair, path: string, body: Record<string, unknown> = {}) {
    const res = await route(post(path, { v: 1, reqId: uniq('r'), clientTime: 0, ...body }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return { status: res.status, body: (await res.json()) as Body };
}

afterEach(() => resetQuotaModeCache());

describe('綁帳號門檻接線（PROG-2-11862，SRV-06 第 5.1.1 節）', () => {
    it('TC-SRV-AUTH-06 未綁定訪客建單、送收據、進全球榜、A 級命令 → E795，不進 DO', async () => {
        const clock = new FakeClock();
        const guestPair = await login(clock, false);
        const cases: [string, Record<string, unknown>][] = [
            ['/api/v1/shop/order', { productId: 'gems_300' }],
            ['/api/v1/iap/google/verify', { purchaseToken: 'x' }],
            ['/api/v1/iap/apple/verify', { signedTransaction: 'x' }],
            ['/api/v1/rank/begin', { board: 'kills' }],
            ['/api/v1/rank/submit', { battleId: 'b' }],
            ['/api/v1/cmd', { cmd: 'wallet.spend', args: { currency: 'gems', amount: 10 }, idemKey: 'k1' }],
            ['/api/v1/cmd', { cmd: 'reward.pity.redeem', args: {}, idemKey: 'k2' }],
        ];
        for (const [path, body] of cases) {
            const res = await call(clock, guestPair, path, body);
            expect(res.status, path).toBe(200);
            expect(res.body.errorCode, path).toBe('E795');
        }
        const ids = await listDurableObjectIds(env.PLAYER_AUTHORITY);
        expect(ids.some(id => id.equals(env.PLAYER_AUTHORITY.idFromName(guestPair.playerId)))).toBe(false);

        // B 級命令與讀榜不受限
        const b = await call(clock, guestPair, '/api/v1/cmd', { cmd: 'wallet.spend', args: { currency: 'gold', amount: 1 }, idemKey: 'k3' });
        expect(b.body.errorCode).not.toBe('E795');
    });

    it('已綁定玩家通過門檻，進到 PlayerAuthority', async () => {
        const clock = new FakeClock();
        const pair = await login(clock, true);
        const res = await call(clock, pair, '/api/v1/cmd', { cmd: 'wallet.spend', args: { currency: 'gems', amount: 10, reason: 't' }, idemKey: 'k4' });
        // 進到 PlayerAuthority：新帳號沒有寶石，回餘額不足（不是 E795）
        expect(res.body.errorCode).toBe('E301');
    });

    it('/cmd：debug.* 回 E107、未知命令回 E105', async () => {
        const clock = new FakeClock();
        const pair = await login(clock, false);
        expect((await call(clock, pair, '/api/v1/cmd', { cmd: 'debug.importSave', args: {} })).body.errorCode).toBe('E107');
        expect((await call(clock, pair, '/api/v1/cmd', { cmd: 'no.such', args: {} })).body.errorCode).toBe('E105');
    });
});

describe('免費額度用完時的降級（PROG-2-11665，SRV-02 第 9.1 節）', () => {
    it('TC-SRV-QUOTA-01 每日請求達上限：A 級照常；B 級 E709（ok:true）；台詞只用本機', async () => {
        const clock = new FakeClock();
        const pair = await login(clock, true);
        await env.HOT.put(QUOTA_MODE_KV_KEY, 'degraded');
        resetQuotaModeCache();

        const upload = await call(clock, pair, '/api/v1/commands', { commands: [] });
        expect(upload.status).toBe(200);
        expect(upload.body.ok).toBe(true);
        expect(upload.body.errorCode).toBe('E709');

        const dlg = await call(clock, pair, '/api/v1/dialogue/lookup', { keys: [] });
        expect(dlg.body.ok).toBe(true);
        expect(dlg.body.result).toEqual({ localOnly: true, lines: [] });

        // A 級照常進 PlayerAuthority（新帳號沒有寶石回餘額不足，但不是降級或限流）
        const a = await call(clock, pair, '/api/v1/cmd', { cmd: 'wallet.spend', args: { currency: 'gems', amount: 1, reason: 't' }, idemKey: 'k5' });
        expect(a.body.errorCode).toBe('E301');
    });

    it('連 A 級都無法處理時回 429＋E008（scope:global），不進 DO', async () => {
        const clock = new FakeClock();
        const pair = await login(clock, true);
        await env.HOT.put(QUOTA_MODE_KV_KEY, 'exhausted');
        resetQuotaModeCache();
        const a = await call(clock, pair, '/api/v1/cmd', { cmd: 'wallet.spend', args: { currency: 'gems', amount: 1 }, idemKey: 'k6' });
        expect(a.status).toBe(429);
        expect(a.body.errorCode).toBe('E008');
        expect(a.body.detail?.scope).toBe('global');
    });

    it('正常模式不降級', async () => {
        const clock = new FakeClock();
        const pair = await login(clock, true);
        await env.HOT.put(QUOTA_MODE_KV_KEY, 'normal');
        resetQuotaModeCache();
        // 進到 PlayerAuthority（PROG-2-11669 起 /commands 已開放）：照常收下，不是 E709
        const upload = await call(clock, pair, '/api/v1/commands', { baseRev: 0, fromSeq: 1, commands: [], have: {} });
        expect(upload.body.ok).toBe(true);
        expect(upload.body.errorCode).toBeUndefined();
    });
});
