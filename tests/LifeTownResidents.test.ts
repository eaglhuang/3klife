// @spec-source → 隊長 1228-b：街坊只出「誰、幾點、在哪」；五位人物裁定
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { TOWN_RESIDENTS, townResidentsAt } from '../assets/scripts/core/life/LifeTownResidents';
import { cityOutsiderIds, type CityKinTable } from '../assets/scripts/core/life/LifeCityPresence';

const DATA = path.join(__dirname, '..', 'assets/resources/data');
const read = (f: string): any => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));

export function createLifeTownResidentsSuite(): TestSuite {
    const suite = new TestSuite('LifeTownResidents（街坊誰幾點在哪）');

    suite.test('40 位、id 不重複、場景存在、時段在 1～7、每個時段都有人', () => {
        const scenes = new Set((read('life-scenes.json').scenes as { id: string }[]).map((s) => s.id));
        assert.equals(40, new Set(TOWN_RESIDENTS.map((r) => r.id)).size);
        for (const r of TOWN_RESIDENTS) {
            assert.isTrue(scenes.has(r.scene), `${r.id} ${r.scene}`);
            assert.isTrue(r.slots.length > 0 && r.slots.every((s) => s >= 1 && s <= 7), r.id);
        }
        for (let slot = 1; slot <= 7; slot++) assert.isTrue(townResidentsAt(slot, 9).length > 0, `時段 ${slot}`);
    });

    suite.test('不定期的不排；阿米第一年秋以後才登場', () => {
        const ids = (season: number): string[] => townResidentsAt(1, season).map((r) => r.id);
        assert.isFalse(ids(1).indexOf('npc_02') >= 0);
        assert.isTrue(ids(2).indexOf('npc_02') >= 0);
        assert.isFalse(ids(9).indexOf('npc_27') >= 0);
    });

    suite.test('五位裁定：不在玩家麾下就不上街', () => {
        const kin = read('life-city-kin.json').members as CityKinTable;
        const out = cityOutsiderIds({ nations: [] } as never, {}, [], kin);
        for (const id of ['zou-shi', 'xiahou-shi', 'tang-ji', 'zhang-ning', 'cai-yan']) assert.isTrue(out.has(id), id);
    });

    return suite;
}
