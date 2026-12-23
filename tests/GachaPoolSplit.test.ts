/**
 * GachaPoolSplit.test.ts — 拆池（PROG-2-12526；使用者 2026-12-20 選「拆成兩個池」）
 *
 * 鎖住：武將池依付款分成銅錢池（B 級）與 gems 池（A 級），紅顏池分成抽卡券池（B 級）與 gems 池（A 級），保底 key 不共用；
 * 畫面池＋付款貨幣找得到對的獎池；用 gems 抽不會動到銅錢池的保底；紅顏池券＋gems 混付時券也真的扣掉。
 *
 * Unity 對照：同一個抽卡按鈕，依付款方式呼叫不同的 GachaTable，兩張表各記各的保底。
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

export function createGachaPoolSplitSuite(): TestSuite {
    const suite = new TestSuite('GachaPoolSplit（拆池 PROG-2-12526）');

    suite.test('獎池檔：銅錢池、券池是 B 級；兩個 gems 池是 A 級；各池保底 key 不共用', () => {
        const { cfg } = config();
        const ctx = rewardTierContext(() => cfg);
        const tier = (id: string) => tierOf('reward.roll', { poolId: id }, ctx);
        assert.equals('B', tier('POOL_GENERAL_MAIN'));
        assert.equals('A', tier('POOL_GENERAL_GEMS'));
        assert.equals('B', tier('POOL_HEROINE_TICKET'));
        assert.equals('A', tier('POOL_HEROINE'));
        const keysOf = (id: string) => {
            const p = findPool(cfg, id)!;
            return [...p.pity.map((l) => l.counterKey), ...p.tallies.flatMap((t) => [t.counterKey, t.spentKey])];
        };
        const all = ['POOL_GENERAL_MAIN', 'POOL_GENERAL_GEMS', 'POOL_HEROINE_TICKET', 'POOL_HEROINE'].flatMap(keysOf);
        assert.equals(all.length, new Set(all).size, '保底與累計計數 key 不可共用');
    });

    suite.test('gems 池與原池抽的內容相同（項目與機率一樣，只差付款與保底 key）', () => {
        const { cfg } = config();
        const same = (a: string, b: string) => {
            const pa = findPool(cfg, a)!; const pb = findPool(cfg, b)!;
            assert.equals(JSON.stringify(pa.entries), JSON.stringify(pb.entries), `${a} 與 ${b} 項目應相同`);
            assert.equals(JSON.stringify(pa.pity.map((l) => [l.tier, l.hardCount])), JSON.stringify(pb.pity.map((l) => [l.tier, l.hardCount])));
        };
        same('POOL_GENERAL_MAIN', 'POOL_GENERAL_GEMS');
        same('POOL_HEROINE', 'POOL_HEROINE_TICKET');
    });

    suite.test('畫面池＋付款貨幣找對獎池；沒列的貨幣照舊對照', () => {
        const { port } = rig();
        assert.equals('POOL_GENERAL_MAIN', port.rewardPoolOf('GENERAL_STANDARD_01', 'bronze'));
        assert.equals('POOL_GENERAL_GEMS', port.rewardPoolOf('GENERAL_STANDARD_01', 'gems'));
        assert.equals('POOL_HEROINE_TICKET', port.rewardPoolOf('support-pool', 'tickets'));
        assert.equals('POOL_HEROINE', port.rewardPoolOf('support-pool', 'gems'));
        assert.equals('POOL_GENERAL_MAIN', port.rewardPoolOf('GENERAL_STANDARD_01'));
    });

    suite.test('用 gems 抽走 gems 池：扣 gems、銅錢池保底不動', async () => {
        const { port, wallet, reward } = rig();
        await port.pull({ poolId: 'GENERAL_STANDARD_01', count: 10, currency: 'gems', cost: 1500 });
        assert.equals(5000 - 1500, wallet.bag.gems);
        assert.equals(5000, wallet.bag.bronze);
        const pity = reward.rewardMeta.pity;
        assert.equals(undefined, pity['gacha.general.ssr'], '銅錢池保底不該前進');
        assert.isTrue((pity['gacha.general_gems.pulls'] ?? 0) === 10, 'gems 池累計計數前進 10');
    });

    suite.test('舊存檔保底留在本機池：紅顏池舊 id 對到抽卡券池', () => {
        const { raw } = config();
        assert.equals('POOL_HEROINE_TICKET', legacyPoolIdsOf(raw)['support-pool']);
        assert.equals('POOL_GENERAL_MAIN', legacyPoolIdsOf(raw)['GENERAL_STANDARD_01']);
    });

    suite.test('紅顏池券＋gems 混付：券池抽券的張數、gems 池抽其餘，券真的扣掉', async () => {
        const { port, wallet } = rig();
        wallet.bag.tickets = 3;
        const heroine = { key: 'heroine', poolId: 'support-pool', theme: 'sakura' as const, name: '紅顏', sub: '', badge: '', series: '', brief: '', currencies: ['tickets' as const, 'gems' as const], singleCost: 150, tenCost: 1350, pityLabel: 'SSR 保底進度' };
        const service = {
            getOpenLimitedWindow: () => null,
            ratesOf: () => ({ SSR: 0.025, SR: 0.125, R: 0.85 }),
            getPoolPityState: () => ({ pullCount: 0, lastSsrPull: 0 }),
            getWalletSnapshot: () => ({ ...wallet.bag, oracle: 0, mentorTickets: 0, scorePoints: 0, gold: 0 }),
        };
        const api = new LocalGachaApi({ system: { pool: () => null } as never, service: service as never, pools: () => [heroine], candidates: () => [], reward: () => port });
        const res = await api.pull({ poolId: 'support-pool', count: 10 });
        assert.isTrue(res.ok, JSON.stringify(res));
        if (res.ok) assert.equals(10, res.items.length);
        assert.equals(0, wallet.bag.tickets, '3 張券都要扣掉');
        assert.equals(5000 - 7 * 135, wallet.bag.gems, '其餘 7 抽用 gems（十連每抽 135）');
    });

    suite.test('只有 1 張券的十連：扣 1 張券＋1215 靈玉（少付一抽），共 10 個結果、序號不重複', async () => {
        const { port, wallet } = rig();
        wallet.bag.tickets = 1;
        const out = await pullByQuote(port, { poolId: 'support-pool', count: 10 }, { currency: 'gems', cost: 1215, tickets: 1 });
        assert.equals(0, wallet.bag.tickets);
        assert.equals(5000 - 1215, wallet.bag.gems);
        assert.equals('1,2,3,4,5,6,7,8,9,10', out.results.map((r) => r.drawIndex).join(','));
    });

    suite.test('混用時靈玉那份失敗（例如斷線）：券不扣', async () => {
        const calls: string[] = [];
        const port = { pull: async (a: { currency: string; tenPull?: boolean }) => { calls.push(`${a.currency}:${a.tenPull === true}`); throw new Error('要連線才能用 gems 抽'); } };
        let msg = '';
        try { await pullByQuote(port as never, { poolId: 'support-pool', count: 10 }, { currency: 'gems', cost: 945, tickets: 3 }); } catch (e) { msg = (e as Error).message; }
        assert.equals('要連線才能用 gems 抽', msg);
        assert.equals('gems:true', calls.join(','));
    });

    return suite;
}
