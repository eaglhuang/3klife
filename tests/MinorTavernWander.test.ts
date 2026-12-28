// @spec-source → PROG-2-12786 第 2 項：市井閒逛改道時，未成年與年齡不明一律擋酒館 mkt_tavern
import { TestSuite, assert } from './TestRunner';
import { scheduledSceneFor } from '../assets/scripts/ui/life/LifeGrabDrop';

export function createMinorTavernWanderSuite(): TestSuite {
    const suite = new TestSuite('MinorTavernWander');
    suite.test('市井閒逛擋酒館：未成年、年齡不明改道，成人照常', () => {
        assert.equals('street', scheduledSceneFor('mkt_tavern', true, 'street'));
        assert.equals('mkt_tavern', scheduledSceneFor('mkt_tavern', false, 'street'));
        assert.equals('mkt_gamble', scheduledSceneFor('mkt_gamble', false, 'street'));
    });
    return suite;
}
