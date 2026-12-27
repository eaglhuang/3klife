/**
 * WorldWarFields.test.ts — 天下戰事演出要的欄位：出兵城、守城戰果、演過的記錄
 */
import { assert, TestSuite } from './TestRunner';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { backfillWorldCities, defendForPlayer, runWorldLordSeason } from '../assets/scripts/core/world/WorldLordSeason';
import { loadWarShowSeen, markWarShowSeen, type SeenStorage } from '../assets/scripts/core/world/WarShowSeen';
import geo from '../assets/resources/data/world-geo.v1.json';
import type { WorldWar } from '../assets/scripts/shared/lords/WorldTruth';

export function createWorldWarFieldsSuite(): TestSuite {
    const suite = new TestSuite('WorldWarFields');
    const adjacent = (a: string, b: string): boolean => geo.roads.some((r) => (r.from === a && r.to === b) || (r.from === b && r.to === a));

    suite.test('宣戰事件帶出兵城：和目的城相鄰、當時屬於攻方', () => {
        let world = createRivalWorld();
        let saved = {} as ReturnType<typeof runWorldLordSeason>['saved'];
        let declared = 0;
        for (let season = 1; season <= 60; season++) {
            const owners = saved.worldCities ?? backfillWorldCities('sili', world.nations);
            const out = runWorldLordSeason(world, saved, 'sili', season, 'test');
            for (const e of out.events) {
                if (e.kind !== 'warDeclared') { assert.isTrue(e.fromCityId === undefined); continue; }
                declared++;
                assert.isTrue(!!e.fromCityId && adjacent(e.fromCityId, e.cityId!));
                assert.equals(owners[e.fromCityId!].ownerId, e.lordId);
            }
            world = out.world;
            saved = out.saved;
        }
        assert.isTrue(declared > 0);
    });

    suite.test('守城戰果：事件帶 warId、cityId、outcome、season；查無戰事不改', () => {
        const world = createRivalWorld();
        const cities = backfillWorldCities('sili', world.nations);
        const cityId = Object.keys(cities).filter((id) => cities[id].ownerId === 'sili' || cities[id].ownerId === 'player')[0] ?? Object.keys(cities)[0];
        const war: WorldWar = { warId: 'w1', attackerId: 'wei', defenderId: 'player', cityId, startSeason: 1, attackerTroops: 500, officerIds: [], allies: [], rounds: [] };
        const saved = { worldCities: { ...cities, [cityId]: { ownerId: 'player', garrison: 100 } }, worldWars: [war] };
        for (const [won, outcome] of [[true, 'repelled'], [false, 'captured']] as const) {
            const out = defendForPlayer(world, saved, 'sili', 2, 'w1', won, 100, 50);
            const end = out.events.find((e) => e.kind === 'warEnded')!;
            assert.equals(end.warId, 'w1');
            assert.equals(end.cityId, cityId);
            assert.equals(end.season, 2);
            assert.equals(end.outcome, outcome);
            assert.equals(out.saved.worldCities![cityId].ownerId, won ? 'player' : 'wei');
        }
        const lost = defendForPlayer(world, { ...saved, worldCities: { ...saved.worldCities, [cityId]: { ownerId: 'shu', garrison: 1 } } }, 'sili', 2, 'w1', false, 0);
        assert.equals(lost.events.map((e) => e.outcome).join(), 'withdrawn');
        assert.equals(lost.saved.worldCities![cityId].ownerId, 'shu');
        const none = defendForPlayer(world, saved, 'sili', 2, 'nope', true, 0);
        assert.isTrue(none.events.length === 0 && none.saved === saved && none.world === world);
    });

    suite.test('演過的戰事記得住；新局（季號變小）整份丟掉；壞資料當沒有', () => {
        const box = new Map<string, string>();
        const storage: SeenStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => { box.set(k, v); } };
        markWarShowSeen(storage, 'c1', 5, ['a|5|captured']);
        markWarShowSeen(storage, 'c1', 6, ['b|6|siege']);
        assert.equals(Array.from(loadWarShowSeen(storage, 'c1', 6)).join(), 'a|5|captured,b|6|siege');
        assert.equals(loadWarShowSeen(storage, 'c2', 6).size, 0);
        assert.equals(loadWarShowSeen(storage, 'c1', 1).size, 0);
        box.set('ucuf.world-war.seen.c1', '{bad');
        assert.equals(loadWarShowSeen(storage, 'c1', 9).size, 0);
    });

    return suite;
}
