// @spec-source → Q版武將作息表與喜好查看規格書 §13 男武將收禮好感的用途（PROG-2-11453／PROG-2-11543）
/**
 * AffinityEffects — 男武將收禮好感四種用途 headless 測試
 */
import { assert, TestSuite } from './TestRunner';
import {
    affinityEligibility,
    affinityLoyaltyGain,
    affinityMoraleBonus,
    affinityNewUnlocks,
    isAffinityScope,
} from '../assets/scripts/core/systems/relationship/AffinityEffects';
import type { GeneralLoyalty } from '../assets/scripts/core/models/GeneralUnit';

const normal = (value: number): GeneralLoyalty => ({ value, isLocked: false, sourceType: 'Captured' } as unknown as GeneralLoyalty);
const locked = (value: number): GeneralLoyalty => ({ value, isLocked: true, sourceType: 'Gacha' } as unknown as GeneralLoyalty);

export function createAffinityEffectsSuite(): TestSuite {
    const suite = new TestSuite('AffinityEffects (男武將收禮好感四用途)');

    suite.test('範圍只限男武將：女武將與未知性別四項皆無效果', () => {
        assert.isTrue(isAffinityScope('男'));
        assert.isFalse(isAffinityScope('女'));
        assert.isFalse(isAffinityScope(undefined));
        assert.equals(0, affinityLoyaltyGain({ gender: '女', friendship: 100, loyalty: normal(50), gainedThisSeason: 0 }).gain);
        assert.equals(0, affinityMoraleBonus({ gender: '女', friendship: 100 }));
        assert.equals(0, affinityNewUnlocks({ gender: '女', generalId: 'g1', friendship: 100, alreadyUnlocked: [] }).length);
        const elig = affinityEligibility({ gender: undefined, friendship: 100 });
        assert.isFalse(elig.privateSchool);
        assert.isFalse(elig.swornBrother);
    });

    suite.test('用途一：好感達門檻加忠誠，未達門檻不加', () => {
        assert.equals(0, affinityLoyaltyGain({ gender: '男', friendship: 19, loyalty: normal(50), gainedThisSeason: 0 }).gain);
        const low = affinityLoyaltyGain({ gender: '男', friendship: 20, loyalty: normal(50), gainedThisSeason: 0 });
        assert.equals(1, low.gain);
        assert.equals(51, low.newValue);
        const high = affinityLoyaltyGain({ gender: '男', friendship: 90, loyalty: normal(50), gainedThisSeason: 0 });
        assert.equals(4, high.gain);
        assert.equals(54, high.newValue);
    });

    suite.test('用途一：每季上限封頂，已加滿後本季不再加', () => {
        const capped = affinityLoyaltyGain({ gender: '男', friendship: 90, loyalty: normal(50), gainedThisSeason: 4 });
        assert.equals(2, capped.gain);
        assert.equals(52, capped.newValue);
        assert.equals(0, affinityLoyaltyGain({ gender: '男', friendship: 90, loyalty: normal(50), gainedThisSeason: 6 }).gain);
    });

    suite.test('用途一：忠誠封頂 100，鎖定忠誠（轉蛋）不加', () => {
        const near = affinityLoyaltyGain({ gender: '男', friendship: 90, loyalty: normal(99), gainedThisSeason: 0 });
        assert.equals(1, near.gain);
        assert.equals(100, near.newValue);
        assert.equals(0, affinityLoyaltyGain({ gender: '男', friendship: 100, loyalty: locked(100), gainedThisSeason: 0 }).gain);
    });

    suite.test('用途二：依好感段輸出新解鎖清單，已解鎖者不重複', () => {
        const first = affinityNewUnlocks({ gender: '男', generalId: 'g1', friendship: 60, alreadyUnlocked: [] });
        const keys = first.map(u => u.key);
        assert.equals(3, first.length);
        assert.isTrue(keys.includes('g1:talk-acquaint'));
        assert.isTrue(keys.includes('g1:talk-friend'));
        assert.isTrue(keys.includes('g1:event-friend'));
        assert.isFalse(keys.includes('g1:talk-close'));
        const again = affinityNewUnlocks({ gender: '男', generalId: 'g1', friendship: 60, alreadyUnlocked: keys });
        assert.equals(0, again.length);
        const later = affinityNewUnlocks({ gender: '男', generalId: 'g1', friendship: 85, alreadyUnlocked: keys });
        assert.equals(2, later.length);
        assert.equals('AFFINITY.unlock.dialogue.close', later[0].i18nKey);
    });

    suite.test('用途三：士氣加成分段且封頂，只給數值', () => {
        assert.equals(0, affinityMoraleBonus({ gender: '男', friendship: 39 }));
        assert.equals(1, affinityMoraleBonus({ gender: '男', friendship: 40 }));
        assert.equals(2, affinityMoraleBonus({ gender: '男', friendship: 60 }));
        assert.equals(3, affinityMoraleBonus({ gender: '男', friendship: 100 }));
    });

    suite.test('用途四：私塾 40、結拜 80 門檻，非有限好感視為 0', () => {
        const low = affinityEligibility({ gender: '男', friendship: 39 });
        assert.isFalse(low.privateSchool);
        assert.isFalse(low.swornBrother);
        const mid = affinityEligibility({ gender: '男', friendship: 40 });
        assert.isTrue(mid.privateSchool);
        assert.isFalse(mid.swornBrother);
        const top = affinityEligibility({ gender: '男', friendship: 80 });
        assert.isTrue(top.privateSchool);
        assert.isTrue(top.swornBrother);
        assert.isFalse(affinityEligibility({ gender: '男', friendship: Number.NaN }).privateSchool);
    });

    return suite;
}
