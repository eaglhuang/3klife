/**
 * RewardSeedPool.test.ts — 獎勵抽獎接上種子池（PROG-2-12492；SRV-01 doc_spec_1609 第 6.1 節）
 *
 * 鎖住：掛了種子池時 reward.roll 每次取一個用途 reward 的種子、同種子同結果、種子來源寫進命令紀錄；
 * 配表 requiresIssuedSeed 的獎池在預發種子用完時回 E706 且不動帳；沒標記的獎池改用本機推導種子；
 * 冪等重送不取種子；沒掛種子池時維持舊行為（存檔裡的亂數會話前進）。
 *
 * Unity 對照：像把 Random.InitState 從「開機時間」改成「伺服器發的號碼牌」，同一張號碼牌必抽出同一個結果。
 */
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { ItemAuthority, StockTable } from '../assets/scripts/core/api/localserver/ItemCommands';
import type { RewardAuthority } from '../assets/scripts/core/api/localserver/RewardCommands';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { SeedPool } from '../assets/scripts/core/api/seed/SeedPool';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { isApiFail, type ApiResult } from '../assets/scripts/shared/api/ApiProtocol';
import type { RewardGrantResult } from '../assets/scripts/shared/api/ApiCommands';
import { deriveLocalSeed } from '../assets/scripts/shared/api/LocalSeed';
import type { CommandRecord, SeedBatchResponse } from '../assets/scripts/shared/api/ServerProtocol';
import type { HolderRef } from '../assets/scripts/shared/item/ItemConfig';
import { emptyItemMeta, type ItemMeta } from '../assets/scripts/shared/item/ItemRules';
import { normalizeRewardConfig, type RewardConfigV1 } from '../assets/scripts/shared/reward/RewardConfig';
import {
    emptyRewardMeta, REWARD_SEED_PURPOSE, rewardRollSeedHex, type RewardMeta,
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

/** 銅錢 1～1000 的區間獎池：不同種子幾乎必出不同數量，方便比對 */
function testConfig(): RewardConfigV1 {
    const entries = [{ id: 'c', weight: 1, effect: { kind: 'currency', id: 'bronze', amount: { min: 1, max: 1000 } } }];
    return normalizeRewardConfig({
        pools: [
            { id: 'POOL_FREE', entries, sources: ['quest'] },
            { id: 'POOL_RARE', entries, sources: ['quest'], requiresIssuedSeed: true },
        ],
        bundles: [],
    });
}

function batch(batchId: string, seeds: number[]): SeedBatchResponse {
    return { batchId, purpose: REWARD_SEED_PURPOSE, seeds, usedUpto: -1, issuedAt: 1_000, serverTime: 1_000 };
}

function rig(seedPool?: SeedPool) {
    const records: CommandRecord[] = [];
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), {
        now: () => 1_000,
        // 獎池不收付費幣 → reward.roll 為 B 級，寫命令紀錄
        tierContext: { poolCurrencies: () => [] },
        onCommandRecord: (r) => records.push(r),
        ...(seedPool ? { seedPool } : {}),
    });
    const wallet = new FakeWallet();
    const reward = new MemoryReward();
    bundle.setWallet(wallet);
    bundle.setItemAuthority(new MemoryItems());
    bundle.setRewardAuthority(reward);
    bundle.setRewardConfig(testConfig());
    bundle.setRewardHooks({ entropy: () => 'fixed-entropy' });
    return { api: bundle.api, wallet, reward, records };
}

type Rig = ReturnType<typeof rig>;

function roll(r: Rig, poolId: string, key: string): Promise<ApiResult<RewardGrantResult>> {
    return r.api.cmd<RewardGrantResult>('reward.roll', { poolId, grantKey: key, source: { kind: 'quest', ref: 'Q1' } }, { idemKey: `idem-${key}` });
}

function errorOf(res: ApiResult<unknown>): string {
    return isApiFail(res) ? res.errorCode : 'OK';
}

