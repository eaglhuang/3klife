/**
 * PROG-2-11668：錢包與存檔端點（doc_spec_1621 第 4 章：AUTH-01、SYNC-13、DR-01、DR-02，加上卡上的驗證項）。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../../assets/scripts/shared/api/ApiProtocol';
import type { SavePullResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { FakeClock, deps, post, uniq } from './helpers';

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(
        post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }),
        env,
        deps(clock),
    );
    const guest = ((await res.json()) as { result: TokenPair }).result;
    const l = await route(
        post('/api/v1/auth/link', { v: 1, provider: 'google', credential: `ok:${uniq('sub')}`, deviceId: 'x', platform: 'android' }, { authorization: `Bearer ${guest.accessToken}` }),
        env,
        deps(clock),
    );
    return ((await l.json()) as { result: TokenPair }).result;
}

async function call<T = unknown>(clock: FakeClock, pair: TokenPair, path: string, body: Record<string, unknown> = {}) {
    const res = await route(post(path, { v: 1, reqId: uniq('r'), clientTime: 0, ...body }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return { status: res.status, body: (await res.json()) as ApiResult<T> };
}

function stub(pair: TokenPair): DurableObjectStub<PlayerAuthority> {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
}

async function grantGems(pair: TokenPair, refId: string, gems: number) {
    return stub(pair).grant({ source: 'google', refKind: 'receipt', refId, productId: 'gems_test', grant: { gems } });
}

/** 每個測試各自的時鐘，避免冷卻與令牌桶互相影響 */
function spend(clock: FakeClock, pair: TokenPair, amount: number, idemKey: string) {
    clock.advance(2_000);
    return call(clock, pair, '/api/v1/cmd', { cmd: 'wallet.spend', args: { currency: 'gems', amount, reason: 'TEST' }, idemKey });
}

describe('錢包：gems 只由伺服器加減（PROG-2-11668）', () => {
    it('扣款成功：回新餘額、delta 覆蓋 /gachaWallet/gems、帳本有 balance_after', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await grantGems(pair, uniq('rcpt'), 100);
        const res = await spend(clock, pair, 30, uniq('k'));
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        if (!res.body.ok) return;
        expect(res.body.result).toMatchObject({ currency: 'gems', spent: 30, balance: 70 });
        expect(res.body.delta).toEqual([{ path: '/gachaWallet/gems', op: 'replace', value: 70 }]);

        await runInDurableObject(stub(pair), async (_inst, state) => {
            const rows = state.storage.sql.exec<{ delta: number; balance_after: number; ref_kind: string }>('SELECT delta, balance_after, ref_kind FROM wallet_ledger ORDER BY id').toArray();
            expect(rows).toEqual([
                { delta: 100, balance_after: 100, ref_kind: 'receipt' },
                { delta: -30, balance_after: 70, ref_kind: 'cmd' },
            ]);
        });
    });

    it('餘額不足回 E301 且不扣、不寫帳本', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await grantGems(pair, uniq('rcpt'), 5);
        const res = await spend(clock, pair, 6, uniq('k'));
        expect(res.body.ok).toBe(false);
        if (res.body.ok) return;
        expect(res.body.errorCode).toBe('E301');
        const info = await stub(pair).walletInfo();
        expect(info.balance.gems).toBe(5);
        expect(info.ledgerCount).toBe(1);
    });

    it('冪等重送不重扣：同 idemKey 回原結果並帶 replayed／E101', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await grantGems(pair, uniq('rcpt'), 50);
        const key = uniq('k');
        const first = await spend(clock, pair, 20, key);
        const again = await spend(clock, pair, 20, key);
        expect(first.body.ok && again.body.ok).toBe(true);
        if (!again.body.ok || !first.body.ok) return;
        expect(again.body.replayed).toBe(true);
        expect(again.body.errorCode).toBe('E101');
        expect(again.body.result).toEqual(first.body.result);
        const info = await stub(pair).walletInfo();
        expect(info.balance.gems).toBe(30);
        expect(info.ledgerCount).toBe(2);
    });

    it('客戶端不能自己加寶石：wallet.earn gems 回 E103；帶 balance 欄位回 E103', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const earn = await call(clock, pair, '/api/v1/cmd', { cmd: 'wallet.earn', args: { currency: 'gems', amount: 999, reason: 'x' }, idemKey: uniq('k') });
        expect(earn.body.ok).toBe(false);
        if (!earn.body.ok) expect(earn.body.errorCode).toBe('E103');
        clock.advance(2_000);
        const forged = await call(clock, pair, '/api/v1/cmd', { cmd: 'wallet.spend', args: { currency: 'gems', amount: 1, reason: 'x', balance: 9999 }, idemKey: uniq('k') });
        expect(forged.body.ok).toBe(false);
        if (!forged.body.ok) expect(forged.body.errorCode).toBe('E103');
        expect((await stub(pair).walletInfo()).balance.gems ?? 0).toBe(0);
    });

    it('B 級命令不走 /cmd（E105）；還沒接上的 A 級命令回 E104', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const b = await call(clock, pair, '/api/v1/cmd', { cmd: 'wallet.spend', args: { currency: 'gold', amount: 1, reason: 'x' }, idemKey: uniq('k') });
        expect(b.body.ok).toBe(false);
        if (!b.body.ok) expect(b.body.errorCode).toBe('E105');
        clock.advance(2_000);
        // reward.pity.redeem 已改由伺服器執行（PROG-2-12531），改用還沒接上的 shop.buy 驗 E104
        const pity = await call(clock, pair, '/api/v1/cmd', { cmd: 'shop.buy', args: {}, idemKey: uniq('k') });
        expect(pity.body.ok).toBe(false);
        if (!pity.body.ok) expect(pity.body.errorCode).toBe('E104');
    });

    it('/query wallet.balance 回伺服器餘額', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await grantGems(pair, uniq('rcpt'), 42);
        const q = await call(clock, pair, '/api/v1/query', { cmd: 'wallet.balance', args: { currency: 'gems' } });
        expect(q.body.ok).toBe(true);
        if (q.body.ok) expect(q.body.result).toEqual({ gems: 42 });
    });

    it('同一張收據發貨兩次只入帳一次', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const ref = uniq('rcpt');
        expect((await grantGems(pair, ref, 300)).granted).toBe(true);
        const again = await grantGems(pair, ref, 300);
        expect(again.granted).toBe(false);
        expect(again.balance.gems).toBe(300);
    });

    it('TC-SRV-SYNC-13 A 級命令推進 aRev，不推進 saveRev', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        clock.advance(2_000);
        await call(clock, pair, '/api/v1/save/full', { cmd: 'save.full', args: { snapshot: { roster: [] } }, idemKey: uniq('s') });
        const before = await stub(pair).walletInfo();
        await grantGems(pair, uniq('rcpt'), 10);
        const res = await spend(clock, pair, 3, uniq('k'));
        expect(res.body.ok).toBe(true);
        if (!res.body.ok) return;
        expect(res.body.saveRev).toBe(before.saveRev);
        expect(res.body.aRev).toBe(before.aRev + 2);
        const after = await stub(pair).walletInfo();
        expect(after.saveRev).toBe(before.saveRev);
    });
});

