/**
 * RewardRollOutput.test.ts — 抽獎結果摘要（PROG-2-12524）
 *
 * 鎖住：用種子池抽時，命令紀錄附 localResultHash，值等於用 shared 函式獨立重算
 * （同種子、同獎池、同抽前保底 → rollPool → rewardRollOutput → commandResultHash），也就是伺服器重演會做的事；
 * 產出只含可重演的部分（不含 applied、trace），保底只含本池的計數；沒掛種子池不附摘要。
 *
 * Unity 對照：像在 Random.InitState(seed) 之後只記「抽到哪張卡、保底剩幾抽」，不記「卡進了背包第幾格」。
 */
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { ItemAuthority, StockTable } from '../assets/scripts/core/api/localserver/ItemCommands';
import type { RewardAuthority } from '../assets/scripts/core/api/localserver/RewardCommands';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { SeedPool } from '../assets/scripts/core/api/seed/SeedPool';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { commandResultHash } from '../assets/scripts/shared/api/CommandResultHash';
import type { CommandRecord, SeedBatchResponse } from '../assets/scripts/shared/api/ServerProtocol';
import { DeterministicRngSession } from '../assets/scripts/shared/foundation/DeterministicRng';
import type { HolderRef } from '../assets/scripts/shared/item/ItemConfig';
import { emptyItemMeta, type ItemMeta } from '../assets/scripts/shared/item/ItemRules';
import { normalizeRewardConfig, type RewardConfigV1 } from '../assets/scripts/shared/reward/RewardConfig';
import {
    emptyRewardMeta, REWARD_SEED_PURPOSE, rewardRollOutput, rewardRollSeedHex, rollPool, type RewardMeta,
} from '../assets/scripts/shared/reward/RewardRules';

class FakeWallet implements WalletAuthority {
    public bag: Record<string, number> = { bronze: 0 };
    public balance(currency: string): number { return this.bag[currency] ?? 0; }
    public spend(currency: string, amount: number): boolean {
        if (this.balance(currency) < amount) return false;
        this.bag[currency] = this.balance(currency) - amount;
        return true;
    }
    public snapshot(): Record<string, number> { return { ...this.bag }; }
    public credit(currency: string, amount: number): void { this.bag[currency] = this.balance(currency) + amount; }
}

class MemoryItems implements ItemAuthority {
    public stock: Record<string, number> = {};
    public itemMeta: ItemMeta = emptyItemMeta();
    public read(holder: HolderRef, container: string): StockTable | null { return holder.kind === 'household' && container === 'main' ? { ...this.stock } : null; }
    public write(_h: HolderRef, _c: string, next: StockTable): void { this.stock = { ...next }; }
    public meta(): ItemMeta { return this.itemMeta; }
    public setMeta(meta: ItemMeta): void { this.itemMeta = meta; }
}

class MemoryReward implements RewardAuthority {
    public rewardMeta: RewardMeta = emptyRewardMeta();
    public meta(): RewardMeta { return this.rewardMeta; }
    public setMeta(meta: RewardMeta): void { this.rewardMeta = meta; }
}

/** 三階獎池，保底 3 抽必出 SR，另有累計計數；再放一個別的池的計數，確認摘要不會帶到 */
function testConfig(): RewardConfigV1 {
    return normalizeRewardConfig({
        pools: [{
            id: 'POOL_P', tiers: ['R', 'SR'], sources: ['quest'], maxCount: 10,
            entries: [
                { id: 'r1', tier: 'R', weight: 90, effect: { kind: 'currency', id: 'bronze', amount: { min: 1, max: 100 } } },
                { id: 's1', tier: 'SR', weight: 10, effect: { kind: 'currency', id: 'bronze', amount: 1000 } },
            ],
            pity: [{ counterKey: 'p.sr', tier: 'SR', hard: { count: 3, guaranteeTier: 'SR' } }],
            tallies: [{ counterKey: 'p.pulls', creditEvery: 100, spentKey: 'p.exchanged' }],
        }],
        bundles: [],
    });
}

