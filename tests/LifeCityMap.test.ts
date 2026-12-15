/**
 * LifeCityMap.test.ts — 城市地圖資料與三層導航（PROG-2-12183）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    applyOverrides, enterDistrict, enterSpot, findSpot, isPreparing, jumpToSpot, navBack, navStart, resolveSpotAction,
    spotsInDistrict, spotsOfSkill, validateCityMap,
} from '../assets/scripts/core/life/citymap/LifeCityMap';
import type { CityMapData } from '../assets/scripts/core/life/citymap/LifeCityMap';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const read = (n: string) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, n), 'utf8'));

export function createLifeCityMapSuite(): TestSuite {
    const suite = new TestSuite('LifeCityMap (PROG-2-12183)');
    const city = read('life-city-map.luoyang.json') as CityMapData;
    const skillIds: string[] = read('life-skill-catalog.json').skills.map((s: { id: string }) => s.id);

    suite.test('範本城資料通過驗證，52 項技能全部歸位', () => {
        assert.lengthEquals(0, validateCityMap(city, skillIds));
        assert.equals(52, skillIds.length);
    });

    suite.test('驗證抓得到壞資料', () => {
        const bad = JSON.parse(JSON.stringify(city)) as CityMapData;
        bad.spots[0].district = 'nowhere';
        assert.isTrue(validateCityMap(bad).length > 0);
    });

    suite.test('導航：大地圖→分區→景點→返回', () => {
        let st = navStart();
        st = enterDistrict(city, st, 'market');
        assert.equals('district', st.level);
        st = enterSpot(city, st, 'mkt_street');
        assert.equals('spot', st.level);
        st = navBack(st);
        assert.equals('district', st.level);
        st = navBack(st);
        assert.equals('world', st.level);
    });

    suite.test('導航：景點不屬目前分區不能進；籌備中仍可進', () => {
        let st = enterDistrict(city, navStart(), 'gov');
        const same = enterSpot(city, st, 'mkt_street');
        assert.equals('district', same.level);
        st = enterDistrict(city, navStart(), 'market');
        const prep = spotsInDistrict(city, 'market').find(isPreparing);
        assert.isTrue(!!prep);
        assert.equals('spot', enterSpot(city, st, prep!.id).level);
    });

    suite.test('技能反查與 jumpToSpot；overrides 可覆寫', () => {
        assert.equals('out_river', spotsOfSkill(city, 'fishing')[0].id);
        assert.equals('wild_water', jumpToSpot(city, 'out_river').districtId);
        const o = applyOverrides({ ...city, overrides: { mkt_inn: { name: '改名客棧' } } });
        assert.equals('改名客棧', o.spots.find(s => s.id === 'mkt_inn')!.name);
    });

    suite.test('前往行為：籌備中或場景未實作只提示，不拋錯；缺圖不影響', () => {
        const prep = city.spots.find(isPreparing)!;
        assert.equals('preparing', resolveSpotAction(prep, true));
        assert.equals('preparing', resolveSpotAction(findSpot(city, 'not_exist'), true));
        const open = city.spots.find(s => !isPreparing(s) && s.skills.length > 0)!;
        assert.equals('practice', resolveSpotAction(open, true));
        assert.equals('preparing', resolveSpotAction(open, false));
        const noSkill = city.spots.find(s => !isPreparing(s) && s.skills.length === 0)!;
        assert.equals('enter', resolveSpotAction(noSkill, true));
    });

    suite.test('許昌、建業最小版：可載入、分區與洛陽一致、景點皆籌備中', () => {
        for (const [id, prov] of [['xuchang', 'yu'], ['jianye', 'yang']]) {
            const c = read(`life-city-map.${id}.json`) as CityMapData;
            assert.equals(id, c.cityId);
            assert.equals(prov, c.province);
            assert.lengthEquals(0, validateCityMap(c, skillIds));
            assert.lengthEquals(city.districts.length, c.districts);
            assert.isTrue(c.spots.every(isPreparing));
        }
    });

    return suite;
}
