import {
    FAMED_TALENTS,
    FAMED_WEAK_EFFECT_MUL,
    FAMED_WEAK_PASS_RATE_DEFAULT,
    mergeSameKeyMax,
    resolveFamedTalent,
    rollFamedWeakTransmission,
    weakenFamedEffectValue,
} from '../assets/scripts/core/systems/FamedTalentModel';
import { TestSuite, assert } from './TestRunner';

const suite = new TestSuite('FamedTalentModel');

suite.test('名將本尊與再育體自帶完整天賦，不佔因子格且不遺傳', () => {
    const famed = resolveFamedTalent({ origin: 'famed_general', generalId: 'zhao_yun' });
    assert.isTrue(famed !== null);
    if (famed) {
        assert.equals(famed.talentId, 'talent_yi_shen_shi_dan');
        assert.equals(famed.ratio, 1.0);
        assert.equals(famed.occupiesFactorSlot, false);
        assert.equals(famed.source, 'innate');
    }

    const reborn = resolveFamedTalent({ origin: 'reborn', generalId: 'guan_yu' });
    assert.isTrue(reborn !== null);
    if (reborn) {
        assert.equals(reborn.ratio, 1.0);
        assert.equals(reborn.source, 'reborn');
    }

    assert.equals(FAMED_TALENTS.talent_yi_shen_shi_dan.canInheritByBlood, false);
});

suite.test('親生子／孤兒不經血統遺傳，僅拜師儀式可獲弱化版', () => {
    const noRitual = resolveFamedTalent({ origin: 'biological', generalId: 'zhao_yun' });
    assert.equals(noRitual, null);

    const granted = resolveFamedTalent({
        origin: 'orphan',
        ritualGrantedTalentId: 'talent_wan_ren_di',
    });
    assert.isTrue(granted !== null);
    if (granted) {
        assert.equals(granted.ratio, 0.5);
        assert.equals(granted.occupiesFactorSlot, false);
        assert.equals(granted.source, 'ritual_mentorship');
    }
});

suite.test('弱化傳承機率預設 0.10，rng 小於機率才傳承（邊界不含等於）', () => {
    assert.equals(FAMED_WEAK_PASS_RATE_DEFAULT, 0.10);
    assert.isTrue(rollFamedWeakTransmission(() => 0.0));
    assert.isTrue(rollFamedWeakTransmission(() => 0.0999));
    assert.isFalse(rollFamedWeakTransmission(() => 0.10));
    assert.isFalse(rollFamedWeakTransmission(() => 0.5));
});

suite.test('弱化傳承機率可由參數覆寫，亂數全由呼叫端注入', () => {
    assert.isTrue(rollFamedWeakTransmission(() => 0.49, 0.5));
    assert.isFalse(rollFamedWeakTransmission(() => 0.5, 0.5));
    assert.isFalse(rollFamedWeakTransmission(() => 0.9, 0));
});

suite.test('弱化版效果乘以 0.4', () => {
    assert.equals(FAMED_WEAK_EFFECT_MUL, 0.4);
    assert.isTrue(Math.abs(weakenFamedEffectValue(10) - 4) < 1e-9);
    assert.isTrue(Math.abs(weakenFamedEffectValue(5) - 2) < 1e-9);
    assert.equals(weakenFamedEffectValue(0), 0);
});

suite.test('同 key 多來源取高者，不重複計算', () => {
    const merged = mergeSameKeyMax([
        { key: 'str', value: 6 },
        { key: 'str', value: 4 },
        { key: 'int', value: 3 },
    ]);
    assert.equals(merged.size, 2);
    assert.equals(merged.get('str'), 6);
    assert.equals(merged.get('int'), 3);

    const reordered = mergeSameKeyMax([
        { key: 'str', value: 4 },
        { key: 'str', value: 6 },
    ]);
    assert.equals(reordered.get('str'), 6);
    assert.equals(reordered.size, 1);
});

suite.test('同 key 取高對空輸入回傳空表', () => {
    assert.equals(mergeSameKeyMax([]).size, 0);
});

export function createFamedTalentModelSuite(): TestSuite {
    return suite;
}
