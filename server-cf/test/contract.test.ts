/**
 * PROG-2-11667：本機 LocalApiAdapter 與遠端 RemoteApiAdapter 跑同一份契約（doc_spec_1614 第 9 章、doc_spec_1621 TC-SRV-AUTH-03、SYNC-18）。
 * 遠端那份的 fetch 直接呼叫 Worker 的 route()，DO、D1、KV、R2 都是 Miniflare 模擬，不打正式環境。
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { CONTRACT_CASES, type ContractHarness } from '../../tests/contract/ApiContract';
import { LocalApiAdapter } from '../../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerWalletCommands, type WalletAuthority } from '../../assets/scripts/core/api/localserver/WalletCommands';
import { AuthSession, MemoryTokenStore } from '../../assets/scripts/core/api/remote/AuthSession';
import { HttpTransport, type FetchLike } from '../../assets/scripts/core/api/remote/HttpTransport';
import { HybridApiClient } from '../../assets/scripts/core/api/remote/HybridApiClient';
import { RemoteApiAdapter } from '../../assets/scripts/core/api/remote/RemoteApiAdapter';
import type { IApiClient } from '../../assets/scripts/shared/api/IApiClient';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { route } from '../src/worker';
import { FakeClock, deps, uniq } from './helpers';

class MemoryWallet implements WalletAuthority {
    private readonly _b: Record<string, number> = {};
    balance(c: string): number { return this._b[c] ?? 0; }
    spend(c: string, n: number): boolean {
        if (this.balance(c) < n) return false;
        this._b[c] = this.balance(c) - n;
        return true;
    }
    credit(c: string, n: number): void { this._b[c] = this.balance(c) + n; }
    snapshot(): Record<string, number> { return { ...this._b }; }
}

function localHarness(): ContractHarness {
    const wallets = new Map<IApiClient, MemoryWallet>();
    return {
        async newClient() {
            const w = new MemoryWallet();
            const api = new LocalApiAdapter();
            registerWalletCommands(api, () => w);
            wallets.set(api, w);
            return api;
        },
        async grantGems(c, n) { wallets.get(c)!.credit('gems', n); },
        tick() { /* 本機沒有冷卻 */ },
    };
}

interface RemoteRig {
    client: RemoteApiAdapter;
    auth: AuthSession;
    transport: HttpTransport;
    clock: FakeClock;
    calls: string[];
    /** 讓下一次請求先當作網路斷掉（次數） */
    dropNext: { n: number };
}

function workerFetch(clock: FakeClock, ip: string, calls: string[], drop: { n: number }): FetchLike {
    return async (url, init) => {
        const u = new URL(url);
        calls.push(u.pathname);
        if (drop.n > 0) {
            drop.n -= 1;
            throw new Error('offline');
        }
        const res = await route(
            new Request(url, { method: init.method, headers: { ...init.headers, 'cf-connecting-ip': ip }, body: init.body }),
            env,
            deps(clock),
        );
        return { status: res.status, headers: res.headers, text: () => res.text() };
    };
}

/** authClock 可以和伺服器時鐘分開，用來模擬「客戶端以為權杖還沒過期」 */
async function remoteRig(opts: { authClock?: () => number } = {}): Promise<RemoteRig> {
    const clock = new FakeClock();
    const calls: string[] = [];
    const dropNext = { n: 0 };
    const transport = new HttpTransport({ baseUrl: 'https://api.test', fetch: workerFetch(clock, uniq('ip'), calls, dropNext), platform: 'android', clientVersion: '1' });
    const auth = new AuthSession(transport, new MemoryTokenStore(), { clientVersion: '1', now: opts.authClock ?? (() => clock.now()), newDeviceId: () => uniq('dev') });
    const client = new RemoteApiAdapter(transport, auth, { now: () => clock.now(), sleep: async () => undefined });
    // A 級要綁定帳號（E795）：先訪客登入，再用假 Google 身分綁定
    const token = await auth.accessToken();
    const linked = await transport.post('/api/v1/auth/link', { v: 1, provider: 'google', credential: `ok:${uniq('sub')}`, deviceId: auth.deviceId(), platform: 'android' }, token ?? undefined);
    if (linked.kind !== 'http') throw new Error('綁定失敗');
    auth.adopt((linked.body as { result: TokenPair }).result);
    return { client, auth, transport, clock, calls, dropNext };
}