function batch(seeds: number[]): SeedBatchResponse {
    return { batchId: 'b1', purpose: REWARD_SEED_PURPOSE, seeds, usedUpto: -1, issuedAt: 1_000, serverTime: 1_000 };
}

function rig(seedPool?: SeedPool) {
    const records: CommandRecord[] = [];
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), {
        now: () => 1_000,
        tierContext: { poolCurrencies: () => [] },
        onCommandRecord: (r) => records.push(r),
        ...(seedPool ? { seedPool } : {}),
    });
    const reward = new MemoryReward();
    reward.rewardMeta = { ...emptyRewardMeta(), pity: { 'other.pool': 7 } };
    bundle.setWallet(new FakeWallet());
    bundle.setItemAuthority(new MemoryItems());
    bundle.setRewardAuthority(reward);
    bundle.setRewardConfig(testConfig());
    bundle.setRewardHooks({ entropy: () => 'fixed-entropy' });
    return { api: bundle.api, reward, records };
}

async function roll(r: ReturnType<typeof rig>, key: string, count = 1): Promise<void> {
    await r.api.cmd('reward.roll', { poolId: 'POOL_P', count, grantKey: key, source: { kind: 'quest', ref: 'Q1' } }, { idemKey: `idem-${key}` });
}

/** 伺服器會做的事：同種子、同獎池、同抽前保底獨立重算摘要 */
function expectedHash(seed: number, count: number, pityBefore: Record<string, number>): { hash: string; pityAfter: Record<string, number> } {
    const pool = testConfig().pools[0];
    const rolled = rollPool(pool, count, DeterministicRngSession.restore({ seedHex: rewardRollSeedHex(seed), stepIndex: 0 }), pityBefore);
    return { hash: commandResultHash('reward.roll', rewardRollOutput(pool, count, rolled)), pityAfter: rolled.pity };
}

export function createRewardRollOutputSuite(): TestSuite {
    const suite = new TestSuite('RewardRollOutput (抽獎結果摘要 PROG-2-12524)');

    suite.test('用種子抽：紀錄附 localResultHash，等於獨立重算的結果（連抽兩次，保底接續）', async () => {
        const pool = new SeedPool();
        pool.accept(batch([11, 22, 33]));
        const r = rig(pool);
        await roll(r, 'k1', 2);
        await roll(r, 'k2', 3);
        assert.equals(2, r.records.length);
        const first = expectedHash(11, 2, { 'other.pool': 7 });
        assert.equals(first.hash, r.records[0].localResultHash);
        const second = expectedHash(22, 3, first.pityAfter);
        assert.equals(second.hash, r.records[1].localResultHash);
    });

    suite.test('產出只含可重演的部分：不含 applied、trace；保底只含本池的計數', () => {
        const pool = testConfig().pools[0];
        const rolled = rollPool(pool, 2, DeterministicRngSession.restore({ seedHex: rewardRollSeedHex(11), stepIndex: 0 }), { 'other.pool': 7 });
        const out = rewardRollOutput(pool, 2, rolled) as { poolId: string; count: number; picks: Array<Record<string, unknown>>; pity: Record<string, number> };
        assert.equals('POOL_P', out.poolId);
        assert.equals(2, out.count);
        assert.equals(2, out.picks.length);
        assert.equals('effect,entryId,tier', Object.keys(out.picks[0]).sort().join(','));
        assert.equals('p.pulls,p.sr', Object.keys(out.pity).sort().join(','));
        assert.equals(2, out.pity['p.pulls']);
    });

    suite.test('沒掛種子池：不附 localResultHash（伺服器無從重演）', async () => {
        const r = rig();
        await roll(r, 'k1');
        assert.equals(1, r.records.length);
        assert.equals(undefined, r.records[0].localResultHash);
    });

    return suite;
}
