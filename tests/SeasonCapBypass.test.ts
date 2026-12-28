import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { assert, TestSuite } from './TestRunner';
import { withFreshSingletons } from './CostCrashRig';

export function createSeasonCapBypassSuite(): TestSuite {
    const suite = new TestSuite('SeasonCapBypass 每季好感上限補漏');

    suite.test('夫妻好感加成吃每季 20，和送禮共用額度；回傳實際增量', () => withFreshSingletons(async () => {
        const session = new GameSession(1);
        session.giftFemale('g1', 15);
        assert.equals(5, session.grantSpouseBond('g1', 12));
        assert.equals(0, session.grantSpouseBond('g1', 12));
        assert.equals(-5, session.grantSpouseBond('g1', -5));
        assert.equals(5, session.grantSpouseBond('g1', 12));
    }));

    suite.test('學府外出相遇的好感寫入吃每季 20', () => withFreshSingletons(async () => {
        const session = new GameSession(1);
        const apply = (session as unknown as { _applyOutingBondWrites(r: unknown): unknown })._applyOutingBondWrites.bind(session);
        apply({ committed: { outingBondFavorWrites: [{ generalId: 'g2', giftValue: 18 }, { generalId: 'g2', giftValue: 6 }], outingBondWriteKeys: ['a', 'b'] } });
        assert.equals(20, session.femaleSystemState.giftAffection['g2']);
    }));

    return suite;
}
