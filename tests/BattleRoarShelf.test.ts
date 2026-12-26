/** 震軍怒喝有兩個條目：學府與結業商店只賣 medium（tactic-tpl-zhang-fei-roar）；large 的 tactic-battle-roar 下架，已學的照留 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_TACTIC_TIER_TABLE, planGraduationTactics } from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';
import { getTacticTpCost } from '../assets/scripts/core/systems/SortieDeploy';
import tacticLibrary from '../assets/resources/data/master/tactic-library.json';

export function createBattleRoarShelfSuite(): TestSuite {
    const suite = new TestSuite('BattleRoarShelf（震軍怒喝只留 medium）');
    suite.test('學府檔位表只剩無限制的 medium 版', () => {
        assert.equals(undefined, ACADEMY_TACTIC_TIER_TABLE.tiers['tactic-battle-roar']);
        assert.equals('medium', ACADEMY_TACTIC_TIER_TABLE.tiers['tactic-tpl-zhang-fei-roar']);
        const plan = planGraduationTactics(['tactic-battle-roar', 'tactic-tpl-zhang-fei-roar'], new Set());
        assert.equals('tactic-tpl-zhang-fei-roar', plan.purchasable.map((o) => o.id).join());
    });
    suite.test('已學過 large 版的效果與價格不變', () => {
        const entry = (tacticLibrary as unknown as { data: { id: string; battleSkillId: string }[] }).data.find((t) => t.id === 'tactic-battle-roar');
        assert.equals('zhang-fei-roar', entry?.battleSkillId);
        assert.equals(15, getTacticTpCost('tactic-battle-roar'));
    });
    return suite;
}
