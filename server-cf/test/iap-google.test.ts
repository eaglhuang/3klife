/**
 * PROG-2-11673：Google Play 收據驗證、consume、Voided Purchases（doc_spec_1621 第 4 章 TC-SRV-PAY-08、10～13）。
 * 用假的 Google Play API，不需要真的 Play Console 服務帳戶。
 */
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ApiResult } from '../../assets/scripts/shared/api/ApiProtocol';
import type { IapVerifyResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route, runScheduled } from '../src/worker';
import { CRON_REGRANT } from '../src/constants';
import type { GooglePlayApi, GoogleProductPurchase, GoogleVoidedPurchase } from '../src/iap/GooglePlayApi';
import { CONSUME_WINDOW_MS, REGRANT_AFTER_MS, VOIDED_CURSOR_KEY, obfuscatedAccountIdOf, sha256Hex } from '../src/iap/GooglePlayService';
import { FakeClock, deps, post, uniq } from './helpers';

const PRODUCT = 'gems_300_test';
const SKU = 'com.test.gems300';

class FakeGooglePlay implements GooglePlayApi {
    purchases = new Map<string, GoogleProductPurchase>();
    consumed: string[] = [];
    voided: GoogleVoidedPurchase[] = [];
    consumeFails = false;
    async getProduct(sku: string, token: string) {
        return sku === SKU ? (this.purchases.get(token) ?? null) : null;
    }
    async consume(_sku: string, token: string) {
        if (this.consumeFails) return false;
        this.consumed.push(token);
        return true;
    }
    async listVoided(startTimeMs: number) {
        return this.voided.filter(v => v.voidedTimeMillis >= startTimeMs);
    }
}

const deviceOf = new Map<string, string>();

async function login(clock: FakeClock): Promise<TokenPair> {
    const deviceId = uniq('dev');
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId, platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    const guest = ((await res.json()) as { result: TokenPair }).result;
    const l = await route(
        post('/api/v1/auth/link', { v: 1, provider: 'google', credential: `ok:${uniq('sub')}`, deviceId: 'x', platform: 'android' }, { authorization: `Bearer ${guest.accessToken}` }),
        env,
        deps(clock),
    );
    const pair = ((await l.json()) as { result: TokenPair }).result;
    deviceOf.set(pair.playerId, deviceId);
    return pair;
}

async function verify(clock: FakeClock, google: FakeGooglePlay, pair: TokenPair, purchaseToken: string, productId = PRODUCT) {
    const res = await route(
        post('/api/v1/iap/google/verify', { v: 1, reqId: uniq('r'), idemKey: uniq('k'), productId, purchaseToken }, { authorization: `Bearer ${pair.accessToken}` }),
        env,
        { ...deps(clock), googlePlay: google },
    );
    return (await res.json()) as ApiResult<IapVerifyResponse>;
}

function authority(pair: TokenPair) {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
}

async function ledger(token: string) {
    return env.DB.prepare("SELECT state, a_rev, consumed_at, retry_count FROM purchase_ledger WHERE provider = 'google' AND receipt_id = ?")
        .bind(await sha256Hex(token)).first<{ state: string; a_rev: number | null; consumed_at: number | null; retry_count: number }>();
}

async function buy(google: FakeGooglePlay, pair: TokenPair, state = 0): Promise<string> {
    const token = uniq('ptoken');
    google.purchases.set(token, { purchaseState: state, orderId: uniq('GPA'), obfuscatedExternalAccountId: await obfuscatedAccountIdOf(pair.playerId) });
    return token;
}

beforeAll(async () => {
    await env.DB.prepare("INSERT OR REPLACE INTO products (product_id, title, price_twd, grant_json, google_sku, active) VALUES (?, '300 寶石', 90, '{\"gems\":300}', ?, 1)")
        .bind(PRODUCT, SKU).run();
});

