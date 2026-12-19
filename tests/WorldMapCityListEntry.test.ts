import { assert, TestSuite } from './TestRunner';
import { cityListEntryOn, WORLD_MAP_CITY_LIST_DEFAULT } from '../assets/scripts/ui/world/WorldMapCityListEntry';

export function createWorldMapCityListEntrySuite(): TestSuite {
    const suite = new TestSuite('WorldMapCityListEntry（州→城池名單開關）');

    suite.test('開關預設開，不給參數時回 true', () => {
        assert.equals(true, WORLD_MAP_CITY_LIST_DEFAULT);
        assert.equals(true, cityListEntryOn());
    });

    suite.test('開關可明確開或關，明確值優先於預設', () => {
        assert.equals(true, cityListEntryOn(true));
        assert.equals(false, cityListEntryOn(false));
    });

    return suite;
}
