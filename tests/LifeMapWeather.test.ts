/**
 * LifeMapWeather — 城市圖與市井街的天氣層：跟大廳同一套選用；沒天氣不建節點
 */
import { TestSuite, assert } from './TestRunner';
import tableJson from '../assets/resources/data/world-weather.v1.json';
import { currentWorldWeather, type WorldWeatherTable } from '../assets/scripts/core/systems/WorldWeather';

const table = tableJson as unknown as WorldWeatherTable;

// 畫面檔用 require 載入，免得把 cc 替身拉進型別檢查
const { mapWeatherEffects, mountMapWeather, StreetWeather, pinToScreen } = require('../assets/scripts/ui/life/cocos/LifeMapWeather') as {
    mapWeatherEffects(state: { seasonIndex: number; seatId: string | null }, now: Date, search: string | null): readonly string[];
    mountMapWeather(parent: unknown, effects: readonly string[], w: number, h: number): unknown;
    StreetWeather: new () => { sync(show: boolean, key: string, build: () => unknown): unknown };
    pinToScreen(node: unknown, world: unknown): void;
};

export function createLifeMapWeatherSuite(): TestSuite {
    const suite = new TestSuite('LifeMapWeather（城市圖天氣層）');
    const day = new Date(2026, 11, 24);
    const state = { seasonIndex: 4, seatId: null };

    suite.test('?weather= 指定天氣優先；off 與 clear 不畫粒子', () => {
        assert.equals('rain', mapWeatherEffects(state, day, '?weather=rain').join(','));
        assert.equals('', mapWeatherEffects(state, day, '?weather=off').join(','));
        assert.equals('', mapWeatherEffects(state, day, '?weather=clear').join(','));
    });

    suite.test('沒有指定時同一天同季同地的結果固定', () => {
        assert.equals(mapWeatherEffects(state, day, null).join(','), mapWeatherEffects(state, day, null).join(','));
    });

    suite.test('沒有指定時讀全遊戲同一份天氣（雨、雷、雪、霧、晴各對到粒子）', () => {
        const seen: Record<string, string> = {};
        for (const seatId of ['yang', 'yi', 'liang', 'you']) {
            for (let season = 1; season <= 4; season++) {
                for (let d = 1; d <= 60; d += 3) {
                    const now = new Date(Date.UTC(2027, 0, d, 4));
                    const { weather } = currentWorldWeather(table, { regionId: seatId, year: 1, season }, now.getTime());
                    const fx = mapWeatherEffects({ seasonIndex: season, seatId }, now, null).join('+');
                    seen[weather] = weather === 'SUNNY' || weather === 'WINDY' || weather === 'SANDSTORM' ? (season === 1 ? 'sakura' : season === 3 ? 'maple' : '') : fx;
                    assert.equals(seen[weather], fx);
                }
            }
        }
        assert.equals('rain', seen.RAINY);
        assert.equals('rain+lightning', seen.THUNDER);
        assert.equals('snow', seen.SNOW);
        assert.equals('fog', seen.FOG);
    });

    suite.test('沒有天氣時不建節點', () => {
        assert.equals(null, mountMapWeather(null, [], 100, 100));
    });

    suite.test('大街天氣層：不重複建、不顯示只關掉不拆、同 key 重新顯示沿用、換季才重建', () => {
        let built = 0;
        let destroyed = 0;
        const build = (): unknown => { built++; return { isValid: true, active: true, removeFromParent: () => undefined, destroy: () => { destroyed++; } }; };
        const street = new StreetWeather();
        street.sync(true, 'winter', build);
        street.sync(true, 'winter', build);
        assert.equals('1,0', `${built},${destroyed}`);
        assert.equals(null, street.sync(false, '', build), '進店或開面板只關掉');
        street.sync(true, 'winter', build);
        assert.equals('1,0', `${built},${destroyed}`, '同 key 重新顯示沿用');
        street.sync(true, 'spring', build);
        assert.equals('2,1', `${built},${destroyed}`, '換季才重建');
    });

    suite.test('大街天氣層反覆開關 100 次：節點數不增加、同一節點只切 active', () => {
        let built = 0;
        const node = { isValid: true, active: true, removeFromParent: () => undefined, destroy: () => undefined };
        const build = (): unknown => { built++; return node; };
        const street = new StreetWeather();
        street.sync(true, 'winter', build);
        for (let i = 0; i < 100; i++) {
            street.sync(false, '', build);
            assert.isFalse(node.active, '關掉時 active 為 false');
            assert.isTrue(street.sync(true, 'winter', build) === node, '開回來是同一節點');
            assert.isTrue(node.active, '開啟時 active 為 true');
        }
        assert.equals(1, built, '反覆 100 次不新建');
    });

    suite.test('大街天氣層：關著時節日、季節或尺寸變了，開回來才重建', () => {
        let built = 0;
        const build = (): unknown => { built++; return { isValid: true, active: true, removeFromParent: () => undefined, destroy: () => undefined }; };
        const street = new StreetWeather();
        street.sync(true, 'a|100', build);
        street.sync(false, '', build);
        assert.equals(1, built, '關著不重建');
        street.sync(true, 'a|120', build);
        assert.equals(2, built, '尺寸變了重建');
    });

    suite.test('街景平移、推近時天氣層固定在畫面上', () => {
        let at = '';
        const node = { setScale: (x: number) => { at += `s${x} `; }, setPosition: (x: number, y: number) => { at += `p${x},${y}`; } };
        pinToScreen(node, { position: { x: -300, y: 40 }, scale: { x: 2 } });
        assert.equals('s0.5 p150,-20', at);
    });

    return suite;
}
