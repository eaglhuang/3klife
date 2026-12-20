import { TestSuite, assert } from './TestRunner';
import { CITY_ZONES, fitMap, spotsInZone } from '../assets/scripts/core/life/citymap/LifeCityZones';
import type { CityMapData } from '../assets/scripts/core/life/citymap/LifeCityMap';
import luoyang from '../assets/resources/data/life-city-map.luoyang.json';
import jianye from '../assets/resources/data/life-city-map.jianye.json';
import xuchang from '../assets/resources/data/life-city-map.xuchang.json';
import areas from '../assets/resources/data/life-city-map-areas.json';

export function createLifeCityZonesSuite(): TestSuite {
    const suite = new TestSuite('LifeCityZones');

    suite.test('三城的每個地點都歸到地圖上的某一區，沒有漏掉', () => {
        for (const json of [luoyang, jianye, xuchang]) {
            const city = json as unknown as CityMapData;
            const total = CITY_ZONES.reduce((n, z) => n + spotsInZone(city, z.id).length, 0);
            assert.equals(city.spots.length, total);
        }
    });

    suite.test('七區在橫直兩張地圖上都有點擊範圍', () => {
        const ids = CITY_ZONES.map((z) => z.id).sort().join();
        assert.equals(ids, areas.landscape.areas.map((a) => a.id).sort().join());
        assert.equals(ids, areas.portrait.areas.map((a) => a.id).sort().join());
    });

    suite.test('地圖等比塞進畫面、不裁切', () => {
        const s = fitMap(2400, 1200, 1280, 600);
        assert.equals(1200, s.w);
        assert.equals(600, s.h);
    });

    return suite;
}
