/**
 * GachaServerRoll.test.ts — 遊戲接上伺服器抽 gems 池（PROG-2-12528）
 *
 * 鎖住：
 * - ServerLink.serverRoll 送 /api/v1/cmd（cmd、args、idemKey、configVer），連不上回 offline。
 * - 用 gems 抽：改問伺服器，本機不抽、不扣 gems；伺服器抽到的武將照原流程入冊，本機 gems 對齊伺服器餘額。
 * - 用銅錢抽：照舊本機抽。
 * - 連不上：丟「要連線」錯誤，本機名冊、錢包都不動。
 * - 同 grantKey 再套用不會重複入冊。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { RewardAuthority } from '../assets/scripts/core/api/localserver/RewardCommands';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { CommandOutbox } from '../assets/scripts/core/api/outbox/CommandOutbox';
import type { FetchLike } from '../assets/scripts/core/api/remote/HttpTransport';
import { ServerLink, type ServerRollResult } from '../assets/scripts/core/api/remote/ServerLink';
import { createGeneralGrantHandler, RewardGachaPort, type ServerRollFn } from '../assets/scripts/core/gacha/RewardGachaPull';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { findPool, normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { buildRewardPools, currencyPoolIdsOf, legacyPoolIdsOf } from '../assets/scripts/shared/reward/RewardRoster';
import { emptyRewardMeta, type RewardMeta } from '../assets/scripts/shared/reward/RewardRules';

const ROOT = path.resolve(__dirname, '..');
const readJson = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf-8'));

class MemoryReward implements RewardAuthority {
    public rewardMeta: RewardMeta = emptyRewardMeta();
    public meta(): RewardMeta { return this.rewardMeta; }
    public setMeta(meta: RewardMeta): void { this.rewardMeta = meta; }
}

class FakeWallet implements WalletAuthority {
    public bag: Record<string, number> = { gems: 5000, bronze: 5000, tickets: 100 };
    public balance(c: string): number { return this.bag[c] ?? 0; }
    public spend(c: string, a: number): boolean { if (this.balance(c) < a) return false; this.bag[c] = this.balance(c) - a; return true; }
    public snapshot(): Record<string, number> { return { ...this.bag }; }
    public credit(c: string, a: number): void { this.bag[c] = this.balance(c) + a; }
}

function rig(serverRoll: ServerRollFn | null) {
    const generals = readJson('assets/resources/data/generals.json') as GeneralConfig[];
    const raw = readJson('assets/resources/data/gacha-reward-pools.json');
    const base = normalizeRewardConfig(readJson('assets/resources/data/reward-config.json'));
    const cfg = { ...base, pools: [...base.pools, ...buildRewardPools(raw, generals)] };
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
    const wallet = new FakeWallet();
    const reward = new MemoryReward();
    bundle.setWallet(wallet);
    bundle.setRewardAuthority(reward);
    bundle.setRewardConfig(cfg);
    bundle.setRewardHooks({ entropy: () => 'srv-entropy' });
    const byId = new Map(generals.map((g) => [g.id, g]));
    const owned = new Set<string>();
    bundle.registerRewardEffect('general', createGeneralGrantHandler({
        resolve: (id) => byId.get(id) ?? null,
        enroll: (g) => { const duplicate = owned.has(g.id); owned.add(g.id); return { duplicate }; },
    }));
    let port = new RewardGachaPort(bundle.api, legacyPoolIdsOf(raw), { resolveGeneral: (id) => byId.get(id) ?? null }, () => 1_000, true)
        .withCurrencyPools(currencyPoolIdsOf(raw));
    if (serverRoll) port = port.withServerRoll(serverRoll);
    return { wallet, reward, owned, port, cfg };
}

/** 假伺服器抽取：回 gems 池前 count 個武將項目，餘額 777 */
function fakeServer(calls: Array<Record<string, unknown>>): ServerRollFn {
    const { cfg } = rig(null);
    const pool = findPool(cfg, 'POOL_GENERAL_GEMS')!;
    return async (args) => {
        calls.push(args as unknown as Record<string, unknown>);
        const result: ServerRollResult = {
            grantKey: args.grantKey, poolId: args.poolId, count: args.count, spent: { gems: 1500 },
            items: pool.entries.slice(0, args.count).map((e) => ({ entryId: e.id, tier: e.tier, effect: e.effect })),
            pities: [{ tier: 'SSR', counterKey: 'gacha.general_gems.ssr', counter: 7, count: 7, softAt: null, hardAt: 90, nextRate: 0.03 } as never],
            balance: { gems: 777 },
        };
        return { ok: true, result };
    };
}

