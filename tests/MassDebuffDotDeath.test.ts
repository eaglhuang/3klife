/**
 * MassDebuffDotDeath.test.ts — 重現：全體減益持續扣血打死部隊，沒有走陣亡流程
 *
 * 修正前為紅，不要直接併入。
 *
 * 底版 f359fd785a。原因：BattleTileEffectPhase.ts 全體減益（mass-debuff-dot）那段扣血後，沒有把死者放進 killed。
 * 用真的 BattleController 與貂蟬第五招 ult-diao-chan-5；把受害部隊血量設成 1，走完整的我方＋敵方回合。
 * 建議修法：把 `const killed`／`const killedIds` 兩行移到該段之前，扣血後
 *   if (unit.isDead() && !killedIds.has(unit.id)) { killedIds.add(unit.id); killed.push(unit); }
 */
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { BATTLE_FRONT_DEPTH } from '../assets/scripts/battle/BattleTypes';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { SkillSourceType } from '../assets/scripts/shared/SkillRuntimeContract';
import { TestSuite, assert } from './TestRunner';

type Dispatcher = {
    dispatchDirectBattleSkill(skillId: string, sourceType: SkillSourceType, faction: Faction, options?: { ultimateId?: string }): { applied: boolean };
};

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 100000, maxSp: 100, initialSp: 100, str: 90, int: 60, lea: 90,
        skillId: 'zhao-yun-pierce', battlePrimarySkillId: 'zhao-yun-pierce', tacticSlots: [], ultimateSlots: [], rebirthCount: 1,
    });
}

function troop(id: string, faction: Faction, lane: number, depth: number, moveRange: number, type = TroopType.Infantry): TroopUnit {
    const unit = new TroopUnit(id, type, faction, { hp: 100000, attack: 10, defense: 1, moveRange, attackRange: 1 });
    unit.moveTo(lane, depth);
    return unit;
}

function setup(): BattleController {
    services().initialize();
    services().session.setRandomSource(() => 0.99);
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
    return ctrl;
}

/** caster 方施放貂蟬第五招，對方陣營掛上持續扣血 */
function cast(ctrl: BattleController, caster: Faction): void {
    const dispatcher = (ctrl as unknown as { skillDispatcher: Dispatcher }).skillDispatcher;
    assert.isTrue(dispatcher.dispatchDirectBattleSkill('zhao-yun-pierce', SkillSourceType.Ultimate, caster, { ultimateId: 'ult-diao-chan-5' }).applied);
}

function fullTurn(ctrl: BattleController): string {
    let result = ctrl.resolvePlayerTurn();
    if (result === 'ongoing') result = ctrl.resolveEnemyTurn();
    if (result === 'ongoing') result = ctrl.finalizeEnemyTurn();
    return result;
}

/** 放一個血量 1 的敵方部隊，跑一個完整回合讓持續扣血打死它（放在施放之後，不會被定住） */
function killOneByDot(ctrl: BattleController, unit: TroopUnit): void {
    cast(ctrl, Faction.Player);
    ctrl.state.addUnit(unit);
    unit.currentHp = 1;
    fullTurn(ctrl);
    assert.equals(0, unit.currentHp);
}

export function createMassDebuffDotDeathSuite(): TestSuite {
    const suite = new TestSuite('MassDebuffDotDeath (持續扣血打死部隊要走陣亡流程)');

    suite.test('被扣到 0 的部隊移出戰場、格子釋放', () => {
        const ctrl = setup();
        killOneByDot(ctrl, troop('e-dying', Faction.Enemy, 2, 4, 0));
        assert.isTrue(!ctrl.state.units.has('e-dying'), '屍體還在 units');
        assert.equals(null, ctrl.state.getCell(2, 4)?.occupantId ?? null);
    });

    suite.test('死掉的部隊不再前進', () => {
        const ctrl = setup();
        const dying = troop('e-dying', Faction.Enemy, 2, 5, 1);
        killOneByDot(ctrl, dying);
        const depth = dying.depth;
        fullTurn(ctrl);
        assert.equals(depth, dying.depth);
    });

    suite.test('屍體不擋住前面的我方部隊（我方能通過）', () => {
        const ctrl = setup();
        killOneByDot(ctrl, troop('e-dying', Faction.Enemy, 2, 4, 0));
        const mine = troop('p-1', Faction.Player, 2, 3, 1);
        ctrl.state.addUnit(mine);
        for (let i = 0; i < 3; i++) fullTurn(ctrl);
        assert.isTrue(mine.depth > 3, `我方停在 depth ${mine.depth}`);
    });

    suite.test('死掉的工兵不再扣城寨', () => {
        const ctrl = setup();
        const before = ctrl.state.playerFortressHp;
        killOneByDot(ctrl, troop('e-eng', Faction.Enemy, 2, BATTLE_FRONT_DEPTH[Faction.Enemy], 0, TroopType.Engineer));
        assert.equals(before, ctrl.state.playerFortressHp);
    });

    suite.test('城寨剩一點時，死掉的工兵不能讓我方戰敗', () => {
        const ctrl = setup();
        ctrl.state.playerFortressHp = 30;
        cast(ctrl, Faction.Player);
        const eng = troop('e-eng', Faction.Enemy, 2, BATTLE_FRONT_DEPTH[Faction.Enemy], 0, TroopType.Engineer);
        ctrl.state.addUnit(eng);
        eng.currentHp = 1;
        const result = fullTurn(ctrl);
        assert.equals(0, eng.currentHp);
        assert.equals('ongoing', result);
    });

    suite.test('死掉的部隊踩到兵力增益格不會復活', () => {
        const ctrl = setup();
        const dying = troop('e-dying', Faction.Enemy, 2, 5, 1);
        killOneByDot(ctrl, dying);
        ctrl.state.setMassDebuff(Faction.Enemy, null); // 持續扣血結束後（否則同回合又扣回 0）
        ctrl.state.setTileBuff({ lane: 2, depth: dying.depth - 1, stat: 'hp', op: 'mul', factor: 3, rarity: 'normal' } as never);
        fullTurn(ctrl);
        assert.equals(0, dying.currentHp);
    });

    suite.test('出陣主將被扣到 0：移出戰場並判我方戰敗', () => {
        const ctrl = setup();
        ctrl.state.addUnit(troop('e-far', Faction.Enemy, 0, 6, 0));
        assert.equals('ok', ctrl.startGeneralDuel());
        const sortie = ctrl.placeGeneralOnBoard(2, 0)!;
        cast(ctrl, Faction.Enemy);
        sortie.currentHp = 1;
        const result = fullTurn(ctrl);
        assert.equals(0, sortie.currentHp);
        assert.isTrue(!ctrl.state.units.has(sortie.id), `主將部隊還在場上，本回合結果 ${result}`);
        assert.equals('enemy-win', result);
    });

    return suite;
}
