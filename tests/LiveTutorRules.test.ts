// @spec-source → 活教官：只能當文學掾、不出征不派遣；年齡不明或未成年不能轉
import { TestSuite, assert } from './TestRunner';
import { canBecomeLiveTutor, liveTutorCanDispatch, liveTutorCanHoldOffice, liveTutorCanSortie, LIVE_TUTOR_OFFICE_ID, type LiveTutorSubject } from '../assets/scripts/core/systems/LiveTutor';

export function createLiveTutorRulesSuite(): TestSuite {
    const suite = new TestSuite('LiveTutorRules (活教官規則)');
    const person = (extra: object): LiveTutorSubject => ({ id: 'x', name: '甲', vitality: 100, ...extra } as unknown as LiveTutorSubject);
    const tutor = person({ duty: 'tutor' }), fighter = person({});

    suite.test('只能當文學掾；不出征、不派遣；一般武將不受影響', () => {
        assert.isTrue(liveTutorCanHoldOffice(tutor, LIVE_TUTOR_OFFICE_ID));
        assert.isFalse(liveTutorCanHoldOffice(tutor, 'taishou'));
        assert.isFalse(liveTutorCanSortie(tutor));
        assert.isFalse(liveTutorCanDispatch(tutor));
        assert.isTrue(liveTutorCanSortie(fighter) && liveTutorCanDispatch(fighter) && liveTutorCanHoldOffice(fighter, 'taishou'));
    });

    suite.test('年齡不明、未成年、在牢裡都不能轉', () => {
        assert.isTrue(canBecomeLiveTutor(person({}), 30));
        assert.isFalse(canBecomeLiveTutor(person({}), 17));
        assert.isFalse(canBecomeLiveTutor(person({}), null));
        assert.isFalse(canBecomeLiveTutor(person({}), undefined));
        assert.isFalse(canBecomeLiveTutor(person({ captivity: { kind: 'imprisoned' } }), 30));
    });

    return suite;
}