describe('存檔：save.pull／save.full（PROG-2-11668）', () => {
    it('TC-SRV-AUTH-01 快照夾帶 gems 回 E103，不寫入', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const res = await call(clock, pair, '/api/v1/save/full', { cmd: 'save.full', args: { snapshot: { gachaWallet: { gems: 99999, gold: 5 } } }, idemKey: uniq('s') });
        expect(res.body.ok).toBe(false);
        if (!res.body.ok) expect(res.body.errorCode).toBe('E103');
        const pull = await call<SavePullResponse>(clock, pair, '/api/v1/save/pull');
        expect(pull.body.ok).toBe(true);
        if (pull.body.ok) {
            expect(pull.body.result.snapshot).toBeNull();
            expect(pull.body.result.saveRev).toBe(0);
        }
    });

    it('save.full 後 save.pull 拿回同一份 B 級快照，A 級欄位由 authority 另給', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await grantGems(pair, uniq('rcpt'), 77);
        const snap = { gachaWallet: { gold: 12 }, roster: [{ id: 'zhangfei' }] };
        const full = await call<{ hash: string; saveRev: number }>(clock, pair, '/api/v1/save/full', { cmd: 'save.full', args: { snapshot: snap }, idemKey: uniq('s') });
        expect(full.body.ok).toBe(true);
        if (!full.body.ok) return;
        expect(full.body.result.saveRev).toBe(1);
        clock.advance(2_000);
        const pull = await call<SavePullResponse>(clock, pair, '/api/v1/save/pull');
        expect(pull.body.ok).toBe(true);
        if (!pull.body.ok) return;
        expect(pull.body.result.snapshot).toEqual(snap);
        expect(pull.body.result.anchorHash).toBe(full.body.result.hash);
        expect(pull.body.result.saveRev).toBe(1);
        expect(pull.body.result.authority).toEqual({ wallet: { gems: 77 } });
    });

    it('save.full 冪等重送不新增版本；只保留最近 5 份，舊的搬到 R2', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const key = uniq('s');
        await call(clock, pair, '/api/v1/save/full', { cmd: 'save.full', args: { snapshot: { n: 0 } }, idemKey: key });
        clock.advance(2_000);
        const again = await call(clock, pair, '/api/v1/save/full', { cmd: 'save.full', args: { snapshot: { n: 0 } }, idemKey: key });
        expect(again.body.ok && again.body.replayed).toBe(true);
        for (let i = 1; i <= 6; i++) {
            clock.advance(5_000);
            const r = await call(clock, pair, '/api/v1/save/full', { cmd: 'save.full', args: { snapshot: { n: i } }, idemKey: uniq('s') });
            expect(r.body.ok, `第 ${i} 次`).toBe(true);
        }
        await runInDurableObject(stub(pair), async (_inst, state) => {
            const revs = state.storage.sql.exec<{ rev: number }>('SELECT rev FROM save_snapshot ORDER BY rev').toArray().map(r => r.rev);
            expect(revs).toEqual([3, 4, 5, 6, 7]);
        });
        const archived = await env.CONTENT.list({ prefix: `backup/save/${pair.playerId}/` });
        expect(archived.objects.map(o => o.key).sort()).toEqual([`backup/save/${pair.playerId}/1.json.gz`, `backup/save/${pair.playerId}/2.json.gz`]);
    });
});

