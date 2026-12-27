/**
 * SkyWeatherFourPlaces.test.ts — 大廳、大街、分區、出巡同一天同一州看到同一種天氣
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import weatherJson from '../assets/resources/data/world-weather.v1.json';
import { currentWorldWeather, type WorldWeatherTable } from '../assets/scripts/core/systems/WorldWeather';
import { skyStateOfSession, skyWeather } from '../assets/scripts/ui/life/LifeSkyWeather';

const table = weatherJson as unknown as WorldWeatherTable;
const read = (p: string): string => fs.readFileSync(path.resolve(__dirname, '../assets/scripts', p), 'utf8');
const { mapWeatherEffects } = require('../assets/scripts/ui/life/cocos/LifeMapWeather') as typeof import('../assets/scripts/ui/life/cocos/LifeMapWeather');

export function createSkyWeatherFourPlacesSuite(): TestSuite {
    const suite = new TestSuite('SkyWeatherFourPlaces（四處天氣一致）');

    suite.test('大廳與出巡的輸入、大街與分區的粒子：逐州逐季逐日同一份', () => {
        let festivals = 0;
        for (const seatId of ['sili', 'jing', 'liang', 'you', 'jiao']) for (let season = 1; season <= 4; season++) for (let d = 0; d < 90; d += 3) {
            const now = new Date(Date.UTC(2027, 2, 1 + d, 4));
            const session = { playerHallMapSeat: seatId, gameTime: { currentYear: 2, currentSeason: season }, lifeWorkQuota: { season: '', counts: {} } };
            const lobbyAndTour = skyWeather(skyStateOfSession(session), now, null);
            const streetAndDistrict = mapWeatherEffects({ seasonIndex: season, seatId, gameYear: 2, slotSeq: skyStateOfSession(session).slotSeq }, now, null);
            assert.equals(lobbyAndTour.effects.join('+'), streetAndDistrict.join('+'));
            const shared = currentWorldWeather(table, { regionId: seatId, year: 2, season }, now.getTime()).weather;
            if (lobbyAndTour.weather === shared) continue;
            festivals++;
            assert.equals('SUNNY', lobbyAndTour.weather, '只有節慶會蓋過共用天氣');
            assert.equals(1, season);
        }
        assert.isTrue(festivals > 0);
    });

    suite.test('四個畫面都只走同一支，舊的抽法已刪', () => {
        const lobby = read('ui/core/LobbyHallScreenBinder.ts');
        const tour = read('ui/outing/OutingFlow.ts');
        assert.isTrue(lobby.includes('skyWeather('));
        assert.isTrue(tour.includes('skyWeather(skyStateOfSession('));
        assert.isTrue(read('ui/life/cocos/LifeMapWeather.ts').includes('return skyWeather(state, now, search).effects;'));
        assert.isTrue(read('ui/life/cocos/LifeCityMapPanel.ts').includes('mapWeatherEffects('));
        assert.isTrue(read('ui/life/cocos/LifeProtoScene.ts').includes('mapWeatherEffects('));
        assert.isFalse(tour.includes('weatherOf'));
        assert.isFalse(read('core/systems/HallWeather.ts').includes('deriveHallWeather'));
    });

    return suite;
}
