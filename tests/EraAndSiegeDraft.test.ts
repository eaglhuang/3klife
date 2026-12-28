import { applyEraShift, createRivalWorld, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { applyEraShiftByCities, strongestLordCityRatio } from '../assets/scripts/core/systems/EraShiftByCities';
import { assert, TestSuite } from './TestRunner';

const cities = (owners: Record<string, number>): Record<string, { ownerId: string }> => {
    const out: Record<string, { ownerId: string }> = {};
    let n = 0;
    for (const [ownerId, count] of Object.entries(owners)) for (let i = 0; i < count; i++) out[`c${n++}`] = { ownerId };
    return out;
};
const worldOf = (lands: Record<string, number>): RivalWorld => ({ nations: createRivalWorld().nations.map((n) => ({ ...n, territories: lands[n.id] ?? 0 })) });

export function createEraAndSiegeDraftSuite(): TestSuite {
    const suite = new TestSuite('EraAndSiegeDraft');
    const season = 32;

    suite.test('重現：玩家 50 城、吳 11 城，現行會重置；改看城數不會', () => {
        const world = worldOf({ wu: 11 });
        assert.isTrue(applyEraShift(world, season, 1) !== world, '現行：吳 11／(11+1) 過九成');
        const table = cities({ player: 50, wu: 11 });
        assert.equals(world, applyEraShiftByCities(world, season, 1, table, true));
        assert.isTrue(strongestLordCityRatio(table) < 0.2);
    });

    suite.test('玩家打完全部城不重置；諸侯占九成才重置', () => {
        const none = worldOf({});
        assert.equals(none, applyEraShiftByCities(none, season, 1, cities({ player: 61 }), true));
        const wu = worldOf({ wu: 56 });
        assert.isTrue(applyEraShiftByCities(wu, season, 1, cities({ wu: 56, player: 5 }), true) !== wu);
        assert.equals(wu, applyEraShiftByCities(wu, season + 1, 1, cities({ wu: 56, player: 5 }), true), '非年度評估季不動');
    });

    suite.test('開關關著：和現行逐位元相同', () => {
        for (const lands of [{}, { wu: 11 }, { wu: 56 }, { wei: 3, wu: 3 }] as Record<string, number>[]) {
            for (let s = 0; s <= 40; s++) {
                for (const list of [0, 1, 3]) {
                    const world = worldOf(lands);
                    const now = applyEraShift(world, s, list);
                    const draft = applyEraShiftByCities(world, s, list, cities({ player: 9, ...lands }), false);
                    assert.equals(now === world, draft === world);
                    assert.equals(JSON.stringify(now), JSON.stringify(draft));
                }
            }
        }
    });

    return suite;
}
