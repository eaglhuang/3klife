import { antiHegemonPlan, eraRescueLines, eraRescueStep, hegemonOf, reviveNations, shuffleCities, shuffleReason } from '../assets/scripts/core/systems/EraRescue';
import type { WorldCity, WorldWar } from '../assets/scripts/shared/lords/WorldTruth';
import { assert, TestSuite } from './TestRunner';

const table = (owners: Record<string, number>): Record<string, WorldCity> => {
    const out: Record<string, WorldCity> = {};
    let n = 100;
    for (const [ownerId, count] of Object.entries(owners)) for (let i = 0; i < count; i++) out[`c${n++}`] = { ownerId, garrison: 10 };
    return out;
};
const lost = (season: number): WorldWar => ({ warId: 'w', attackerId: 'wei', defenderId: 'player', cityId: 'c100', startSeason: season - 1, endSeason: season, attackerTroops: 0, officerIds: [], allies: [], rounds: [], outcome: 'captured' });
const ownedBy = (cities: Record<string, WorldCity>, id: string): number => Object.values(cities).filter((c) => c.ownerId === id).length;

export function createEraRescueSuite(): TestSuite {
    const suite = new TestSuite('EraRescue');

    suite.test('觸發：諸侯九成，或丟到只剩一城滿四季；玩家九成不觸發', () => {
        assert.equals('dominance', shuffleReason(table({ wei: 55, player: 3, wu: 3 }), [], 40));
        assert.isTrue(shuffleReason(table({ player: 58, wu: 3 }), [], 40) === undefined);
        const low = table({ wei: 30, wu: 20, player: 1 });
        assert.equals('collapse', shuffleReason(low, [lost(10)], 14));
        assert.isTrue(shuffleReason(low, [lost(10)], 13) === undefined);
        assert.isTrue(shuffleReason(low, [], 40) === undefined, '沒丟過城');
    });

    suite.test('洗牌：玩家的城原封不動，霸主留三成，其餘分給城少的（滅亡的會復起）', () => {
        const before = table({ player: 3, wei: 55, wu: 3 });
        const out = shuffleCities(before, [{ id: 'wei' }, { id: 'wu' }, { id: 'liubiao', fallen: true }])!;
        for (const [id, c] of Object.entries(before)) if (c.ownerId === 'player') assert.equals(c, out.cities[id]);
        assert.equals(17, ownedBy(out.cities, 'wei'));
        assert.equals(61, Object.keys(out.cities).length);
        assert.isTrue(Math.abs(ownedBy(out.cities, 'wu') - ownedBy(out.cities, 'liubiao')) <= 1);
        assert.equals('liubiao', out.revived.join());
    });

    suite.test('反霸：六成到九成之間才提；流亡武將只從現有名單挑', () => {
        const lords = [{ id: 'wei' }, { id: 'wu' }, { id: 'shu' }, { id: 'gone', fallen: true }];
        const cities = table({ wei: 40, wu: 10, shu: 8, player: 3 });
        assert.equals('wei', hegemonOf(cities)!.id);
        const plan = antiHegemonPlan(cities, lords, ['b', 'a'], () => 0)!;
        assert.equals('shu,wu|a', `${plan.members.join()}|${plan.exileOfficerId}`);
        assert.isTrue(antiHegemonPlan(cities, lords, [], () => 0)!.exileOfficerId === undefined);
        assert.isTrue(antiHegemonPlan(table({ wei: 20, wu: 40, player: 1, shu: 20 }), lords, [], () => 0) === undefined);
        assert.isTrue(antiHegemonPlan(table({ wei: 57, wu: 4 }), lords, [], () => 0) === undefined);
    });

    const world = (owners: Record<string, number>, fallen: string[] = []) => ({
        season: 40, worldCities: table(owners), worldRulers: {}, worldLordPlans: {}, worldPacts: [],
        worldWars: [{ warId: 'w1', attackerId: 'wei', defenderId: 'wu', cityId: 'c100', startSeason: 39, attackerTroops: 500, officerIds: ['o1'], allies: [], rounds: [] }],
        worldOfficers: { o1: { status: 'marching' } },
        lords: Object.fromEntries(['wei', 'wu', 'shu', 'liubiao'].map((id) => [id, { id, troops: 10000, food: 0, fallen: fallen.includes(id) }])),
    }) as never;

    suite.test('洗牌落地：停戰、撤仗、守軍不超過總兵、滅亡復起、玩家城不動', () => {
        const before = world({ player: 3, wei: 55, wu: 1, shu: 1 }, ['liubiao']);
        const step = eraRescueStep(before, [], () => 0);
        assert.equals('shuffle|liubiao', `${step.kind}|${step.revived.join()}`);
        const { lords, worldCities, worldWars, worldPacts, worldOfficers } = step.state;
        assert.isTrue(worldWars.every((w) => w.outcome !== undefined && w.attackerTroops === 0));
        assert.isTrue(worldOfficers.o1 === undefined);
        assert.equals(6, worldPacts.filter((p) => p.truceUntil > 40).length);
        for (const id of ['wei', 'wu', 'shu', 'liubiao']) {
            const garrison = Object.values(worldCities).filter((c) => c.ownerId === id).reduce((n, c) => n + c.garrison, 0);
            assert.isTrue(!lords[id].fallen && lords[id].troops > 0 && garrison <= lords[id].troops, id);
        }
        assert.isTrue(lords.wei.troops < 10000);
        assert.equals(3, Object.values(worldCities).filter((c) => c.ownerId === 'player').length);
        const nations = reviveNations({ nations: [{ id: 'liubiao', fallen: true, troops: 0, territories: 0 }] } as never, step).nations;
        assert.isTrue(!nations[0].fallen && nations[0].territories > 0);
    });

    suite.test('反霸落地：成員結盟只通知一次', () => {
        const step = eraRescueStep(world({ wei: 40, wu: 10, shu: 8, player: 3 }, ['liubiao']), ['x'], () => 0);
        assert.equals('antiHegemon|wei|x', `${step.kind}|${step.hegemonId}|${step.exileOfficerId}`);
        assert.equals(1, step.state.worldPacts.filter((p) => p.alliedUntil > 40).length);
        assert.equals('none', eraRescueStep(step.state, ['x'], () => 0).kind);
        assert.equals(1, eraRescueLines(step, (_k, zh, ...a) => a.reduce((s, v, i) => s.replace(`{${i}}`, v), zh)).length);
    });

    return suite;
}