function stub(playerId: string): DurableObjectStub<PlayerAuthority> {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(playerId));
}

function remoteHarness(): ContractHarness {
    const rigs = new Map<IApiClient, RemoteRig>();
    let last: RemoteRig | undefined;
    return {
        async newClient() {
            const rig = await remoteRig();
            rigs.set(rig.client, rig);
            last = rig;
            return rig.client;
        },
        async grantGems(c, n) {
            const rig = rigs.get(c)!;
            await stub(rig.auth.playerId!).grant({ source: 'google', refKind: 'receipt', refId: uniq('rcpt'), productId: 'gems_test', grant: { gems: n } });
        },
        tick() { last?.clock.advance(2_000); },
    };
}

const check = (cond: boolean, message: string) => expect(cond, message).toBe(true);

describe('契約：本機 LocalApiAdapter', () => {
    for (const c of CONTRACT_CASES) it(c.name, () => c.run(localHarness(), check));
});

describe('契約：遠端 RemoteApiAdapter（Miniflare）', () => {
    for (const c of CONTRACT_CASES) it(c.name, () => c.run(remoteHarness(), check));
});

describe('RemoteApiAdapter 專屬行為（SRV-06 第 8 章）', () => {
    it('TC-SRV-AUTH-03：存取權杖過期 → 自動更新後用同一個 idemKey 重送，只扣一次', async () => {
        let authNow = 0;
        const rig = await remoteRig({ authClock: () => authNow });
        authNow = rig.clock.now();
        await stub(rig.auth.playerId!).grant({ source: 'google', refKind: 'receipt', refId: uniq('rcpt'), productId: 'gems_test', grant: { gems: 40 } });
        // 伺服器時間過了 16 分鐘，客戶端時鐘還停在原地 → 帶舊權杖上門拿到 E790
        rig.clock.advance(16 * 60 * 1000);
        rig.calls.length = 0;
        const res = await rig.client.cmd('wallet.spend', { currency: 'gems', amount: 15, reason: 'T' }, { idemKey: 'auth03-k' });
        expect(res.ok).toBe(true);
        expect(rig.calls).toEqual(['/api/v1/cmd', '/api/v1/auth/refresh', '/api/v1/cmd']);
        const again = await rig.client.cmd('wallet.spend', { currency: 'gems', amount: 15, reason: 'T' }, { idemKey: 'auth03-k' });
        expect(again.ok && again.replayed).toBe(true);
        const bal = await rig.client.query<Record<string, number>>('wallet.balance', { currency: 'gems' });
        expect(bal.ok && bal.result.gems).toBe(25);
    });

    it('網路斷線：同一個 idemKey 重送，恢復後成功；一直斷就回 retryable 的 E706', async () => {
        const rig = await remoteRig();
        await stub(rig.auth.playerId!).grant({ source: 'google', refKind: 'receipt', refId: uniq('rcpt'), productId: 'gems_test', grant: { gems: 10 } });
        rig.clock.advance(2_000);
        rig.dropNext.n = 2;
        const ok = await rig.client.cmd('wallet.spend', { currency: 'gems', amount: 3, reason: 'T' }, { idemKey: 'net-1' });
        expect(ok.ok).toBe(true);
        rig.clock.advance(2_000);
        rig.dropNext.n = 10;
        const fail = await rig.client.cmd('wallet.spend', { currency: 'gems', amount: 3, reason: 'T' }, { idemKey: 'net-2' });
        expect(fail.ok).toBe(false);
        if (fail.ok) return;
        expect(fail.errorCode).toBe('E706');
        expect(fail.retryable).toBe(true);
        rig.dropNext.n = 0;
        const bal = await rig.client.query<Record<string, number>>('wallet.balance', { currency: 'gems' });
        expect(bal.ok && bal.result.gems).toBe(7);
    });

    it('客戶端加寶石被拒（E103）；save.full 先拿掉 A 級欄位再上傳', async () => {
        const rig = await remoteRig();
        const earn = await rig.client.cmd('wallet.earn', { currency: 'gems', amount: 999, reason: 'T' }, { idemKey: 'earn-1' });
        expect(!earn.ok && earn.errorCode).toBe('E103');
        const full = await rig.client.cmd<{ saveRev: number }>('save.full', { snapshot: { hero: 'x', gachaWallet: { gems: 999, gold: 5 } } }, { idemKey: 'full-1' });
        expect(full.ok).toBe(true);
        expect(rig.client.view.saveRev).toBe(1);
        const pull = await rig.client.cmd<{ snapshot: unknown; authority: { wallet: { gems: number } } }>('save.pull', {});
        expect(pull.ok).toBe(true);
        if (!pull.ok) return;
        expect(pull.result.snapshot).toEqual({ hero: 'x', gachaWallet: { gold: 5 } });
        expect(pull.result.authority.wallet.gems).toBe(0);
    });
});

