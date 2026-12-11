/**
 * BattleSpecialResolvePhase.test.ts ── 特殊兵種結算階段（executeBattleSpecialResolvePhase）的 headless 測試
 *
 * 覆蓋：醫療兵治療後排／側邊同陣營受傷友軍（不治療敵軍）、工兵在前線攻城、
 * 非前線工兵不攻城、敵方守城投石（每工兵每回合）、無敵方主將時不施放敵方計策。
 */
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { BATTLE_FRONT_DEPTH } from '../assets/scripts/battle/BattleTypes';
import { executeBattleSpecialResolvePhase, type BattleSpecialResolvePhaseContext } from '../assets/scripts/battle/runtime/phases/BattleSpecialResolvePhase';
import { BattleTurnManager } from '../assets/scripts/battle/runtime/BattleTurnManager';
import type { BattleState } from '../assets/scripts/battle/models/BattleState';
import type { SkillExecutionResult } from '../assets/scripts/shared/SkillRuntimeContract';
import { TestSuite, assert } from './TestRunner';

const STATS = { hp: 1000, attack: 10, defense: 10, moveRange: 0, attackRange: 1 };

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({ id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 100, str: 80, int: 80, lea: 80 });
}

function freshCtrl(): BattleController {
    services().initialize();
    const ctrl = new BattleController();
    ctrl.initBattle(general('phase-p', Faction.Player), general('phase-e', Faction.Enemy));
    return ctrl;
}

function place(state: BattleState, id: string, type: TroopType, faction: Faction, lane: number, depth: number): TroopUnit {
    const unit = new TroopUnit(id, type, faction, STATS);
    unit.moveTo(lane, depth);
    state.addUnit(unit);
    return unit;
}

function contextOf(state: BattleState, actingFaction: Faction, extra: Partial<BattleSpecialResolvePhaseContext> = {}): BattleSpecialResolvePhaseContext {
    return {
        state,
        actingFaction,
        turnManager: new BattleTurnManager(),
        castEnemySeedTactic: () => ({ applied: false } as unknown as SkillExecutionResult),
        ...extra,
    };
}

/** 非前線的深度（前線若在 0 則用 1，反之用 0），供「工兵不在前線不攻城」案例 */
function nonFrontDepth(faction: Faction): number {
    return BATTLE_FRONT_DEPTH[faction] === 0 ? 1 : 0;
}

export function createBattleSpecialResolvePhaseSuite(): TestSuite {
    const suite = new TestSuite('BattleSpecialResolvePhase (特殊兵種結算階段)');

    suite.test('醫療兵治療後方同陣營受傷友軍，不治療敵軍', () => {
        const ctrl = freshCtrl();
        const state = ctrl.state;
        const medic = place(state, 'med-p', TroopType.Medic, Faction.Player, 2, 5);
        // 玩家陣營的後方為 depth - 1（與 resolveMedic 的 dir 一致）
        const ally = place(state, 'ally-p', TroopType.Infantry, Faction.Player, 2, 4);
        const enemy = place(state, 'enemy-side', TroopType.Infantry, Faction.Enemy, 1, 5);
        ally.currentHp = 500;
        enemy.currentHp = 500;

        executeBattleSpecialResolvePhase(contextOf(state, Faction.Player));

        assert.isTrue(ally.currentHp > 500, '後方受傷友軍應被治療');
        assert.equals(500, enemy.currentHp, '敵方單位不應被玩家醫療兵治療');
        assert.isFalse(medic.isDead());
    });

    suite.test('前線工兵對敵方城牆造成 30 點攻城傷害', () => {
        const ctrl = freshCtrl();
        const state = ctrl.state;
        place(state, 'eng-p', TroopType.Engineer, Faction.Player, 2, BATTLE_FRONT_DEPTH[Faction.Player]);
        state.enemyFortressHp = 1000;
        state.playerFortressHp = 1000;

        executeBattleSpecialResolvePhase(contextOf(state, Faction.Player));

        assert.equals(970, state.enemyFortressHp, '前線工兵應扣敵城 30');
        assert.equals(1000, state.playerFortressHp, '玩家工兵不應扣己方城');
    });

    suite.test('非前線的工兵不攻城', () => {
        const ctrl = freshCtrl();
        const state = ctrl.state;
        place(state, 'eng-rear', TroopType.Engineer, Faction.Player, 2, nonFrontDepth(Faction.Player));
        state.enemyFortressHp = 1000;

        executeBattleSpecialResolvePhase(contextOf(state, Faction.Player));

        assert.equals(1000, state.enemyFortressHp);
    });

    suite.test('敵方守城投石：每名存活敵方工兵每回合對玩家城牆扣 defenseEngineerBombard', () => {
        const ctrl = freshCtrl();
        const state = ctrl.state;
        state.siegeDefender = Faction.Player;
        state.playerFortressHp = 1000;
        const rear = nonFrontDepth(Faction.Enemy);
        place(state, 'eng-e1', TroopType.Engineer, Faction.Enemy, 1, rear);
        place(state, 'eng-e2', TroopType.Engineer, Faction.Enemy, 3, rear);

        executeBattleSpecialResolvePhase(contextOf(state, Faction.Enemy, { defenseEngineerBombard: 5 }));

        assert.equals(990, state.playerFortressHp, '兩名敵方工兵各投石 5，共 10');
    });

    suite.test('沒有敵方守城（siegeDefender 非玩家）時不投石', () => {
        const ctrl = freshCtrl();
        const state = ctrl.state;
        state.siegeDefender = Faction.Enemy;
        state.playerFortressHp = 1000;
        place(state, 'eng-e-no', TroopType.Engineer, Faction.Enemy, 1, nonFrontDepth(Faction.Enemy));

        executeBattleSpecialResolvePhase(contextOf(state, Faction.Enemy, { defenseEngineerBombard: 5 }));

        assert.equals(1000, state.playerFortressHp);
    });

    suite.test('無敵方主將時，敵方結算不施放計策', () => {
        const ctrl = freshCtrl();
        const state = ctrl.state;
        state.enemyGeneral = null;
        let casts = 0;
        executeBattleSpecialResolvePhase(contextOf(state, Faction.Enemy, {
            castEnemySeedTactic: () => { casts += 1; return { applied: false } as unknown as SkillExecutionResult; },
        }));
        assert.equals(0, casts);
    });

    return suite;
}
