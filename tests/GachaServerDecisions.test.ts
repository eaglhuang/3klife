/**
 * GachaServerDecisions.test.ts — 使用者 2026-12-20 對總PM 裁定信回「都對，照改」的遊戲端（PROG-2-12541、PROG-2-12542）
 *
 * 鎖住：
 * - 限定池 POOL_LIMITED 的輪替與 limited-pool-schedule.json 相同；焦點每週換一位。
 * - 有伺服器時限定池用靈玉抽改問伺服器；沒有伺服器（純單機版）照舊走舊引擎。
 * - 伺服器回傳的本池計數（含天命累計）鏡像到本機；天命商店額度＝本機池＋gems 池。
 * - gems 池有兌換資格時，天命兌換改問伺服器（帶目標武將），本機池的資格不動。
 * - 紅顏 gems 池第一次伺服器抽之前，把本機舊保底交給伺服器一次；同一輪遊戲不重送；武將 gems 池不送。
 * - 舊保底轉換：紅顏池舊紀錄轉到 POOL_HEROINE、限定池舊天命值轉到 POOL_LIMITED（之後交給伺服器），不歸零。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { RewardAuthority } from '../assets/scripts/core/api/localserver/RewardCommands';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { createGeneralGrantHandler, RewardGachaPort, type LegacyPityImportFn, type ServerRedeemFn, type ServerRollFn, type ServerRollResult } from '../assets/scripts/core/gacha/RewardGachaPull';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { findPool, normalizeRewardConfig, rotationFocusOf, withRotation } from '../assets/scripts/shared/reward/RewardConfig';
import { buildRewardPools, currencyPoolIdsOf, legacyPityPoolsOf, legacyPoolIdsOf } from '../assets/scripts/shared/reward/RewardRoster';
import { emptyRewardMeta, type RewardMeta } from '../assets/scripts/shared/reward/RewardRules';
import { migrateLegacyPity } from '../assets/scripts/core/gacha/GachaPityMigration';

const ROOT = path.resolve(__dirname, '..');
const readJson = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf-8'));
const DAY = 86_400_000;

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

interface RigOptions { roll?: ServerRollFn | null; redeem?: ServerRedeemFn; importPity?: LegacyPityImportFn }

function rig(opts: RigOptions = {}) {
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
    if (opts.roll) port = port.withServerRoll(opts.roll);
    if (opts.redeem) port = port.withServerRedeem(opts.redeem);
    if (opts.importPity) port = port.withLegacyPityImport(opts.importPity, cfg.pools.filter((p) => p.acceptsLegacyPity).map((p) => p.id));
    return { wallet, reward, owned, port, cfg, raw };
}

/** 假伺服器抽取：回池內前 count 個項目，並回本池計數（累計 +count） */
function fakeRoll(calls: Array<Record<string, unknown>>, tallyBase = 0): ServerRollFn {
    const { cfg } = rig();
    return async (args) => {
        calls.push(args as unknown as Record<string, unknown>);
        const pool = findPool(cfg, args.poolId)!;
        const tally = pool.tallies[0];
        const result: ServerRollResult = {
            grantKey: args.grantKey, poolId: args.poolId, count: args.count, spent: { gems: args.count === 10 ? 1350 : 150 * args.count },
            items: pool.entries.slice(0, args.count).map((e) => ({ entryId: e.id, tier: e.tier, effect: e.effect })),
            pities: [],
            counters: tally ? { [tally.counterKey]: tallyBase + args.count, [tally.spentKey]: 0 } : {},
            balance: { gems: 4000 },
        };
        return { ok: true, result };
    };
}

