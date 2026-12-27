// 遊歷型人物：同一人同一時間只在一座城
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { WANDERER_CITIES, WANDERER_IDS, wandererCityOf, wanderersInCity } from '../assets/scripts/core/life/LifeWanderers';

const DATA = path.resolve(__dirname, '../assets/resources/data');
const read = (name: string): any => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));

export function createLifeWanderersSuite(): TestSuite {
    const suite = new TestSuite('LifeWanderers（遊歷型人物）');

    suite.test('名單都是武將、不屬於任何勢力；城市都有城圖', () => {
        const generals = read('generals.json');
        const list: Array<{ id: string; faction: string }> = Array.isArray(generals) ? generals : generals.data;
        const nations = JSON.stringify(read('rival-rosters.json').nations);
        const kin = read('life-city-kin.json').members;
        for (const id of WANDERER_IDS) {
            assert.equals('neutral', list.find((g) => g.id === id)?.faction, id);
            assert.isTrue(nations.indexOf(`"${id}"`) < 0 && !kin[id], `${id} 屬於某勢力`);
        }
        for (const city of WANDERER_CITIES) assert.isTrue(fs.existsSync(path.join(DATA, `life-city-map.${city}.json`)), city);
    });

    suite.test('每一季每人剛好在一座城，算法固定，長期三城都到得了', () => {
        const seen = new Set<string>();
        for (let season = 0; season < 40; season++) {
            for (const id of WANDERER_IDS) {
                const here = WANDERER_CITIES.filter((c) => wanderersInCity(c, season).indexOf(id) >= 0);
                assert.equals(wandererCityOf(id, season), here.join());
                seen.add(`${id}@${here[0]}`);
            }
        }
        assert.equals(WANDERER_IDS.length * WANDERER_CITIES.length, seen.size);
    });

    suite.test('不在名單的人沒有城；已在麾下的不另外出現', () => {
        assert.equals(null, wandererCityOf('cao-cao', 3));
        const city = wandererCityOf('zuo-ci', 3)!;
        assert.equals(-1, wanderersInCity(city, 3, new Set(['zuo-ci'])).indexOf('zuo-ci'));
    });

    return suite;
}
