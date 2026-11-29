import {
    evaluateMentorPairBonus,
    resolveBirthFamilyArt,
} from '../assets/scripts/core/systems/LineageCompatAndArtModel';
import { TestSuite, assert } from './TestRunner';

const suite = new TestSuite('LineageCompatAndArtModel');

suite.test('夫妻名將傳承師（非生父母）享繼承率 +0.10、保底 3、稀有 +0.10 與家傳解鎖', () => {
    const nonParentSpouse = evaluateMentorPairBonus({
        compat: '◎',
        areMentorsMarried: true,
        eitherMentorIsBioParent: false,
    });
    assert.equals(nonParentSpouse.inheritRateBonus, 0.22);
    assert.equals(nonParentSpouse.pityMinCount, 3);
    assert.equals(nonParentSpouse.rareAwakenBonus, 0.1);
    assert.isTrue(nonParentSpouse.heirloomUnlocked);

    const bioParentSpouse = evaluateMentorPairBonus({
        compat: '◎',
        areMentorsMarried: true,
        eitherMentorIsBioParent: true,
    });
    assert.equals(bioParentSpouse.inheritRateBonus, 0.12);
    assert.equals(bioParentSpouse.pityMinCount, 2);
    assert.equals(bioParentSpouse.rareAwakenBonus, 0);
    assert.isFalse(bioParentSpouse.heirloomUnlocked);
});

suite.test('親生子出生習得 1 階低階家學奧義；孤兒與再育體無家學奧義', () => {
    const bioArt = resolveBirthFamilyArt({
        origin: 'biological',
        fatherId: 'zhao_yun',
        fatherArtId: 'art_dragon_spear',
        motherId: 'ma_yunlu',
        motherArtId: 'art_cavalry_charge',
        preferSide: 'father',
    });
    assert.isTrue(bioArt !== null);
    if (bioArt) {
        assert.equals(bioArt.artId, 'art_dragon_spear');
        assert.equals(bioArt.tier, 1);
        assert.equals(bioArt.fromParentId, 'zhao_yun');
    }

    assert.equals(
        resolveBirthFamilyArt({ origin: 'orphan', fatherId: 'zhao_yun', fatherArtId: 'art_dragon_spear' }),
        null,
    );
    assert.equals(
        resolveBirthFamilyArt({ origin: 'reborn', fatherId: 'zhao_yun', fatherArtId: 'art_dragon_spear' }),
        null,
    );
});

suite.run();
