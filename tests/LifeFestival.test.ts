/**
 * LifeFestival — 春季節慶：依遊戲年份輪流、現實節日優先、節慶天氣與還原
 */
import { TestSuite, assert } from './TestRunner';
import { FESTIVAL_ACTS, FESTIVAL_WEATHER, festivalDecor, lifeFestivalOf } from '../assets/scripts/ui/life/LifeFestival';

type State = { seasonIndex: number; seatId: string | null; gameYear?: number };
// 畫面檔用 require 載入，免得把 cc 替身拉進型別檢查
const { mapWeatherEffects, mapWeatherRains } = require('../assets/scripts/ui/life/cocos/LifeMapWeather') as {
    mapWeatherEffects(state: State, now: Date, search: string | null): readonly string[];
    mapWeatherRains(state: State, now: Date, search: string | null): boolean;
};

export function createLifeFestivalSuite(): TestSuite {
    const suite = new TestSuite('LifeFestival（春季節慶）');
    const plain = new Date(2026, 11, 24);

    suite.test('春季依遊戲年份輪流，一次一個；其他季節不辦', () => {
        assert.equals('fest_sp_1,fest_sp_2,fest_sp_3,fest_sp_1', [1, 2, 3, 4].map((y) => lifeFestivalOf(y, 1, plain)).join(','));
        for (const season of [2, 3, 4]) assert.equals(null, lifeFestivalOf(1, season, plain));
    });

    suite.test('撞到現實節慶或換季日，以現實日期為準', () => {
        assert.equals(null, lifeFestivalOf(1, 1, new Date(2027, 1, 20)), '元宵');
        assert.equals(null, lifeFestivalOf(1, 1, new Date(2027, 1, 4)), '立春');
        assert.equals('fest_sp_1', lifeFestivalOf(1, 1, new Date(2027, 1, 21)));
    });

    suite.test('節慶天氣蓋過原本天氣，節慶結束還原', () => {
        const base = { seasonIndex: 1, seatId: null };
        const normal = mapWeatherEffects(base, plain, null).join(',');
        for (const year of [1, 2, 3]) {
            const id = lifeFestivalOf(year, 1, plain)!;
            assert.equals(FESTIVAL_WEATHER[id].join(','), mapWeatherEffects({ ...base, gameYear: year }, plain, null).join(','));
            assert.equals(false, mapWeatherRains({ ...base, gameYear: year }, plain, null));
        }
        const summer = { seasonIndex: 2, seatId: null };
        assert.equals(mapWeatherEffects(summer, plain, null).join(','), mapWeatherEffects({ ...summer, gameYear: 2 }, plain, null).join(','));
        const spring = new Date(2027, 1, 4);
        assert.equals(mapWeatherEffects(base, spring, null).join(','), mapWeatherEffects({ ...base, gameYear: 2 }, spring, null).join(','), '撞期不蓋');
        assert.equals(normal, mapWeatherEffects(base, plain, null).join(','));
        assert.equals('rain', mapWeatherEffects({ ...base, gameYear: 2 }, plain, '?weather=rain').join(','));
    });

    suite.test('每個節慶有動作與布置，布置落在街寬內', () => {
        const ground = { x: -900, y: -300, w: 1800, h: 200 };
        for (const year of [1, 2, 3]) {
            const id = lifeFestivalOf(year, 1, plain)!;
            assert.equals(3, FESTIVAL_ACTS[id].length);
            const items = festivalDecor(id, ground, 720);
            assert.equals(true, items.length > 0 && items.every((i) => i.x > ground.x && i.x < ground.x + ground.w));
        }
    });

    return suite;
}
