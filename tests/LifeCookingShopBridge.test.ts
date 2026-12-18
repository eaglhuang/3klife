/**
 * LifeCookingShopBridge — 烹飪入口開關與成績換獎勵（純邏輯）
 */
import { TestSuite, assert } from './TestRunner';
import { cookingShopOf, cookingRewardOf, type CookingShopFile } from '../assets/scripts/core/life/cooking/CookingShopBridge';
import type { CookingShopResult } from '../assets/scripts/core/life/cooking/CookingShopGame';
import cookingJson from '../assets/resources/data/life-cooking-shop.json';

const file = cookingJson as unknown as CookingShopFile;

function res(rewardTier: CookingShopResult['rewardTier']): CookingShopResult {
    return { score: 0, served: 0, missed: 0, stars: 0, rewardTier, durationSec: 40 };
}

export function createLifeCookingShopBridgeSuite(): TestSuite {
    const suite = new TestSuite('LifeCookingShopBridge（烹飪入口與獎勵）');

    suite.test('預設開關關著：cookingShopOf 回 null', () => {
        assert.equals(file.enabled, false);
        assert.equals(cookingShopOf(file, 'mkt_grocery'), null);
    });

    suite.test('開關開著且有該店設定才回傳設定', () => {
        const on: CookingShopFile = { ...file, enabled: true };
        assert.isTrue(cookingShopOf(on, 'mkt_grocery') !== null);
        assert.equals(cookingShopOf(on, 'mkt_smithy'), null);
        assert.equals(cookingShopOf(null, 'mkt_grocery'), null);
    });

    suite.test('成績換獎勵：great/good/ok/bad 依序遞減', () => {
        const cfg = cookingShopOf({ ...file, enabled: true }, 'mkt_grocery')!;
        assert.equals(cookingRewardOf(res('great'), cfg).gold, 30);
        assert.equals(cookingRewardOf(res('good'), cfg).exp, 2);
        assert.equals(cookingRewardOf(res('ok'), cfg).mood, 0);
        assert.equals(cookingRewardOf(res('bad'), cfg).gold, 0);
    });

    return suite;
}
