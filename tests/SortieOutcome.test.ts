import { applySortieOutcome, autoResolveBattle, createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { assert, TestSuite } from './TestRunner';

export function createSortieOutcomeSuite(): TestSuite {
    const suite = new TestSuite('SortieOutcome');
    const strong = [{ name: '甲', str: 99, int: 99, lea: 99 }, { name: '乙', str: 99, int: 99, lea: 99 }, { name: '丙', str: 99, int: 99, lea: 99 }];
    const weak = [{ name: '甲', str: 1, int: 1, lea: 1 }];

    suite.test('自動結算的勝敗影響＝applySortieOutcome（親自指揮走同一個出口）', () => {
        const world = createRivalWorld();
        for (const squad of [strong, weak]) {
            for (const nation of world.nations) {
                const auto = autoResolveBattle(world, nation.id, squad, () => 0.5);
                const same = applySortieOutcome(world, nation.id, auto.win);
                assert.equals(JSON.stringify(same.world), JSON.stringify(auto.world));
                assert.equals(`${same.enemyLosses}|${same.goldReward}|${same.territoryGained}`, `${auto.enemyLosses}|${auto.goldReward}|${auto.territoryGained}`);
            }
        }
    });

    suite.test('勝：敵兵 -30%、少一城、黃金；敗：敵兵 -10%、不掉城；兩者都交戰且邦交 -50', () => {
        const world = createRivalWorld();
        const wei = world.nations.find((n) => n.id === 'wei')!;
        const won = applySortieOutcome(world, 'wei', true);
        const lost = applySortieOutcome(world, 'wei', false);
        const after = (w: typeof world) => w.nations.find((n) => n.id === 'wei')!;
        assert.equals(`${wei.troops - Math.round(wei.troops * 0.3)}|${wei.territories - 1}|${wei.relation - 50}|true`, `${after(won.world).troops}|${after(won.world).territories}|${after(won.world).relation}|${after(won.world).atWar}`);
        assert.equals(`${wei.troops - Math.round(wei.troops * 0.1)}|${wei.territories}|0`, `${after(lost.world).troops}|${after(lost.world).territories}|${lost.goldReward}`);
    });

    return suite;
}
