import {
    claimWanderingMaster,
    createRebornBody,
    evaluateLineageRating,
} from '../assets/scripts/core/systems/LineageRatingAndRebornModel';
import { TestSuite, assert } from './TestRunner';

export function createLineageRatingAndRebornModelSuite(): TestSuite {
    const suite = new TestSuite('LineageRatingAndRebornModel');

    suite.test('傳承評級 S/A/B/C 門檻正確', () => {
        assert.equals(evaluateLineageRating({ factorStarSum: 22, hasFamedTalent: true, hasFamilyArt: true }).tier, 'S');
        assert.equals(evaluateLineageRating({ factorStarSum: 15, hasFamedTalent: true, hasFamilyArt: false }).tier, 'A');
        assert.equals(evaluateLineageRating({ factorStarSum: 10, hasFamedTalent: false, hasFamilyArt: false }).tier, 'B');
        assert.equals(evaluateLineageRating({ factorStarSum: 6, hasFamedTalent: false, hasFamilyArt: false }).tier, 'C');
    });

    suite.test('再育體 14 歲起、0.70 基礎資質、自帶名將天賦、無家學奧義', () => {
        const reborn = createRebornBody({
            generalId: 'guan_yu',
            surname: '關',
            famedTalentId: 'talent_wu_sheng',
        });
        assert.equals(reborn.age, 14);
        assert.equals(reborn.basePotentialRatio, 0.7);
        assert.equals(reborn.famedTalentId, 'talent_wu_sheng');
        assert.equals(reborn.hasFamilyArt, false);
        assert.isTrue(reborn.isRebornBody);
    });

    suite.test('雲遊名師免費且全帳號限一次', () => {
        const first = claimWanderingMaster(false);
        assert.isTrue(first.ok);
        if (first.ok) {
            assert.equals(first.feeSilver, 0);
            assert.equals(first.minStars, 3);
        }
        const second = claimWanderingMaster(true);
        assert.isFalse(second.ok);
        if (!second.ok) assert.equals(second.reason, 'ALREADY_CLAIMED');
    });

    suite.run();
    return suite;
}
