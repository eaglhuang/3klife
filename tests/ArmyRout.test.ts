/**
 * ArmyRout — 單挑後潰散效果（使用者 12/05 裁決；總 PM 定數值；PROG-2-10765）
 *
 * 敗逃成功（戰鬥續行）：該方軍隊攻擊 -20% 到戰鬥結束；雙方一樣；不疊加；下一場重置。
 * 斬將／被擒（戰鬥結束）：不套攻擊下降，只發潰散演出事件（ArmyRoutPresented）供結算前播放。
 * 教學戰不套任何潰散效果。
 */
import { assert, TestSuite } from './TestRunner';
import { ARMY_ROUT_PARAMS, armyRoutAttackMultiplier } from '../assets/scripts/battle/shared/ArmyRout';
import { BattleState } from '../assets/scripts/battle/models/BattleState';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { EVENT_NAMES, Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { GeneralUnit, type GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { DEFAULT_TROOP_STATS } from '../assets/scripts/battle/runtime/BattleUnitSpawner';

function general(id: string, faction: Faction, hp: number, str: number): GeneralUnit {
    return new GeneralUnit({ id, name: id, templateId: 'tpl-' + id, faction, hp, maxSp: 100, initialSp: 0, str, int: 60, lea: 60, luk: 0, tacticSlots: [] } as unknown as GeneralConfig);
}

let serial = 0;
function troop(ctrl: BattleController, faction: Faction, lane: number, depth: number): TroopUnit {
    serial += 1;
    const unit = new TroopUnit('ar-' + faction + '-' + serial, TroopType.Infantry, faction, DEFAULT_TROOP_STATS[TroopType.Infantry]);
    unit.moveTo(lane, depth);
    ctrl.state.addUnit(unit);
    return unit;
}

interface RoutWorld { ctrl: BattleController; presented: Faction[] }

/** escapeRoll：亂數源固定值；0.5＝脫逃判定逃得掉、0.6＝逃不掉（運氣皆 0） */
function world(tutorial: boolean, playerStr: number, enemyStr: number, enemyHp = 900, escapeRoll = 0.5, playerHp = 1500): RoutWorld {
    services().initialize();
    services().session.setRandomSource(() => escapeRoll);
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player, playerHp, playerStr), general('e', Faction.Enemy, enemyHp, enemyStr));
    ctrl.tutorialBattle = tutorial;
    troop(ctrl, Faction.Player, 0, 1);
    troop(ctrl, Faction.Enemy, 4, 6);
    const presented: Faction[] = [];
    services().event.on(EVENT_NAMES.ArmyRoutPresented, (e: { faction: Faction }) => { presented.push(e.faction); });
    return { ctrl, presented };
}

export function createArmyRoutSuite(): TestSuite {
    const suite = new TestSuite('ArmyRout (單挑後潰散效果 PROG-2-10765)');

    suite.test('數值來自 JSON：攻擊倍率 0.8（-20%）、演出停頓秒數 > 0', () => {
        assert.equals(0.8, ARMY_ROUT_PARAMS.attackMultiplier);
        assert.isTrue(ARMY_ROUT_PARAMS.presentHoldSeconds > 0);
    });

    suite.test('未潰散不套倍率；潰散套一次倍率（不重複疊加）', () => {
        assert.equals(1, armyRoutAttackMultiplier(false));
        assert.equals(ARMY_ROUT_PARAMS.attackMultiplier, armyRoutAttackMultiplier(true));
    });

    suite.test('只標記該方：標記敵方不影響我方', () => {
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

    suite.test('存活到戰鬥結束；下一場（新 BattleState）重置', () => {
        const state = new BattleState();
        state.markArmyRouted(Faction.Enemy);
        assert.isTrue(state.isArmyRouted(Faction.Enemy));
        const next = new BattleState();
        assert.isFalse(next.isArmyRouted(Faction.Enemy));
    });

    suite.test('敵方敗逃成功：敵軍攻擊 -20%、戰鬥續行、不播潰散演出', () => {
        const w = world(false, 95, 20);
        assert.equals('ongoing', w.ctrl.resolveDuelChallenge(Faction.Player, true));
        assert.isTrue(w.ctrl.state.isArmyRouted(Faction.Enemy), '敵方潰散旗標成立');
        assert.isFalse(w.ctrl.state.isArmyRouted(Faction.Player), '我方不受影響');
        assert.equals(0, w.presented.length, '敗逃成功不播斬將潰散演出');
    });

    suite.test('我方敗逃成功（雙方一樣）：我軍攻擊 -20%、戰鬥續行', () => {
        const w = world(false, 5, 99, 90000);
        assert.equals('ongoing', w.ctrl.resolveDuelChallenge(Faction.Player, true));
        assert.isTrue(w.ctrl.state.isArmyRouted(Faction.Player), '我方潰散旗標成立');
        assert.isFalse(w.ctrl.state.isArmyRouted(Faction.Enemy), '敵方不受影響');
        assert.equals(0, w.presented.length);
    });

    suite.test('敗逃成功後攻擊乘上倍率：敗方讀到 0.8、勝方讀到 1', () => {
        const w = world(false, 95, 20);
        w.ctrl.resolveDuelChallenge(Faction.Player, true);
        assert.equals(ARMY_ROUT_PARAMS.attackMultiplier, armyRoutAttackMultiplier(w.ctrl.state.isArmyRouted(Faction.Enemy)));
        assert.equals(1, armyRoutAttackMultiplier(w.ctrl.state.isArmyRouted(Faction.Player)));
    });

    suite.test('敵主將被一擊斬殺：只發潰散演出、不套攻擊下降、戰鬥結束', () => {
        const w = world(false, 95, 20, 30);
        assert.equals('player-win', w.ctrl.resolveDuelChallenge(Faction.Player, true));
        assert.isFalse(w.ctrl.state.isArmyRouted(Faction.Enemy), '斬殺不標記攻擊下降');
        assert.equals(1, w.presented.length);
        assert.equals(Faction.Enemy, w.presented[0], '演出為敵方潰散');
    });

    suite.test('我方主將被一擊斬殺（雙方一樣）：只發我方潰散演出、不套攻擊下降', () => {
        const w = world(false, 99, 5, 90000, 0.5, 40);
        w.ctrl.resolveDuelChallenge(Faction.Enemy, true);
        assert.isFalse(w.ctrl.state.isArmyRouted(Faction.Player), '斬殺不標記攻擊下降');
        assert.equals(1, w.presented.length);
        assert.equals(Faction.Player, w.presented[0], '演出為我方潰散');
    });

    suite.test('敵主將敗逃沒逃掉被擒：比照斬殺，只播潰散演出、不套攻擊下降', () => {
        const w = world(false, 95, 20, 900, 0.6);
        assert.equals('player-win', w.ctrl.resolveDuelChallenge(Faction.Player, true));
        assert.isFalse(w.ctrl.state.isArmyRouted(Faction.Enemy));
        assert.equals(1, w.presented.length);
        assert.equals(Faction.Enemy, w.presented[0]);
    });

    suite.test('教學戰：不套任何潰散效果（不標記、不發演出）', () => {
        const w = world(true, 95, 20);
        w.ctrl.resolveDuelChallenge(Faction.Player, true);
        assert.isFalse(w.ctrl.state.isArmyRouted(Faction.Enemy));
        assert.isFalse(w.ctrl.state.isArmyRouted(Faction.Player));
        assert.equals(0, w.presented.length);
    });

    return suite;
}
