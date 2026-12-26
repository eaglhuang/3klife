/**
 * WorldWeather.test.ts — 全遊戲同一份天氣：同輸入同結果、州都有氣候區、史地常識、壞資料拋錯
 */
import { assert, TestSuite } from './TestRunner';
import table from '../assets/resources/data/world-weather.v1.json';
import geo from '../assets/resources/data/world-geo.v1.json';
import { Weather } from '../assets/scripts/shared/CommonEnums';
import { currentWorldWeather, isRainyWeather, validateWorldWeatherTable, weatherRegionOfCity, weatherZoneOf, worldWeather, worldWeatherDay, type WorldWeatherTable } from '../assets/scripts/core/systems/WorldWeather';

const T = table as unknown as WorldWeatherTable;

/** 某州某季 200 年 × 30 天裡各天氣的比例 */
function share(regionId: string, season: number): Record<string, number> {
    const n: Record<string, number> = {};
    for (let year = 1; year <= 200; year++) {
        for (let day = 1; day <= 30; day++) {
            const w = worldWeather(T, { regionId, year, season, day }).weather;
            n[w] = (n[w] ?? 0) + 1 / 6000;
        }
    }
    return n;
}

export function createWorldWeatherSuite(): TestSuite {
    const suite = new TestSuite('WorldWeather（全遊戲同一份天氣）');

    suite.test('資料表合法；地圖上每個州都有氣候區，不認得的歸中原', () => {
        validateWorldWeatherTable(T);
        const listed = Object.values(T.zones).reduce<string[]>((all, z) => all.concat(z.provinces), []);
        for (const p of geo.provinces) assert.isTrue(listed.indexOf(p.id) >= 0, p.id);
        assert.equals(geo.provinces.length, listed.length);
        assert.equals('central', weatherZoneOf(T, 'nowhere'));
    });

    suite.test('固定樣本：改雜湊、種子字串或權重都會在這裡看到', () => {
        const at = (regionId: string, year: number, season: number, day: number): string => {
            const r = worldWeather(T, { regionId, year, season, day });
            return `${r.weather}:${r.intensity}`;
        };
        assert.equals('WINDY:3', at('yang', 1, 1, 1));
        assert.equals('SUNNY:0', at('you', 2, 4, 10));
        assert.equals('SANDSTORM:2', at('liang', 3, 1, 4));
        assert.equals('THUNDER:1', at('jiao', 5, 2, 30));
    });

    suite.test('同輸入同結果、先後順序無關', () => {
        const q = { regionId: 'yang', year: 3, season: 2, day: 7 };
        const first = JSON.stringify(worldWeather(T, q));
        worldWeather(T, { ...q, regionId: 'you', day: 1 });
        assert.equals(first, JSON.stringify(worldWeather(T, q)));
        assert.equals(first, JSON.stringify(worldWeather(T, { ...q, regionId: 'jing' })), '同氣候區同天氣');
    });

    suite.test('同一段天氣持續三天；晴天強度 0、其他 1～3', () => {
        for (let day = 1; day <= 60; day += 3) {
            const [a, b, c] = [0, 1, 2].map((i) => worldWeather(T, { regionId: 'yi', year: 1, season: 1, day: day + i }));
            assert.isTrue(a.weather === b.weather && b.weather === c.weather, `day ${day}`);
            for (const r of [a, b, c]) assert.isTrue(r.weather === Weather.Clear ? r.intensity === 0 : r.intensity >= 1 && r.intensity <= 3);
        }
    });

    suite.test('史地常識：北方冬雪、江南夏多雨、涼州春風沙，南方不下雪、雪只在冬天', () => {
        assert.isTrue((share('you', 4)[Weather.Snow] ?? 0) > 0.2);
        assert.isTrue((share('yang', 2)[Weather.Rain] ?? 0) > (share('you', 2)[Weather.Rain] ?? 0) + 0.15);
        assert.isTrue((share('liang', 1)[Weather.Sandstorm] ?? 0) > 0.2);
        assert.isTrue(share('jiao', 4)[Weather.Snow] === undefined);
        for (const p of geo.provinces) for (const season of [1, 2, 3]) assert.isTrue(!(T.zones[weatherZoneOf(T, p.id)].seasons[String(season)] as Record<string, number>).SNOW, p.id);
    });

    suite.test('共用的日：台灣時間換日；現在的天氣等於用這個日去查；城查得到州', () => {
        const midnight = Date.UTC(2026, 11, 26, 16, 0, 0); // UTC+8 的 12/27 00:00
        assert.equals(worldWeatherDay(midnight - 1) + 1, worldWeatherDay(midnight));
        assert.equals(worldWeatherDay(midnight), worldWeatherDay(midnight + 86400000 - 1));
        assert.equals(1, worldWeatherDay(0));
        const at = { regionId: weatherRegionOfCity(geo.cities, 'jianye'), year: 2, season: 2 };
        assert.equals('yang', at.regionId);
        assert.equals('', weatherRegionOfCity(geo.cities, 'nowhere'));
        assert.equals(JSON.stringify(worldWeather(T, { ...at, day: worldWeatherDay(midnight) })), JSON.stringify(currentWorldWeather(T, at, midnight)));
        assert.isTrue(isRainyWeather(Weather.Thunder) && isRainyWeather(Weather.Rain) && !isRainyWeather(Weather.Fog));
    });

    suite.test('壞資料與壞日期拋錯', () => {
        const throws = (run: () => unknown): void => {
            let threw = false;
            try { run(); } catch { threw = true; }
            assert.isTrue(threw);
        };
        throws(() => validateWorldWeatherTable({ ...T, spellDays: 0 }));
        throws(() => validateWorldWeatherTable({ ...T, defaultZone: 'x' }));
        throws(() => validateWorldWeatherTable({ ...T, zones: { ...T.zones, central: { provinces: ['yi'], seasons: T.zones.central.seasons } } }));
        throws(() => validateWorldWeatherTable({ ...T, zones: { ...T.zones, central: { provinces: [], seasons: { '1': { NIGHT: 1 } } } } }));
        throws(() => worldWeather(T, { regionId: 'sili', year: 1, season: 5, day: 1 }));
        throws(() => worldWeather(T, { regionId: 'sili', year: 1, season: 1, day: 0 }));
    });

    return suite;
}
