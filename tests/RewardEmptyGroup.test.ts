/**
 * RewardEmptyGroup.test.ts — 等階內群組沒有可抽項目時的抽樣防呆（PROG-2-11174 稽核 #2）
 *
 * 紅顏池 SSR 普通組排除貂蟬後是空的：空組的佔比要自動移除、按比例分回其他組，
 * 任何情況下都不能抽到空（null／undefined）項目，機率分布加總也要仍是該階的機率。
 */
import { TestSuite, assert } from './TestRunner';
import { DeterministicRngSession } from '../assets/scripts/shared/foundation/DeterministicRng';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { poolDistribution, rollPool } from '../assets/scripts/shared/reward/RewardRules';

const FX = { kind: 'item', itemId: 'ITEM_X', qty: 1 };

/** SSR 只有 UP 組一位（模擬貂蟬），普通組整組沒有項目 */
function emptyNormalGroupPool() {
    const entries = [
        { id: 'ssr_up', weight: 1, tier: 'SSR', group: 'up', effect: FX },
        { id: 'sr_a', weight: 1, tier: 'SR', effect: FX },
        { id: 'r_a', weight: 1, tier: 'R', effect: FX },
    ];
    return normalizeRewardConfig({ pools: [{
        id: 'EMPTY_NORMAL', tiers: ['R', 'SR', 'SSR'], maxCount: 10, entries,
        tierRates: { R: 0.85, SR: 0.125, SSR: 0.025 },
        tierGroups: { SSR: [{ group: 'up', share: 0.7 }, { group: 'normal', share: 0.3 }] },
    }] }).pools[0];
}

export function createRewardEmptyGroupSuite(): TestSuite {
    const suite = new TestSuite('RewardEmptyGroup（空組抽樣防呆 PROG-2-11174）');

    suite.test('SSR 普通組為空時，機率分布仍加總為 1 且 SSR 全部分給 UP 組', () => {
        const pool = emptyNormalGroupPool();
        const dist = poolDistribution(pool, {}, { applyLadders: false });
        const total = dist.entries.reduce((t, x) => t + x.probability, 0);
        assert.isTrue(Math.abs(total - 1) < 1e-9, `機率加總應為 1，實際 ${total}`);
        const up = dist.entries.find((x) => x.entry.id === 'ssr_up');
        assert.isTrue(Math.abs((up?.probability ?? 0) - 0.025) < 1e-9, 'SSR 機率整段分給 UP 組');
    });

    suite.test('任何組為空都不會抽到 null／undefined（大量抽樣）', () => {
        const pool = emptyNormalGroupPool();
        const known = new Set(pool.entries.map((e) => e.id));
        for (let i = 0; i < 300; i += 1) {
            const seed = i.toString(16).padStart(64, '0');
            const out = rollPool(pool, 10, new DeterministicRngSession(seed), {});
            for (const item of out.items) {
                assert.isTrue(typeof item.entryId === 'string' && known.has(item.entryId), `第 ${i} 次抽到非法項目 ${String(item.entryId)}`);
            }
        }
    });

    return suite;
}
