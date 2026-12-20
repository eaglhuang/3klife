/**
 * RewardTierContext.test.ts — 依獎勵設定判斷抽獎級別（PROG-2-12525）
 *
 * 鎖住：免費獎池（不收 gems）的 reward.roll 是 B 級（本機抽、上傳給伺服器重演）；收 gems 的是 A 級（伺服器執行）；
 * 查不到獎池或還沒有設定時照命令表預設 A 級。遊戲與伺服器批次裁決共用同一個函式。
 */
import { assert, TestSuite } from './TestRunner';
import { tierOf } from '../assets/scripts/shared/api/CommandTier';
import { rewardTierContext } from '../assets/scripts/shared/api/ServerConfigBundle';
import { normalizeRewardConfig, type RewardConfigV1 } from '../assets/scripts/shared/reward/RewardConfig';

const entries = [{ id: 'c', weight: 1, effect: { kind: 'currency', id: 'bronze', amount: 1 } }];
const config: RewardConfigV1 = normalizeRewardConfig({
    pools: [
        { id: 'POOL_FREE', entries, sources: ['quest'] },
        { id: 'POOL_TICKET', currency: ['mentorTickets'], entries, sources: ['quest'] },
        { id: 'POOL_GEMS', currency: ['bronze', 'gems'], entries, sources: ['quest'] },
    ],
    bundles: [],
});

export function createRewardTierContextSuite(): TestSuite {
    const suite = new TestSuite('RewardTierContext (抽獎級別 PROG-2-12525)');

    suite.test('免費與票券池是 B 級；收 gems 的池是 A 級', () => {
        const ctx = rewardTierContext(() => config);
        assert.equals('B', tierOf('reward.roll', { poolId: 'POOL_FREE' }, ctx));
        assert.equals('B', tierOf('reward.roll', { poolId: 'POOL_TICKET' }, ctx));
        assert.equals('A', tierOf('reward.roll', { poolId: 'POOL_GEMS' }, ctx));
    });

    suite.test('查不到獎池、或還沒有設定：照預設 A 級', () => {
        assert.equals('A', tierOf('reward.roll', { poolId: 'POOL_NONE' }, rewardTierContext(() => config)));
        assert.equals('A', tierOf('reward.roll', { poolId: 'POOL_FREE' }, rewardTierContext(() => null)));
    });

    return suite;
}
