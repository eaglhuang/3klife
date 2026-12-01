import { FAMED_TALENTS, resolveFamedTalent } from '../assets/scripts/core/systems/FamedTalentModel';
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

suite.run();
