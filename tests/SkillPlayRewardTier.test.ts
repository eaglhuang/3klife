/**
 * SkillPlayRewardTier.test.ts — 專屬玩法結算領獎分流（派工 skillplay-mobile-1224）
 * 純邏輯：none／light／full 的分流與跳字數字；不驗證發放（發放在 GameSession，不在這裡改）。
 */
import { TestSuite, assert } from './TestRunner';
import { LIGHT_REWARD_SEC, lightCountUp, practiceRewardTier } from '../assets/scripts/core/life/skillplay/SkillPlayRewardTier';

const base = { ok: true, casual: false, gained: 5, leveledUp: false, productGrant: null } as const;

export function createSkillPlayRewardTierSuite(): TestSuite {
    const suite = new TestSuite('SkillPlayRewardTier 結算領獎分流');

    suite.test('少量經驗的一般結算走輕量版', () => {
        assert.equals(practiceRewardTier(base), 'light');
    });

    suite.test('升級或拿到成品走完整版（沿用結算頁既有說明）', () => {
        assert.equals(practiceRewardTier({ ...base, leveledUp: true }), 'full');
        assert.equals(practiceRewardTier({ ...base, productGrant: { itemId: 'x', count: 1 } }), 'full');
    });

    suite.test('純玩玩、失敗的結算、沒有經驗都不另外演出', () => {
        assert.equals(practiceRewardTier({ ...base, casual: true }), 'none');
        assert.equals(practiceRewardTier({ ...base, ok: false }), 'none');
        assert.equals(practiceRewardTier({ ...base, gained: 0 }), 'none');
    });

    suite.test('跳字數字單調不減、首尾精確', () => {
        assert.equals(lightCountUp(20, 0), 0);
        assert.equals(lightCountUp(20, 1), 20);
        assert.equals(lightCountUp(20, 2), 20);
        let prev = -1;
        for (let k = 0; k <= 10; k++) {
            const v = lightCountUp(37, k / 10);
            assert.isTrue(v >= prev, '單調');
            prev = v;
        }
        assert.isTrue(LIGHT_REWARD_SEC > 0 && LIGHT_REWARD_SEC <= 1.5, '約 1 秒');
    });

    return suite;
}