describe('Google Play 收據驗證（PROG-2-11673）', () => {
    it('正常購買：發 300 寶石、帳本 granted、consume 完成', async () => {
        const clock = new FakeClock();
        const google = new FakeGooglePlay();
        const pair = await login(clock);
        const token = await buy(google, pair);
        const res = await verify(clock, google, pair, token);
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(res.result).toMatchObject({ granted: true, balance: { gems: 300 } });
        expect(res.result.ledgerId).toBe(`google:${await sha256Hex(token)}`);
        const row = await ledger(token);
        expect(row?.state).toBe('granted');
        expect(row?.a_rev).toBeGreaterThan(0);
        expect(row?.consumed_at).toBe(clock.now());
        expect(google.consumed).toEqual([token]);
    });

    it('TC-SRV-PAY-10：同一張收據換別的帳號回 E721；同帳號重送回原結果不重發', async () => {
        const clock = new FakeClock();
        const google = new FakeGooglePlay();
        const pair = await login(clock);
        const other = await login(clock);
        const token = await buy(google, pair);
        expect((await verify(clock, google, pair, token)).ok).toBe(true);

        const again = await verify(clock, google, pair, token);
        expect(again.ok).toBe(true);
        expect((await authority(pair).walletInfo()).balance.gems).toBe(300);

        const stolen = await verify(clock, google, other, token);
        expect(stolen.ok).toBe(false);
        if (!stolen.ok) expect(stolen.errorCode).toBe('E721');
        expect((await authority(other).walletInfo()).balance.gems ?? 0).toBe(0);
    });

    it('TC-SRV-PAY-11：付款未完成（purchaseState 2）回 E722，不發貨、不記帳', async () => {
        const clock = new FakeClock();
        const google = new FakeGooglePlay();
        const pair = await login(clock);
        const token = await buy(google, pair, 2);
        const res = await verify(clock, google, pair, token);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.errorCode).toBe('E722');
        expect(await ledger(token)).toBeNull();
        expect((await authority(pair).walletInfo()).balance.gems ?? 0).toBe(0);
    });

    it('收據無效、已取消、帳號不符回 E720；價目表沒有的商品回 E723', async () => {
        const clock = new FakeClock();
        const google = new FakeGooglePlay();
        const pair = await login(clock);
        const unknown = await verify(clock, google, pair, uniq('nope'));
        if (!unknown.ok) expect(unknown.errorCode).toBe('E720');
        const cancelled = await verify(clock, google, pair, await buy(google, pair, 1));
        if (!cancelled.ok) expect(cancelled.errorCode).toBe('E720');
        const token = uniq('ptoken');
        google.purchases.set(token, { purchaseState: 0, obfuscatedExternalAccountId: await obfuscatedAccountIdOf('someone-else') });
        const mismatch = await verify(clock, google, pair, token);
        if (!mismatch.ok) expect(mismatch.errorCode).toBe('E720');
        const product = await verify(clock, google, pair, await buy(google, pair), 'no_such_product');
        if (!product.ok) expect(product.errorCode).toBe('E723');
        expect([unknown.ok, cancelled.ok, mismatch.ok, product.ok]).toEqual([false, false, false, false]);
    });

    it('客戶端帶金額或發貨內容回 E103', async () => {
        const clock = new FakeClock();
        const google = new FakeGooglePlay();
        const pair = await login(clock);
        const res = await route(
            post('/api/v1/iap/google/verify', { v: 1, reqId: uniq('r'), productId: PRODUCT, purchaseToken: await buy(google, pair), grant: { gems: 99999 } }, { authorization: `Bearer ${pair.accessToken}` }),
            env,
            { ...deps(clock), googlePlay: google },
        );
        const body = (await res.json()) as ApiResult;
        expect(body.ok).toBe(false);
        if (!body.ok) expect(body.errorCode).toBe('E103');
    });

    it('沒設定 Play Console 服務帳戶時回 E104（尚未開放）', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const res = await route(
            post('/api/v1/iap/google/verify', { v: 1, reqId: uniq('r'), productId: PRODUCT, purchaseToken: 'x' }, { authorization: `Bearer ${pair.accessToken}` }),
            env,
            deps(clock),
        );
        const body = (await res.json()) as ApiResult;
        if (!body.ok) expect(body.errorCode).toBe('E104');
        expect(body.ok).toBe(false);
    });

    it('TC-SRV-PAY-12：consume 失敗時記帳未 consume，客戶端在 3 天內重送會補 consume', async () => {
        const clock = new FakeClock();
        const google = new FakeGooglePlay();
        const pair = await login(clock);
        const token = await buy(google, pair);
        google.consumeFails = true;
        expect((await verify(clock, google, pair, token)).ok).toBe(true);
        expect((await ledger(token))?.consumed_at).toBeNull();

        google.consumeFails = false;
        clock.advance(CONSUME_WINDOW_MS / 3);
        // 一天後存取權杖已過期，先 refresh（同一位玩家）
        const r = await route(post('/api/v1/auth/refresh', { v: 1, refreshToken: pair.refreshToken, deviceId: deviceOf.get(pair.playerId) }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
        const fresh = ((await r.json()) as { result: TokenPair }).result;
        expect(fresh.playerId).toBe(pair.playerId);
        expect((await verify(clock, google, fresh, token)).ok).toBe(true);
        const row = await ledger(token);
        expect(row?.consumed_at).toBe(clock.now());
        expect(row!.consumed_at! - (clock.now() - CONSUME_WINDOW_MS / 3)).toBeLessThan(CONSUME_WINDOW_MS);
        expect((await authority(pair).walletInfo()).balance.gems).toBe(300);
    });

    it('兩段式補發：帳本卡在 granted_pending，Cron 補發一次且冪等', async () => {
        const clock = new FakeClock();
        const google = new FakeGooglePlay();
        const pair = await login(clock);
        const token = await buy(google, pair);
        const receiptId = await sha256Hex(token);
        // 模擬第 1 步記帳後、第 2 步發貨前當機
        await env.DB.prepare("INSERT INTO purchase_ledger (provider, receipt_id, player_id, product_id, state, created_at, updated_at) VALUES ('google', ?, ?, ?, 'granted_pending', ?, ?)")
            .bind(receiptId, pair.playerId, PRODUCT, clock.now(), clock.now()).run();
        clock.advance(REGRANT_AFTER_MS);
        await runScheduled(CRON_REGRANT, env, { clock, googlePlay: google });
        expect((await ledger(token))?.state).toBe('granted');
        expect((await authority(pair).walletInfo()).balance.gems).toBe(300);
        // 客戶端重送：回原結果、補 consume、不重發
        expect((await verify(clock, google, pair, token)).ok).toBe(true);
        expect((await authority(pair).walletInfo()).balance.gems).toBe(300);
        expect(google.consumed).toEqual([token]);
    });

    it('TC-SRV-PAY-08／13：Voided Purchases 扣回；已花掉時餘額為負，/cmd 回 E726', async () => {
        const clock = new FakeClock();
        const google = new FakeGooglePlay();
        const pair = await login(clock);
        const token = await buy(google, pair);
        expect((await verify(clock, google, pair, token)).ok).toBe(true);

        clock.advance(2_000);
        const spent = await route(
            post('/api/v1/cmd', { v: 1, reqId: uniq('r'), clientTime: 0, cmd: 'wallet.spend', args: { currency: 'gems', amount: 200, reason: 'TEST' }, idemKey: uniq('k') }, { authorization: `Bearer ${pair.accessToken}` }),
            env,
            deps(clock),
        );
        expect(((await spent.json()) as ApiResult).ok).toBe(true);

        await env.HOT.delete(VOIDED_CURSOR_KEY);
        google.voided.push({ purchaseToken: token, voidedTimeMillis: clock.now() });
        clock.advance(60_000);
        await runScheduled('10 19 * * *', env, { clock, googlePlay: google });
        expect((await ledger(token))?.state).toBe('refunded');
        expect((await authority(pair).walletInfo()).balance.gems).toBe(-200);
        expect(await env.HOT.get(VOIDED_CURSOR_KEY)).toBe(String(clock.now() - 60_000));

        // 再跑一次不重扣
        await runScheduled('10 19 * * *', env, { clock, googlePlay: google });
        expect((await authority(pair).walletInfo()).balance.gems).toBe(-200);

        clock.advance(2_000);
        const locked = await route(
            post('/api/v1/cmd', { v: 1, reqId: uniq('r'), clientTime: 0, cmd: 'wallet.spend', args: { currency: 'gems', amount: 1, reason: 'TEST' }, idemKey: uniq('k') }, { authorization: `Bearer ${pair.accessToken}` }),
            env,
            deps(clock),
        );
        const body = (await locked.json()) as ApiResult;
        expect(body.ok).toBe(false);
        if (!body.ok) expect(body.errorCode).toBe('E726');

        // 作廢的收據不能再兌換
        const reuse = await verify(clock, google, pair, token);
        expect(reuse.ok).toBe(false);
    });
});