describe('HybridApiClient 分流（doc_spec_1617 第 3 章）', () => {
    function hybrid(online: boolean, seeds = { has: false }) {
        const local = new LocalApiAdapter();
        const w = new MemoryWallet();
        w.credit('gold', 100);
        registerWalletCommands(local, () => w);
        const remoteCalls: string[] = [];
        const remote = {
            mode: 'remote' as const,
            view: { saveRev: 0, serverTime: 0 },
            subscribe: () => () => undefined,
            cmd: async (name: string) => { remoteCalls.push(name); return { v: 1, reqId: 'r', ok: true as const, saveRev: 0, serverTime: 0, result: {} }; },
            query: async (name: string) => { remoteCalls.push(name); return { v: 1, reqId: 'r', ok: true as const, saveRev: 0, serverTime: 0, result: {} }; },
        } as IApiClient;
        const h = new HybridApiClient(local, remote, {
            isOnline: () => online,
            requiresIssuedSeed: (name, args) => name === 'reward.roll' && (args as { pool?: string }).pool === 'official',
            hasIssuedSeed: () => seeds.has,
        });
        return { h, remoteCalls, w };
    }

    it('A 級在線走遠端；離線回 E706，不碰本機錢包', async () => {
        const on = hybrid(true);
        await on.h.cmd('wallet.spend', { currency: 'gems', amount: 1, reason: 'T' });
        expect(on.remoteCalls).toEqual(['wallet.spend']);
        const off = hybrid(false);
        const res = await off.h.cmd('wallet.spend', { currency: 'gems', amount: 1, reason: 'T' });
        expect(!res.ok && res.errorCode).toBe('E706');
        expect(off.remoteCalls).toEqual([]);
    });

    it('B 級（金幣）離線照樣本機立即回應', async () => {
        const off = hybrid(false);
        const res = await off.h.cmd('wallet.spend', { currency: 'gold', amount: 10, reason: 'T' });
        expect(res.ok).toBe(true);
        expect(off.w.balance('gold')).toBe(90);
        expect(off.remoteCalls).toEqual([]);
    });

    it('TC-SRV-SYNC-18：要伺服器種子的擲骰沒有預發種子時回 E706，不改用本機種子', async () => {
        const seeds = { has: false };
        const x = hybrid(true, seeds);
        const res = await x.h.cmd('reward.roll', { pool: 'official' });
        expect(!res.ok && res.errorCode).toBe('E706');
        expect(x.remoteCalls).toEqual([]);
    });

    it('離線時雲端備份與下載回 E706', async () => {
        const off = hybrid(false);
        const a = await off.h.backupToCloud({});
        const b = await off.h.pullFromCloud();
        expect(!a.ok && a.errorCode).toBe('E706');
        expect(!b.ok && b.errorCode).toBe('E706');
    });
});
