/**
 * 季序呼叫端的世界組裝（PROG-2-12294）：開局歸屬與飛地規則、字串種子、流亡不滅國。
 */
import { assert, TestSuite } from '../TestRunner';
import { buildSeasonCycleWorld, seasonSeedOf, swornNationIdsOf } from '../../assets/scripts/core/world/SeasonCycleWorld';
import { generateSeasonEvents, initialGenState, normalizeGenParams } from '../../assets/scripts/core/world/SeasonEventGenerator';

export function createSeasonCycleWorldSuite(): TestSuite {
    const suite = new TestSuite('SeasonCycleWorld');

    suite.test('開局歸屬：飛地（overrides）優先，其餘跟所在州的勢力；無州的城不列入', () => {
        const geo = {
            cities: [
                { id: 'a', province: 'p1' },
                { id: 'b', province: 'p1' },
                { id: 'c', province: 'p2', capital: true, tier: 'famous' },
                { id: 'd', province: 'p9' },
            ],
            roads: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }],
        };
        const world = buildSeasonCycleWorld(geo, { wei: 'p1', shu: 'p2' }, { b: 'wu' });
        assert.equals('wei', world.startOwners.a);
        assert.equals('wu', world.startOwners.b);
        assert.equals('shu', world.startOwners.c);
        assert.isTrue(world.startOwners.d === undefined, '無州勢力的城不應有歸屬');
        assert.equals(4, world.cities.length);
        assert.equals(2, world.roads.length);
        assert.isTrue(world.cities[2].capital === true, '首都旗標要保留');
    });

    suite.test('字串種子穩定且不同存檔不同', () => {
        assert.equals(seasonSeedOf('clan-a'), seasonSeedOf('clan-a'));
        assert.isTrue(seasonSeedOf('clan-a') !== seasonSeedOf('clan-b'), '不同存檔種子不同');
        assert.isTrue(seasonSeedOf('') >= 0, '空字串也要回非負整數');
    });

    suite.test('流亡不滅國：勢力失去最後一城只進 exiled，不進其他欄位', () => {
        const cities = [{ id: 'x', province: 'p' }, { id: 'y', province: 'p' }];
        const roads = [{ from: 'x', to: 'y' }];
        const params = normalizeGenParams({ attack: { pBase: 99, maxPerSeason: 99, maxPerNationPerSeason: 99, minRatio: 0, lastStandMult: 9 }, protection: { years: 0, minCities: 0 } });
        let st = initialGenState({ x: 'shu', y: 'wei' });
        let exiled: string[] = [];
        for (let s = 0; s < 20 && exiled.length === 0; s++) {
            const r = generateSeasonEvents({ season: s, seed: 7, cities, roads, state: st, params });
            st = r.state;
            exiled = r.exiled;
        }
        assert.isTrue(exiled.length === 1, '應有一個勢力流亡');
        assert.isTrue(Object.keys(st.cityNation).every((c) => st.cityNation[c] !== exiled[0]), '流亡勢力不再持有城');
    });

    suite.test('結義耳目的勢力：只算有效結義的義兄弟勢力，去重排序；已解除或查不到勢力的略過', () => {
        const pacts = [
            { isPactActive: true, swornBrotherIds: ['liu-bei', 'guan-yu', 'zhang-fei'] },
            { isPactActive: false, swornBrotherIds: ['cao-cao', 'xiahou-dun'] },
            { isPactActive: true, swornBrotherIds: ['sun-quan', 'unknown-id'] },
        ];
        const factionOf = { 'liu-bei': 'shu', 'guan-yu': 'shu', 'zhang-fei': 'shu', 'cao-cao': 'wei', 'sun-quan': 'wu' };
        assert.equals('shu,wu', swornNationIdsOf(pacts, factionOf).join(','));
        assert.equals(0, swornNationIdsOf([], factionOf).length);
    });

    return suite;
}
