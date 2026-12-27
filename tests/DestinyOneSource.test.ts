/**
 * 天命值兩個來源不同步（名將池）：天命商店讀獎池累計（兌換也扣它），畫面詳情讀舊保底表。目前紅，修好應轉綠。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { RewardAuthority } from '../assets/scripts/core/api/localserver/RewardCommands';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { LocalGachaApi } from '../assets/scripts/core/gacha/LocalGachaApi';
import { createGeneralGrantHandler, pullByQuote, RewardGachaPort } from '../assets/scripts/core/gacha/RewardGachaPull';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { tierOf } from '../assets/scripts/shared/api/CommandTier';
import { rewardTierContext } from '../assets/scripts/shared/api/ServerConfigBundle';
import { findPool, normalizeRewardConfig, type RewardConfigV1 } from '../assets/scripts/shared/reward/RewardConfig';
import { buildRewardPools, currencyPoolIdsOf, legacyPoolIdsOf } from '../assets/scripts/shared/reward/RewardRoster';
import { emptyRewardMeta, type RewardMeta } from '../assets/scripts/shared/reward/RewardRules';

import { parseGachaMainPools } from '../assets/scripts/core/gacha/GachaApi';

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

function config(): { cfg: RewardConfigV1; raw: unknown; generals: GeneralConfig[] } {
    const generals = readJson('assets/resources/data/generals.json') as GeneralConfig[];
    const raw = readJson('assets/resources/data/gacha-reward-pools.json');
    const base = normalizeRewardConfig(readJson('assets/resources/data/reward-config.json'));
    return { cfg: { ...base, pools: [...base.pools, ...buildRewardPools(raw, generals)] }, raw, generals };
}

function rig() {
    const { cfg, raw, generals } = config();
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
    const wallet = new FakeWallet();
    const reward = new MemoryReward();
    bundle.setWallet(wallet);
    bundle.setRewardAuthority(reward);
    bundle.setRewardConfig(cfg);
    bundle.setRewardHooks({ entropy: () => 'split-entropy' });
    const byId = new Map(generals.map((g) => [g.id, g]));
    const owned = new Set<string>();
    bundle.registerRewardEffect('general', createGeneralGrantHandler({
        resolve: (id) => byId.get(id) ?? null,
        enroll: (g) => { const duplicate = owned.has(g.id); owned.add(g.id); return { duplicate }; },
    }));
    const port = new RewardGachaPort(bundle.api, legacyPoolIdsOf(raw), { resolveGeneral: (id) => byId.get(id) ?? null })
        .withCurrencyPools(currencyPoolIdsOf(raw));
    return { bundle, wallet, reward, port };
}

export function createDestinyOneSourceSuite(): TestSuite {
    const suite = new TestSuite('DestinyOneSource（天命值只有一個真值）');
    suite.test('名將池銅錢抽 250 後，畫面的天命值要和天命商店一致', async () => {
        const { port, wallet } = rig();
        wallet.bag.bronze = 1_000_000;
        for (let i = 0; i < 25; i += 1) await port.pull({ poolId: 'GENERAL_STANDARD_01', count: 10, currency: 'bronze', cost: 10, requestId: `d${i}` });
        const tally = await port.tally('GENERAL_STANDARD_01');
        assert.equals(1, tally!.credits, '商店：可兌換 1 次');
        const pools = parseGachaMainPools(readJson('assets/resources/data/gacha-main-pools.json')).filter((p) => p.poolId === 'GENERAL_STANDARD_01');
        const api = new LocalGachaApi({
            system: { pool: () => ({ poolType: 'standard' }) },
            service: { getPoolPityState: () => ({ pullCount: 0, lastSsrPull: 0 }), getOpenLimitedWindow: () => null, ratesOf: () => ({ SSR: 0.03, SR: 0.1, R: 0.87 }) },
            pools: () => pools, candidates: () => [], reward: () => port,
        } as never);
        (api as unknown as { getWallet: () => Promise<unknown> }).getWallet = async () => ({ gems: 0, bronze: 1000, tickets: 0 });
        const [dto] = await api.listPools(0);
        assert.equals(200 - tally!.toNext, dto.pity.destinyCurrent, '詳情寫的天命值和商店的累計不同');
    });
    return suite;
}