export function createGachaServerRollSuite(): TestSuite {
    const suite = new TestSuite('GachaServerRoll（遊戲接上伺服器抽 gems 池 PROG-2-12528）');

    suite.test('ServerLink.serverRoll：送 /api/v1/cmd 帶 cmd、args、idemKey、configVer；連不上回 offline', async () => {
        const sent: Array<{ path: string; body: Record<string, unknown> }> = [];
        let offline = false;
        const fetch: FetchLike = async (url, init) => {
            if (offline) throw new Error('ECONNREFUSED');
            const p = url.replace(/^https?:\/\/[^/]+/, '');
            const body = JSON.parse(String(init.body)) as Record<string, unknown>;
            sent.push({ path: p, body });
            const reply = (o: unknown) => ({ status: 200, headers: { get: () => null }, text: async () => JSON.stringify(o) });
            if (p === '/api/v1/auth/guest') return reply({ ok: true, result: { playerId: 'p', accessToken: 't', accessExpiresAt: Date.now() + 900_000, refreshToken: 'r', refreshExpiresAt: Date.now() + 9e8 } });
            return reply({ ok: true, result: { grantKey: 'g1', poolId: 'POOL_GENERAL_GEMS', count: 1, spent: { gems: 150 }, items: [], pities: [], balance: { gems: 50 } } });
        };
        const data = new Map<string, string>();
        const link = new ServerLink({ baseUrl: 'http://127.0.0.1:8787', fetch, platform: 'web', clientVersion: 't', storage: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } }, outbox: new CommandOutbox(), newDeviceId: () => 'test-device-0001' });
        const ok = await link.serverRoll({ poolId: 'POOL_GENERAL_GEMS', count: 1, grantKey: 'g1', source: { kind: 'shop', ref: 'x' } }, 'cfg1-0123456789abcdef');
        assert.isTrue(ok.ok);
        const cmd = sent.find((s) => s.path === '/api/v1/cmd')!;
        assert.equals('reward.roll', cmd.body.cmd);
        assert.equals('cfg1-0123456789abcdef', cmd.body.configVer);
        assert.isTrue(typeof cmd.body.idemKey === 'string' && (cmd.body.idemKey as string).length > 0);
        assert.equals('POOL_GENERAL_GEMS', (cmd.body.args as { poolId: string }).poolId);
        offline = true;
        const off = await link.serverRoll({ poolId: 'POOL_GENERAL_GEMS', count: 1, grantKey: 'g2', source: { kind: 'shop', ref: 'x' } }, 'cfg1-0123456789abcdef');
        assert.isFalse(off.ok);
        if (!off.ok) assert.equals('offline', off.reason);
    });

    suite.test('用 gems 抽：問伺服器、本機不扣 gems 而是對齊伺服器餘額、抽到的武將入冊、保底顯示伺服器的值', async () => {
        const calls: Array<Record<string, unknown>> = [];
        const { port, wallet, owned, reward } = rig(fakeServer(calls));
        const out = await port.pull({ poolId: 'GENERAL_STANDARD_01', count: 10, currency: 'gems', cost: 1500 });
        assert.equals(1, calls.length);
        assert.equals('POOL_GENERAL_GEMS', calls[0].poolId);
        assert.equals(10, out.results.length);
        assert.equals(777, wallet.bag.gems);
        assert.equals(10, owned.size);
        assert.equals(7, reward.rewardMeta.pity['gacha.general_gems.ssr']);
    });

    suite.test('用銅錢抽：照舊本機抽，不問伺服器', async () => {
        const calls: Array<Record<string, unknown>> = [];
        const { port, wallet } = rig(fakeServer(calls));
        await port.pull({ poolId: 'GENERAL_STANDARD_01', count: 10, currency: 'bronze', cost: 1500 });
        assert.equals(0, calls.length);
        assert.equals(5000 - 1500, wallet.bag.bronze);
        assert.equals(5000, wallet.bag.gems);
    });

    suite.test('連不上：丟「要連線」錯誤，名冊與錢包不動', async () => {
        const { port, wallet, owned } = rig(async () => ({ ok: false, reason: 'offline' as const }));
        let message = '';
        try { await port.pull({ poolId: 'GENERAL_STANDARD_01', count: 1, currency: 'gems', cost: 150 }); } catch (e) { message = e instanceof Error ? e.message : String(e); }
        assert.isTrue(message.includes('連線'), message);
        assert.equals(5000, wallet.bag.gems);
        assert.equals(0, owned.size);
    });

    suite.test('同 grantKey 再套用：不重複入冊', async () => {
        const calls: Array<Record<string, unknown>> = [];
        const { port, owned } = rig(fakeServer(calls));
        await port.pull({ poolId: 'GENERAL_STANDARD_01', count: 3, currency: 'gems', cost: 450, requestId: 'same' });
        const before = owned.size;
        await port.pull({ poolId: 'GENERAL_STANDARD_01', count: 3, currency: 'gems', cost: 450, requestId: 'same' });
        assert.equals(before, owned.size);
    });

    suite.test('沒設伺服器（純單機版）：用 gems 也照舊本機抽、本機扣 gems', async () => {
        const { port, wallet } = rig(null);
        await port.pull({ poolId: 'GENERAL_STANDARD_01', count: 1, currency: 'gems', cost: 150 });
        assert.equals(5000 - 150, wallet.bag.gems);
    });

    return suite;
}