export function createRewardSeedPoolSuite(): TestSuite {
    const suite = new TestSuite('RewardSeedPool (獎勵抽獎接上種子池 PROG-2-12492)');

    suite.test('配表 requiresIssuedSeed 預設 false，填 true 才標記', () => {
        const cfg = testConfig();
        assert.isTrue(!cfg.pools.find((p) => p.id === 'POOL_FREE')!.requiresIssuedSeed, '沒填應為 false');
        assert.isTrue(cfg.pools.find((p) => p.id === 'POOL_RARE')!.requiresIssuedSeed, '填 true 應為 true');
    });

    suite.test('rewardRollSeedHex：同種子同結果、不同種子不同、格式為 64 字元 hex', () => {
        assert.equals(rewardRollSeedHex(11), rewardRollSeedHex(11));
        assert.isTrue(rewardRollSeedHex(11) !== rewardRollSeedHex(12), '不同種子應不同');
        assert.isTrue(/^[0-9a-f]{64}$/.test(rewardRollSeedHex(11)), '格式');
    });

    suite.test('掛種子池：每次抽取取一個 reward 種子，seedRef 寫進命令紀錄，存檔亂數會話不前進', async () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', [11, 22]));
        const r = rig(pool);
        const res = await roll(r, 'POOL_FREE', 'k1');
        assert.equals('OK', errorOf(res));
        assert.equals(1, pool.remaining(REWARD_SEED_PURPOSE));
        assert.equals(1, r.records.length);
        assert.equals(JSON.stringify({ kind: 'issued', batchId: 'b1', index: 0 }), JSON.stringify(r.records[0].seedRef));
        assert.isTrue(r.reward.rewardMeta.rng === undefined || r.reward.rewardMeta.rng === null, '有種子時不寫存檔亂數會話');
    });

    suite.test('同一個種子抽出同一個結果；不同種子結果不同（伺服器可重演）', async () => {
        const a = new SeedPool(); a.accept(batch('b1', [11]));
        const b = new SeedPool(); b.accept(batch('b9', [11]));
        const c = new SeedPool(); c.accept(batch('b1', [12]));
        const ra = rig(a); const rb = rig(b); const rc = rig(c);
        await roll(ra, 'POOL_FREE', 'k1');
        await roll(rb, 'POOL_FREE', 'other-key');
        await roll(rc, 'POOL_FREE', 'k1');
        assert.equals(ra.wallet.bag.bronze, rb.wallet.bag.bronze);
        assert.isTrue(ra.wallet.bag.bronze !== rc.wallet.bag.bronze, '不同種子應不同結果');
    });

    suite.test('企劃標記的獎池：預發種子用完回 E706，不動帳、不前進種子', async () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', [11]));
        const r = rig(pool);
        assert.equals('OK', errorOf(await roll(r, 'POOL_RARE', 'k1')));
        const before = r.wallet.bag.bronze;
        const res = await roll(r, 'POOL_RARE', 'k2');
        assert.equals('E706', errorOf(res));
        assert.equals(before, r.wallet.bag.bronze);
        assert.equals(1, r.records.length);
    });

    suite.test('沒標記的獎池：預發種子用完改用本機推導種子，紀錄為 local', async () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', [11]));
        const r = rig(pool);
        await roll(r, 'POOL_FREE', 'k1');
        const res = await roll(r, 'POOL_FREE', 'k2');
        assert.equals('OK', errorOf(res));
        assert.equals(2, r.records.length);
        const ref = r.records[1].seedRef as { kind: string; seed: number; batchId?: string };
        assert.equals('local', ref.kind);
        assert.equals(deriveLocalSeed(11, r.records[1].seq), ref.seed);
        assert.equals('b1', ref.batchId);
    });

    suite.test('沒領過種子：標記的獎池回 E706；沒標記的也要連線（種子池回需要連線）', async () => {
        const r = rig(new SeedPool());
        assert.equals('E706', errorOf(await roll(r, 'POOL_RARE', 'k1')));
        assert.equals('E706', errorOf(await roll(r, 'POOL_FREE', 'k2')));
        assert.equals(0, r.records.length);
    });

    suite.test('同 grantKey 重送回原結果、不取種子', async () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', [11, 22]));
        const r = rig(pool);
        await roll(r, 'POOL_FREE', 'k1');
        const again = await r.api.cmd<RewardGrantResult>('reward.roll', { poolId: 'POOL_FREE', grantKey: 'k1', source: { kind: 'quest', ref: 'Q1' } }, { idemKey: 'idem-k1-retry' });
        assert.equals('OK', errorOf(again));
        assert.equals(1, pool.remaining(REWARD_SEED_PURPOSE));
    });

    suite.test('沒掛種子池：維持舊行為，存檔亂數會話前進', async () => {
        const r = rig();
        assert.equals('OK', errorOf(await roll(r, 'POOL_FREE', 'k1')));
        assert.isTrue(!!r.reward.rewardMeta.rng, '舊行為應寫入亂數會話');
        assert.equals(1, r.reward.rewardMeta.rng!.stepIndex > 0 ? 1 : 0);
    });

    return suite;
}
