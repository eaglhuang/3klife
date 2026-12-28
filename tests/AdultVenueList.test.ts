// @spec-source → PROG-2-12786 第 4 項：成人場所清單統一含客棧，市井閒逛與打工表引用同一份（life-general-work.json）
import { TestSuite, assert } from './TestRunner';
import { ADULT_ONLY_VENUES } from '../assets/scripts/ui/life/LifeGrabDrop';
import { GENERAL_WORK } from '../assets/scripts/core/life/work/GeneralShift';

export function createAdultVenueListSuite(): TestSuite {
    const suite = new TestSuite('AdultVenueList');
    suite.test('成人場所清單含客棧，且與打工表同一份', () => {
        assert.isTrue(ADULT_ONLY_VENUES.includes('mkt_inn'));
        assert.isTrue(ADULT_ONLY_VENUES.includes('mkt_tavern'));
        assert.isTrue(ADULT_ONLY_VENUES.includes('mkt_gamble'));
        assert.equals(GENERAL_WORK.adultOnlyScenes.join('|'), ADULT_ONLY_VENUES.join('|'));
    });
    return suite;
}
