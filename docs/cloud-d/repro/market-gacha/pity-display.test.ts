import * as fs from 'fs';
import { assert, TestSuite } from '../../../../tests/TestRunner';
import { createLocalApi } from '../../../../assets/scripts/core/api/localserver/createLocalApi';
import { LocalGachaApi } from '../../../../assets/scripts/core/gacha/LocalGachaApi';
import { parseGachaMainPools } from '../../../../assets/scripts/core/gacha/GachaApi';
import { buildPoolDetailRows } from '../../../../assets/scripts/core/gacha/GachaButtonRules';
import { createGeneralGrantHandler, pullByQuote, RewardGachaPort } from '../../../../assets/scripts/core/gacha/RewardGachaPull';
import { PlayerSaveService } from '../../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../../assets/scripts/core/storage/MemoryStorageAdapter';
import { normalizeRewardConfig } from '../../../../assets/scripts/shared/reward/RewardConfig';
import { buildRewardPools, currencyPoolIdsOf, legacyPoolIdsOf } from '../../../../assets/scripts/shared/reward/RewardRoster';
import { emptyRewardMeta } from '../../../../assets/scripts/shared/reward/RewardRules';
import { pickPullCurrency } from '../../../../assets/scripts/core/gacha/GachaApi';

const read = (n: string): any => JSON.parse(fs.readFileSync(process.cwd() + '/assets/resources/data/' + n, 'utf8'));

function rig(bag: Record<string, number>) {
    const generals = read('generals.json') as any[];
    const raw = read('gacha-reward-pools.json');
    const base = normalizeRewardConfig(read('reward-config.json'));
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
    let meta = emptyRewardMeta();
    bundle.setWallet({ balance: (c) => bag[c] ?? 0, spend: (c, a) => { if ((bag[c] ?? 0) < a) return false; bag[c] -= a; return true; }, snapshot: () => ({ ...bag }), credit: (c, a) => { bag[c] = (bag[c] ?? 0) + a; } });
    bundle.setRewardAuthority({ meta: () => meta, setMeta: (m) => { meta = m; } });
    bundle.setRewardConfig({ ...base, pools: [...base.pools, ...buildRewardPools(raw, generals)] });
    bundle.setRewardHooks({ entropy: () => 'pity-display' });
    const byId = new Map(generals.map((g) => [g.id, g]));
    bundle.registerRewardEffect('general', createGeneralGrantHandler({ resolve: (id) => byId.get(id) ?? null, enroll: () => ({ duplicate: false }) }));
    const port = new RewardGachaPort(bundle.api, legacyPoolIdsOf(raw), { resolveGeneral: (id) => byId.get(id) ?? null }, Date.now, true).withCurrencyPools(currencyPoolIdsOf(raw));
    const pools = parseGachaMainPools(read('gacha-main-pools.json'));
    // 新路徑抽卡不寫舊保底表（LobbyScene afterPull 只呼叫 recordExternalPull 記歷史），所以舊服務恆為 0
    const service = { getOpenLimitedWindow: () => null, ratesOf: () => ({ SSR: 0.03, SR: 0.1, R: 0.87 }), getPoolPityState: () => ({ pullCount: 0 }), getWalletSnapshot: () => ({ ...bag }) };
    const api = new LocalGachaApi({ system: { pool: (id: string) => ({ poolType: id === 'limited-pool' ? 'limited' : 'hero' }) } as never, service: service as never, pools: () => pools, candidates: () => [], reward: () => port });
    /** 與 LobbyScene._quoteGachaReward → pullByQuote 相同的抽法 */
    const pull = async (poolId: string, count: number) => {
        const pick: any = pickPullCurrency(pools.find((p) => p.poolId === poolId)!, count, bag as never);
        if (!pick.ok) throw new Error('錢不夠');
        await pullByQuote(port, { poolId, count }, pick);
        return pick.currency as string;
    };
    return { api, port, pull, pools, meta: () => meta, bag };
}

export function createPityDisplaySuite(): TestSuite {
    const suite = new TestSuite('保底進度顯示');
    for (const [poolId, key] of [['GENERAL_STANDARD_01', 'gacha.general_gems.ssr'], ['support-pool', 'gacha.heroine.ssr']]) {
        suite.test(poolId + '：只有靈玉的玩家抽完，畫面 SSR 保底進度要跟真正的計數一致', async () => {
            const r = rig({ gems: 100000, bronze: 0, tickets: 0, mentorTickets: 0, gold: 0, oracle: 0, scorePoints: 0 });
            let n = 0;
            do { await r.pull(poolId, 1); n++; } while ((r.meta().pity[key] ?? 0) < 8 && n < 200);
            const dto = (await r.api.listPools()).find((p) => p.poolId === poolId)!;
            console.log(poolId, '共抽', n, '實際計數', r.meta().pity[key], '畫面', dto.pity.current + '/' + dto.pity.max);
            assert.equals(r.meta().pity[key], dto.pity.current);
        });
    }
    suite.test('名將池「詳情」的天命值要跟天命商店進度一致', async () => {
        const r = rig({ gems: 0, bronze: 100000, tickets: 0, mentorTickets: 0, gold: 0, oracle: 0, scorePoints: 0 });
        for (let i = 0; i < 3; i++) await r.pull('GENERAL_STANDARD_01', 10);
        const dto = (await r.api.listPools()).find((p) => p.poolId === 'GENERAL_STANDARD_01')!;
        const tally = (await r.port.tally('GENERAL_STANDARD_01'))!;
        console.log('天命商店 toNext', tally.toNext, '詳情列', buildPoolDetailRows(dto, r.bag as never).find((x) => x.title === '保底進度')!.detail);
        assert.equals(200 - tally.toNext, dto.pity.destinyCurrent);
    });
    return suite;
}
