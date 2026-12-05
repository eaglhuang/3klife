/**
 * ArmyRout — 斬敵主將後敵軍攻擊力 -20% 至戰鬥結束（使用者 12/05 裁決；PROG-2-10765）
 */
import { assert, TestSuite } from './TestRunner';
import { ARMY_ROUT_PARAMS, armyRoutAttackMultiplier } from '../assets/scripts/battle/shared/ArmyRout';
import { BattleState } from '../assets/scripts/battle/models/BattleState';
import { Faction } from '../assets/scripts/core/config/Constants';

export function createArmyRoutSuite(): TestSuite {
    const suite = new TestSuite('ArmyRout (斬主將後敵軍 -20% 攻擊 PROG-2-10765)');

    suite.test('數值來自 JSON：攻擊倍率 0.8（-20%）', () => {
        assert.equals(0.8, ARMY_ROUT_PARAMS.attackMultiplier);
    });

    suite.test('未潰散不套倍率；潰散套一次倍率（不重複疊加）', () => {
        assert.equals(1, armyRoutAttackMultiplier(false));
        assert.equals(ARMY_ROUT_PARAMS.attackMultiplier, armyRoutAttackMultiplier(true));
    });

    suite.test('只套敵軍：標記敵方不影響我方', () => {
        const state = new BattleState();
        state.markArmyRouted(Faction.Enemy);
        assert.isTrue(state.isArmyRouted(Faction.Enemy));
        assert.isFalse(state.isArmyRouted(Faction.Player));
    });

    suite.test('重複標記仍只是一個旗標（不疊加）', () => {
        const state = new BattleState();
        state.markArmyRouted(Faction.Enemy);
        state.markArmyRouted(Faction.Enemy);
        assert.equals(1, state.armyRouted.size);
        assert.equals(ARMY_ROUT_PARAMS.attackMultiplier, armyRoutAttackMultiplier(state.isArmyRouted(Faction.Enemy)));
    });

    suite.test('存活到戰鬥結束；下一場（新 BattleState 或 reset）重置', () => {
        const state = new BattleState();
        state.markArmyRouted(Faction.Enemy);
        assert.isTrue(state.isArmyRouted(Faction.Enemy));
        const next = new BattleState();
        assert.isFalse(next.isArmyRouted(Faction.Enemy));
    });

    return suite;
}
