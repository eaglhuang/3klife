import * as fs from 'fs';
import * as path from 'path';
import { parseCityProfileFile } from '../assets/scripts/core/city/CityProfile';
import { createWorldGeo } from '../assets/scripts/core/world/WorldGeo';
import { TestSuite, assert } from './TestRunner';

const read = (name: string): any => JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data', name), 'utf8'));
const key = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function createCityRoadsSingleSourceSuite(): TestSuite {
    const suite = new TestSuite('CityRoadsSingleSource');
    const geo = createWorldGeo(read('world-geo.v1.json'));
    const parsed = parseCityProfileFile(read('city-profiles.provisional.json'));

    suite.test('99 條、不重複、城市檔沒有第二份', () => {
        assert.equals(99, geo.roads.length);
        assert.equals(99, new Set(geo.roads.map((r) => key(r.from, r.to))).size);
        assert.isFalse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/city-profiles.provisional.json'), 'utf8').includes('"adjacency"'));
    });

    suite.test('相鄰雙向對稱，且和地圖畫路是同一份', () => {
        assert.isTrue(parsed.ok);
        if (!parsed.ok) return;
        const byId = new Map(parsed.cities.map((c) => [c.cityId, c.adjacency]));
        const pairs = new Set<string>();
        for (const c of parsed.cities) {
            for (const n of c.adjacency) {
                assert.isTrue((byId.get(n) ?? []).includes(c.cityId), `${c.cityId}-${n}`);
                pairs.add(key(c.cityId, n));
            }
        }
        assert.equals(99, pairs.size);
        for (const r of geo.roads) assert.isTrue(pairs.has(key(r.from, r.to)), r.id);
    });

    suite.test('61 城全部連通', () => {
        assert.equals(61, geo.cities.length);
        for (const c of geo.cities) assert.isTrue(geo.findPath('luoyang', c.id) !== null, c.id);
    });

    suite.test('裁決指定的關隘與渡口有路型', () => {
        const kind = new Map(geo.roads.map((r) => [key(r.from, r.to), r.kind]));
        for (const [a, b] of [['jinyang', 'zhongshan'], ['changzi', 'ye']]) assert.equals('pass', kind.get(key(a, b)), `${a}-${b}`);
        for (const [a, b] of [['guangling', 'xiapi'], ['jianye', 'shouchun'], ['henei', 'hulao'], ['hongnong', 'pingyang'], ['linzi', 'nanpi'], ['dongping', 'julu']]) {
            assert.equals('ferry', kind.get(key(a, b)), `${a}-${b}`);
        }
    });

    return suite;
}
