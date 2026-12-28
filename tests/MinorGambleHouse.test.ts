import { TestSuite, assert } from './TestRunner';
import { ADULT_ONLY_VENUES, gambleLineBarred, scheduledSceneFor } from '../assets/scripts/ui/life/LifeGrabDrop';

export function createMinorGambleHouseSuite(): TestSuite {
    const suite = new TestSuite('MinorGambleHouse');
    suite.test('賭坊擋未成年：拖入、排班、台詞', () => {
        assert.isTrue(ADULT_ONLY_VENUES.includes('mkt_gamble'));
        assert.equals('street', scheduledSceneFor('mkt_gamble', true, 'street'));
        assert.equals('mkt_gamble', scheduledSceneFor('mkt_gamble', false, 'street'));
        assert.isTrue(gambleLineBarred('mkt_gamble', true));
        assert.isFalse(gambleLineBarred('mkt_gamble', false));
        assert.isFalse(gambleLineBarred('mkt_tea', true));
    });
    return suite;
}