export function createGachaServerDecisionsSuite(): TestSuite {
    const suite = new TestSuite('GachaServerDecisions（限定池、gems 兌換、舊紅顏保底改伺服器 PROG-2-12541／12532）');

    suite.test('POOL_LIMITED 的輪替與 limited-pool-schedule.json 相同；焦點每週換一位', () => {
        const { cfg } = rig();
        const pool = findPool(cfg, 'POOL_LIMITED')!;
        const schedule = readJson('assets/resources/data/limited-pool-schedule.json') as { rotations: Array<{ anchorMs: number; periodDays: number; generalIds: string[] }> };
        const rot = schedule.rotations[0];
        assert.equals(JSON.stringify({ anchorMs: rot.anchorMs, periodDays: rot.periodDays, generalIds: rot.generalIds }), JSON.stringify(pool.rotation));
        assert.equals(rot.generalIds[0], rotationFocusOf(pool, rot.anchorMs + DAY));
        assert.equals(rot.generalIds[1], rotationFocusOf(pool, rot.anchorMs + 8 * DAY));
        assert.equals(null, rotationFocusOf(pool, rot.anchorMs - 1));
        for (const id of rot.generalIds) assert.isTrue(pool.entries.some((e) => e.effect.generalId === id && e.tier === 'SSR'), `${id} 在限定池 SSR`);
        const week2 = withRotation(pool, rot.anchorMs + 8 * DAY);
        const ups = week2.entries.filter((e) => e.group === 'up').map((e) => e.effect.generalId);
        assert.equals(JSON.stringify([rot.generalIds[1]]), JSON.stringify(ups));
    });

    suite.test('限定池：有伺服器時用靈玉抽改問伺服器（POOL_LIMITED）；沒有伺服器時不走共通 API（舊引擎）', async () => {
        const calls: Array<Record<string, unknown>> = [];
        const online = rig({ roll: fakeRoll(calls) });
        assert.isTrue(online.port.handles('limited-pool'));
        await online.port.pull({ poolId: 'limited-pool', count: 10, currency: 'gems', cost: 1350 });
        assert.equals('POOL_LIMITED', calls[0].poolId);
        assert.equals(4000, online.wallet.bag.gems);
        const offline = rig();
        assert.isFalse(offline.port.handles('limited-pool'));
    });

    suite.test('伺服器回傳的本池計數（含天命累計）鏡像到本機；天命商店額度＝本機池＋gems 池', async () => {
        const calls: Array<Record<string, unknown>> = [];
        const { port, reward } = rig({ roll: fakeRoll(calls, 195) });
        await port.pull({ poolId: 'GENERAL_STANDARD_01', count: 10, currency: 'gems', cost: 1350 });
        assert.equals(205, reward.rewardMeta.pity['gacha.general_gems.pulls']);
        const tally = await port.tally('GENERAL_STANDARD_01');
        assert.equals(1, tally?.credits ?? -1);
    });

    suite.test('gems 池有資格：兌換問伺服器並帶目標武將，本機池資格不動；沒有資格走本機池', async () => {
        const redeemCalls: Array<Record<string, unknown>> = [];
        const redeem: ServerRedeemFn = async (args) => {
            redeemCalls.push(args as unknown as Record<string, unknown>);
            return { ok: true, result: { grantKey: args.grantKey, poolId: args.poolId, targetId: args.targetId, counters: { 'gacha.general_gems.pulls': 205, 'gacha.general_gems.exchanged': 1 } } };
        };
        const { port, reward } = rig({ roll: fakeRoll([], 195), redeem });
        await port.pull({ poolId: 'GENERAL_STANDARD_01', count: 10, currency: 'gems', cost: 1350 });
        assert.isTrue(await port.redeem('GENERAL_STANDARD_01', 'r1', 'lu-bu'));
        assert.equals(1, redeemCalls.length);
        assert.equals('POOL_GENERAL_GEMS', redeemCalls[0].poolId);
        assert.equals('lu-bu', redeemCalls[0].targetId);
        assert.equals(1, reward.rewardMeta.pity['gacha.general_gems.exchanged']);
        assert.equals(undefined, reward.rewardMeta.pity['gacha.general.exchanged']);
        // gems 池資格用完、本機池也沒有：回 false，不再問伺服器
        assert.isFalse(await port.redeem('GENERAL_STANDARD_01', 'r2', 'lu-bu'));
        assert.equals(1, redeemCalls.length);
    });

    suite.test('紅顏 gems 池第一次伺服器抽前交出本機舊保底一次；同一輪不重送；武將 gems 池不送', async () => {
        const imports: Array<{ poolId: string; counters: Record<string, number> }> = [];
        const order: string[] = [];
        const importPity: LegacyPityImportFn = async (poolId, counters) => { imports.push({ poolId, counters }); order.push('import'); return 'ok'; };
        const rolls: Array<Record<string, unknown>> = [];
        const roll: ServerRollFn = async (args) => { order.push('roll'); return fakeRoll(rolls)(args); };
        const { port, reward } = rig({ roll, importPity });
        reward.rewardMeta = { ...reward.rewardMeta, pity: { 'gacha.heroine.ssr': 30, 'gacha.heroine.pulls': 120 } };
        await port.pull({ poolId: 'support-pool', count: 1, currency: 'gems', cost: 150 });
        await port.pull({ poolId: 'support-pool', count: 1, currency: 'gems', cost: 150 });
        await port.pull({ poolId: 'GENERAL_STANDARD_01', count: 1, currency: 'gems', cost: 150 });
        assert.equals(1, imports.length);
        assert.equals('POOL_HEROINE', imports[0].poolId);
        assert.equals(30, imports[0].counters['gacha.heroine.ssr']);
        assert.equals(120, imports[0].counters['gacha.heroine.pulls']);
        assert.equals('import,roll,roll,roll', order.join(','));
    });

    suite.test('匯入連不上：不抽、下次再送', async () => {
        let attempts = 0;
        const importPity: LegacyPityImportFn = async () => { attempts += 1; return attempts === 1 ? 'offline' : 'ok'; };
        const rolls: Array<Record<string, unknown>> = [];
        const { port, reward } = rig({ roll: fakeRoll(rolls), importPity });
        reward.rewardMeta = { ...reward.rewardMeta, pity: { 'gacha.heroine.ssr': 3 } };
        let message = '';
        try { await port.pull({ poolId: 'support-pool', count: 1, currency: 'gems', cost: 150 }); } catch (e) { message = e instanceof Error ? e.message : String(e); }
        assert.isTrue(message.includes('連線'), message);
        assert.equals(0, rolls.length);
        await port.pull({ poolId: 'support-pool', count: 1, currency: 'gems', cost: 150 });
        assert.equals(2, attempts);
        assert.equals(1, rolls.length);
    });

    suite.test('舊保底轉換：紅顏池舊紀錄轉到 POOL_HEROINE，不再轉到券池', () => {
        const { cfg, raw } = rig();
        const map = legacyPityPoolsOf(raw);
        assert.equals('POOL_HEROINE', map['support-pool']);
        assert.equals('POOL_GENERAL_MAIN', map.GENERAL_STANDARD_01);
        const book = { 'support-pool': { pullCount: 37, lastSsrPull: 0 } };
        const out = migrateLegacyPity(book, emptyRewardMeta(), cfg.pools, map);
        assert.equals(37, out.meta.pity['gacha.heroine.ssr']);
        assert.equals(undefined, out.meta.pity['gacha.heroine_ticket.ssr']);
    });

    suite.test('限定池舊天命值（12/20 14:15 裁定）：舊紀錄轉到 POOL_LIMITED，第一次伺服器抽限定池前交給伺服器', async () => {
        const { cfg, raw } = rig();
        const map = legacyPityPoolsOf(raw);
        assert.equals('POOL_LIMITED', map['limited-pool']);
        const out = migrateLegacyPity({ 'limited-pool': { pullCount: 150, lastSsrPull: 140 } }, emptyRewardMeta(), cfg.pools, map);
        assert.equals(150, out.meta.pity['gacha.limited.pulls']);
        assert.equals(10, out.meta.pity['gacha.limited.ssr']);
        const imports: Array<{ poolId: string; counters: Record<string, number> }> = [];
        const importPity: LegacyPityImportFn = async (poolId, counters) => { imports.push({ poolId, counters }); return 'ok'; };
        const online = rig({ roll: fakeRoll([]), importPity });
        online.reward.rewardMeta = { ...online.reward.rewardMeta, pity: { ...out.meta.pity } };
        await online.port.pull({ poolId: 'limited-pool', count: 1, currency: 'gems', cost: 150 });
        assert.equals(1, imports.length);
        assert.equals('POOL_LIMITED', imports[0].poolId);
        assert.equals(150, imports[0].counters['gacha.limited.pulls']);
    });

    return suite;
}