describe('災難復原：餘額由帳本推回（SRV-11 第 2.1 節）', () => {
    it('TC-SRV-DR-01 隨機 1,000 筆錢包異動後重建，餘額等於帳本加總且無差額', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const s = stub(pair);
        let seed = 12345;
        const rnd = () => {
            seed = (seed * 1103515245 + 12345) % 2147483648;
            return seed / 2147483648;
        };
        await runInDurableObject(s, async (inst: PlayerAuthority) => {
            for (let i = 0; i < 1000; i++) {
                if (rnd() < 0.4) {
                    await inst.grant({ source: 'admin', refKind: 'order', refId: `o-${i}`, productId: 'p', grant: { gems: 1 + Math.floor(rnd() * 50) } });
                } else {
                    // 走跟 /cmd 一樣的扣款路徑（SqlWalletPort），不足就不扣
                    const port = (inst as unknown as { wallet(): { ref: unknown; spend(c: string, n: number): boolean } }).wallet();
                    port.ref = { reason: 'TEST', refKind: 'cmd', refId: `c-${i}` };
                    port.spend('gems', 1 + Math.floor(rnd() * 30));
                }
            }
        });
        const before = await s.walletInfo();
        expect(before.balance.gems).toBe(before.ledgerTotals.gems);
        const report = await s.rebuildWallet();
        expect(report.diff).toEqual({});
        expect(report.regranted).toEqual([]);
        const after = await s.walletInfo();
        expect(after.balance).toEqual(before.balance);
    });

    it('直接改 wallet 表（不寫帳本）的路徑會被重建抓到並寫 anomaly_log', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const s = stub(pair);
        await grantGems(pair, uniq('rcpt'), 10);
        await runInDurableObject(s, async (_inst, state) => {
            state.storage.sql.exec("UPDATE wallet SET balance = 9999 WHERE currency = 'gems'");
        });
        const report = await s.rebuildWallet();
        expect(report.diff).toEqual({ gems: { before: 9999, after: 10 } });
        const row = await env.DB.prepare("SELECT detail_json FROM anomaly_log WHERE player_id = ? AND code = 'wallet_rebuilt'").bind(pair.playerId).first<{ detail_json: string }>();
        expect(row).not.toBeNull();
    });

    it('TC-SRV-DR-02 帳本缺一筆已 granted 收據：重建時補發並寫 wallet_rebuilt', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const s = stub(pair);
        await grantGems(pair, uniq('rcpt'), 5); // 讓 DO 記住 player_id
        const productId = uniq('prod');
        const receipt = uniq('rcpt');
        await env.DB.prepare('INSERT INTO products (product_id, title, price_twd, grant_json) VALUES (?, ?, ?, ?)').bind(productId, 't', 30, '{"gems":300}').run();
        await env.DB.prepare("INSERT INTO purchase_ledger (provider, receipt_id, player_id, product_id, state, created_at, updated_at) VALUES ('google', ?, ?, ?, 'granted', 0, 0)")
            .bind(receipt, pair.playerId, productId).run();
        const report = await s.rebuildWallet();
        expect(report.regranted).toEqual([receipt]);
        const info = await s.walletInfo();
        expect(info.balance.gems).toBe(305);
        expect(info.balance.gems).toBe(info.ledgerTotals.gems);
        const row = await env.DB.prepare("SELECT detail_json FROM anomaly_log WHERE player_id = ? AND code = 'wallet_rebuilt'").bind(pair.playerId).first<{ detail_json: string }>();
        expect(JSON.parse(row!.detail_json).regranted).toEqual([receipt]);
        // 再跑一次不會重複補發
        expect((await s.rebuildWallet()).regranted).toEqual([]);
    });
});
