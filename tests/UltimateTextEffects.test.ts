/**
 * UltimateTextEffects — 個人奧義「文字即效果」的最小行為測試（每招一條）。
 * 透過 BattleController 走正式施放流程；敵我部隊直接放到棋盤上。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { OUGI_LITERAL_PARAMS } from '../assets/scripts/battle/runtime/OugiLiteralEffects';
import { ENEMY_MASS_DEBUFF_PARAMS } from '../assets/scripts/battle/shared/EnemyMassDebuff';
import { SELF_BURST_PARAMS } from '../assets/scripts/battle/shared/SelfBurstWindow';
import { teamAuraParamsOf } from '../assets/scripts/battle/shared/TeamAura';
import { TEAM_RECOVER_PARAMS } from '../assets/scripts/battle/shared/TeamRecover';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { OUGI_TEXT_EFFECTS, ougiHintLine } from '../assets/scripts/battle/runtime/OugiTextEffects';
import { executeBattleEnemyDeployPhase } from '../assets/scripts/battle/runtime/phases/BattleEnemyDeployPhase';
import { seedUltimateDataForHeadless } from '../assets/scripts/battle/views/BattleSceneLoader';
import { EVENT_NAMES, Faction, StatusEffect, TerrainType, TroopType } from '../assets/scripts/core/config/Constants';
import { GeneralUnit, type GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { SkillSourceType, type CanonicalUltimateDefinition } from '../assets/scripts/shared/SkillRuntimeContract';

const ULTIMATES = (JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'master', 'ultimate-definitions.json'), 'utf-8')) as { data: CanonicalUltimateDefinition[] }).data;

function general(id: string, faction: Faction, cha: number): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 100000, maxSp: 100, initialSp: 0, str: 90, int: 80, lea: 70, cha,
        skillId: 'none', battlePrimarySkillId: 'none', tacticSlots: [],
    } as unknown as GeneralConfig);
}

function unit(id: string, faction: Faction, lane: number, depth: number, stats: { hp?: number; attack?: number; attackRange?: number } = {}): TroopUnit {
    const u = new TroopUnit(id, TroopType.Infantry, faction, { hp: stats.hp ?? 1000, attack: stats.attack ?? 100, defense: 0, moveRange: 0, attackRange: stats.attackRange ?? 1 });
    u.moveTo(lane, depth);
    return u;
}

function setup(units: TroopUnit[], random = 0.99): BattleController {
    services().initialize();
    services().session.setRandomSource(() => random);
    seedUltimateDataForHeadless(ULTIMATES, {});
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player, 90), general('e', Faction.Enemy, 60));
    ctrl.state.playerGeneral!.currentSp = ctrl.state.playerGeneral!.maxSp;
    for (const u of units) ctrl.state.addUnit(u);
    return ctrl;
}

function cast(ctrl: BattleController, ultimateId: string): boolean {
    const def = ULTIMATES.find((u) => u.id === ultimateId) as CanonicalUltimateDefinition;
    return ctrl.triggerPlayerBattleSkill(def.battleSkillId as string, SkillSourceType.Ultimate, { targetMode: def.targetMode as never, ultimateId });
}

function has(id: string, effect: StatusEffect): boolean {
    return services().buff.hasBuff(id, effect);
}

/** 直接觸發整輪結束的倒數（不跑移動與交戰） */
function endRound(ctrl: BattleController): void {
    (ctrl as unknown as { finalizeRuntimeTurnCycle(): void }).finalizeRuntimeTurnCycle();
}

/** 走正式傷害入口打一下 */
function strike(ctrl: BattleController, target: TroopUnit, damage: number, attacker: TroopUnit): void {
    (ctrl as unknown as { combatResolver: { applyUnitDamage(u: TroopUnit, d: number, f: Faction, o: object): void } }).combatResolver
        .applyUnitDamage(target, damage, attacker.faction, { attackerId: attacker.id, attackerLane: attacker.lane, attackerDepth: attacker.depth, allowDamageLink: true });
}

const P = Faction.Player;
const E = Faction.Enemy;

export function createUltimateTextEffectsSuite(): TestSuite {
    const suite = new TestSuite('UltimateTextEffects (奧義文字即效果)');

    suite.test('呂布天下無雙：只打一個目標，扣最大 HP 80%', () => {
        const a = unit('a', E, 2, 5); const b = unit('b', E, 1, 5, { hp: 500 });
        a.currentHp = 900;
        const ctrl = setup([a, b]);
        assert.isTrue(cast(ctrl, 'ult-lu-bu-5'));
        assert.equals(100, a.currentHp);
        assert.equals(500, b.currentHp);
    });

    suite.test('呂布天下無雙：合計 3 回合，每回合一支；之後不再打', () => {
        const units = [0, 1, 2, 3].map((lane) => unit(`e${lane}`, E, lane, 6, { hp: 10000 }));
        const ctrl = setup(units);
        assert.isTrue(cast(ctrl, 'ult-lu-bu-5'));
        const total = () => units.reduce((sum, u) => sum + u.currentHp, 0);
        const afterCast = total();
        endRound(ctrl);
        const second = total();
        endRound(ctrl);
        const third = total();
        endRound(ctrl);
        assert.isTrue(second < afterCast && third < second);
        assert.equals(third, total());
        assert.equals(0, ctrl.state.ougi.followUps.length);
    });

    suite.test('每招跳一句畫面提示，重複的回合不再跳', () => {
        const ctrl = setup([unit('a', E, 2, 5, { hp: 10000 })]);
        const lines: string[] = [];
        services().event.on(EVENT_NAMES.BattleSkillNotice, (line: string) => { lines.push(line); });
        assert.isTrue(cast(ctrl, 'ult-lu-bu-5'));
        endRound(ctrl);
        endRound(ctrl);
        const hint = services().i18n.t('battle.ougi.hint.ult_lu_bu_5');
        assert.equals(1, lines.filter((line) => line === hint || line.indexOf('天下無雙：') === 0).length);
    });

    suite.test('司馬懿狼顧之相：不直接扣血，之後我方打他 +30%', () => {
        const a = unit('a', E, 2, 5); const me = unit('me', P, 2, 1);
        const ctrl = setup([a, me]);
        assert.isTrue(cast(ctrl, 'ult-sima-yi-1'));
        assert.equals(1000, a.currentHp);
        strike(ctrl, a, 100, me);
        assert.equals(870, a.currentHp);
    });

    suite.test('貂蟬紅顏絕計：最高攻敵軍的 30% 攻擊轉成自身護盾', () => {
        const me = unit('me', P, 2, 1);
        const ctrl = setup([me, unit('a', E, 2, 5, { attack: 200 }), unit('b', E, 1, 5)]);
        assert.isTrue(cast(ctrl, 'ult-diao-chan-4'));
        assert.equals(60, me.shield);
    });

    suite.test('諸葛亮空城退敵：全敵每回合後退 1 格並減速，連 3 回合，不扣血', () => {
        const a = unit('a', E, 2, 2); const b = unit('b', E, 2, 3);
        const ctrl = setup([a, b]);
        assert.isTrue(cast(ctrl, 'ult-zhuge-liang-4'));
        assert.equals(4, b.depth);
        assert.equals(3, a.depth);
        assert.isTrue(has('a', StatusEffect.Slow) && has('b', StatusEffect.Slow));
        assert.equals(1000, a.currentHp);
        const followUp = ctrl.state.ougi.followUps[0];
        assert.equals(2, followUp.turnsLeft);
        followUp.run();
        assert.equals(5, b.depth);
        assert.equals(4, a.depth);
    });

    suite.test('張飛蛇矛裂陣：直線敵軍吃三段傷害，不暈眩', () => {
        const a = unit('a', E, 2, 4, { hp: 100000 });
        const ctrl = setup([unit('me', P, 2, 0), a]);
        let hits = 0;
        services().event.on(EVENT_NAMES.UnitDamaged, () => { hits += 1; });
        assert.isTrue(cast(ctrl, 'ult-zhang-fei-3'));
        assert.isTrue(a.currentHp < 100000);
        assert.isFalse(has('a', StatusEffect.Stun));
        assert.equals(3, hits);
    });

    suite.test('張飛長坂戰神：周圍敵軍持續震盪、遠的不受傷，期間免控', () => {
        const me = unit('me', P, 2, 2); const near = unit('near', E, 2, 3); const far = unit('far', E, 2, 6);
        const ctrl = setup([me, near, far]);
        assert.isTrue(cast(ctrl, 'ult-zhang-fei-5'));
        assert.equals(850, near.currentHp);
        assert.equals(1000, far.currentHp);
        ctrl['skillDispatcher'].buildBattleSkillExecutionContext().applyBuff(me, StatusEffect.Stun, 2);
        assert.isFalse(has('me', StatusEffect.Stun));
        endRound(ctrl);
        assert.equals(700, near.currentHp);
        assert.isTrue(ctrl.state.ougi.shocks.has('me'));
    });

    suite.test('趙雲單騎救主：救兵力低於 70% 的友軍並回滿；沒有傷兵就不生效', () => {
        const hurt = unit('hurt', P, 1, 4);
        const ctrl = setup([hurt, unit('a', E, 2, 6)]);
        assert.isFalse(cast(ctrl, 'ult-zhao-yun-2'));
        hurt.currentHp = 600;
        assert.isTrue(cast(ctrl, 'ult-zhao-yun-2'));
        assert.equals(1000, hurt.currentHp);
        assert.equals(1, hurt.depth);
    });

    suite.test('趙雲單騎救主：連 3 回合護他打不死、每回合逼退敵軍 3 格', () => {
        const hurt = unit('hurt', P, 1, 4); const a = unit('a', E, 2, 1);
        hurt.currentHp = 600;
        const ctrl = setup([hurt, a]);
        assert.isTrue(cast(ctrl, 'ult-zhao-yun-2'));
        assert.equals(4, a.depth);
        for (let round = 1; round < 3; round++) {
            endRound(ctrl);
            assert.isTrue(has('hurt', StatusEffect.Invincible));
        }
        assert.equals(7, a.depth);
        endRound(ctrl);
        assert.isFalse(has('hurt', StatusEffect.Invincible));
        assert.equals(0, ctrl.state.ougi.followUps.length);
    });

    suite.test('孫權制衡吳都：敵方增益轉到我方', () => {
        const me = unit('me', P, 2, 1); const a = unit('a', E, 2, 5);
        const ctrl = setup([me, a]);
        a.shield = 80;
        services().buff.applyBuff('a', StatusEffect.Haste, 2);
        assert.isTrue(cast(ctrl, 'ult-sun-quan-3'));
        assert.equals(80, me.shield);
        assert.equals(0, a.shield);
        assert.isTrue(has('me', StatusEffect.Haste) && !has('a', StatusEffect.Haste));
    });

    suite.test('貂蟬閉月傾城：最近三支定身 2 回合，其餘緩速，全軍落空、易傷 30%、後退，不倒戈', () => {
        const units = [2, 3, 4, 5, 6].map((depth, i) => unit(`e${depth}`, E, i, depth));
        const ctrl = setup(units);
        assert.isTrue(cast(ctrl, 'ult-diao-chan-1'));
        assert.isTrue(['e2', 'e3', 'e4'].every((id) => has(id, StatusEffect.Stun)));
        assert.isTrue(['e5', 'e6'].every((id) => !has(id, StatusEffect.Stun) && has(id, StatusEffect.Slow)));
        assert.isTrue(units.every((u) => u.faction === E && ctrl.state.ougi.charmed.has(u.id) && ctrl.state.ougi.marks.get(u.id)?.bonus === 0.3));
        assert.equals(4, units[0].depth);
        endRound(ctrl);
        assert.equals(6, units[0].depth);
        endRound(ctrl);
        assert.isFalse(has('e2', StatusEffect.Stun));
        endRound(ctrl);
        endRound(ctrl);
        assert.equals(0, ctrl.state.ougi.followUps.length);
    });

    suite.test('貂蟬閉月傾城：不會定住全軍（只有一支時不定身）', () => {
        const ctrl = setup([unit('only', E, 2, 3)]);
        assert.isTrue(cast(ctrl, 'ult-diao-chan-1'));
        assert.isFalse(has('only', StatusEffect.Stun));
    });

    suite.test('曹操天下歸心：擲骰成功者倒向我方，失敗者不動', () => {
        const a = unit('a', E, 2, 5);
        assert.isTrue(cast(setup([a], 0), 'ult-cao-cao-5'));
        assert.equals(P, a.faction);
        const b = unit('b', E, 2, 5);
        assert.isTrue(cast(setup([b], 0.99), 'ult-cao-cao-5'));
        assert.equals(E, b.faction);
    });

    suite.test('曹操天下歸心：成功率最高 30%，魅力相同時 10%', () => {
        const run = (random: number, evenCha: boolean): Faction => {
            const u = unit('a', E, 2, 5);
            const ctrl = setup([u], random);
            if (evenCha) (ctrl.state.playerGeneral as unknown as { cha: number }).cha = ctrl.state.enemyGeneral!.cha;
            cast(ctrl, 'ult-cao-cao-5');
            return u.faction;
        };
        assert.equals(P, run(0.29, false));
        assert.equals(E, run(0.31, false));
        assert.equals(P, run(0.09, true));
        assert.equals(E, run(0.11, true));
    });

    suite.test('司馬懿韜光養晦：隱匿到回合結束，現身回滿 SP', () => {
        const me = unit('me', P, 2, 1);
        const ctrl = setup([me]);
        assert.isTrue(cast(ctrl, 'ult-sima-yi-2'));
        assert.isTrue(ctrl.state.ougi.isStealthedUnit('me'));
        ctrl.state.playerGeneral!.currentSp = 0;
        endRound(ctrl);
        assert.isFalse(ctrl.state.ougi.isStealthedUnit('me'));
        assert.equals(100, ctrl.state.playerGeneral!.currentSp);
    });

    suite.test('司馬懿反間奪心：倒戈 4 回合、周遭士氣 -40', () => {
        const a = unit('a', E, 2, 5);
        const b = unit('b', E, 1, 5, { attack: 10 });
        const far = unit('far', E, 0, 2, { attack: 10 });
        const ctrl = setup([a, b, far]);
        assert.isTrue(cast(ctrl, 'ult-sima-yi-3'));
        assert.equals(P, a.faction);
        assert.equals(-40, b.morale);
        assert.equals(0, far.morale);
        for (let round = 0; round < 3; round++) endRound(ctrl);
        assert.equals(P, a.faction);
        endRound(ctrl);
        assert.equals(E, a.faction);
    });

    suite.test('司馬懿反間奪心：連 4 回合，接連有人倒戈', () => {
        const units = [0, 1, 2, 3, 4].map((lane) => unit(`e${lane}`, E, lane, 6, { attack: 100 + lane }));
        const ctrl = setup(units);
        assert.isTrue(cast(ctrl, 'ult-sima-yi-3'));
        const turned = () => units.filter((u) => u.faction === P).length;
        assert.equals(1, turned());
        endRound(ctrl);
        assert.equals(2, turned());
    });

    suite.test('貂蟬連環離間：兩名敵軍互相分攤傷害', () => {
        const a = unit('a', E, 2, 5); const b = unit('b', E, 1, 5); const me = unit('me', P, 2, 1);
        const ctrl = setup([a, b, me]);
        assert.isTrue(cast(ctrl, 'ult-diao-chan-2'));
        strike(ctrl, a, 100, me);
        assert.equals(950, b.currentHp);
        strike(ctrl, b, 100, me);
        assert.equals(850, a.currentHp);
    });

    suite.test('曹植洛神賦影：自身閃避提升，最近敵軍失去行動 1 回合', () => {
        const ctrl = setup([unit('me', P, 2, 1), unit('near', E, 2, 3), unit('far', E, 2, 6)]);
        assert.isTrue(cast(ctrl, 'ult-cao-zhi-2'));
        assert.isTrue(ctrl.state.ougi.dodge.has('me'));
        assert.isTrue(has('near', StatusEffect.Stun));
        assert.isFalse(has('far', StatusEffect.Stun));
    });

    suite.test('關羽水淹七軍：全場水域 2 回合後復原，非水戰敵軍扣 64%', () => {
        const a = unit('a', E, 2, 5);
        const ctrl = setup([a]);
        assert.isTrue(cast(ctrl, 'ult-guan-yu-3'));
        assert.equals(360, a.currentHp);
        assert.equals(TerrainType.River, ctrl.state.getCell(0, 0)!.terrain);
        endRound(ctrl);
        assert.equals(TerrainType.River, ctrl.state.getCell(0, 0)!.terrain);
        endRound(ctrl);
        assert.equals(TerrainType.Plain, ctrl.state.getCell(0, 0)!.terrain);
    });

    suite.test('孫權江東帝業：我方水域地形防禦加成翻倍，敵方不變', () => {
        const me = unit('me', P, 2, 1); const a = unit('a', E, 2, 5);
        const ctrl = setup([me, a]);
        ctrl.state.getCell(2, 1)!.terrain = TerrainType.River;
        ctrl.state.getCell(2, 5)!.terrain = TerrainType.River;
        assert.isTrue(cast(ctrl, 'ult-sun-quan-5'));
        const resolver = (ctrl as unknown as { combatResolver: { getUnitTerrainDefenseMultiplier(u: TroopUnit): number } }).combatResolver;
        assert.isTrue(Math.abs(resolver.getUnitTerrainDefenseMultiplier(me) - 1.05) < 1e-9);
        assert.equals(1, resolver.getUnitTerrainDefenseMultiplier(a));
    });

    suite.test('孫權江東帝業：敵軍本回合與之後 2 回合每回合最多增援一隊，之後解除', () => {
        const ctrl = setup([unit('me', P, 2, 1)]);
        assert.isTrue(cast(ctrl, 'ult-sun-quan-5'));
        const spawned = (): number => {
            let count = 0;
            executeBattleEnemyDeployPhase({
                state: ctrl.state,
                enemyAi: { decideDeploy: () => [0, 1, 2].map((lane) => ({ lane, type: TroopType.Infantry })) } as never,
                turnManager: { enemyFood: 100 } as never,
                turn: 3,
                difficultyBonus: 0,
                spawnEnemyUnit: () => { count += 1; },
                isCellMovementBlocked: () => false,
            });
            return count;
        };
        for (let turn = 0; turn < 3; turn++) {
            assert.equals(1, spawned());
            endRound(ctrl);
        }
        assert.equals(3, spawned());
    });

    suite.test('敵方放江東帝業：我方之後 3 回合每回合只能派一隊', () => {
        const ctrl = setup([unit('me', P, 2, 1), unit('a', E, 2, 5)]);
        const turnManager = (ctrl as unknown as { turnManager: { canDeployPlayer(): boolean; notePlayerDeployment(): void } }).turnManager;
        ctrl.state.enemyGeneral!.currentSp = ctrl.state.enemyGeneral!.maxSp;
        ctrl['skillDispatcher'].dispatchDirectBattleSkill(
            ULTIMATES.find((u) => u.id === 'ult-sun-quan-5')!.battleSkillId as string, SkillSourceType.Ultimate, E, { ultimateId: 'ult-sun-quan-5' });
        for (let round = 0; round < 3; round++) {
            endRound(ctrl);
            assert.isTrue(turnManager.canDeployPlayer());
            turnManager.notePlayerDeployment();
            assert.isFalse(turnManager.canDeployPlayer());
        }
        endRound(ctrl);
        turnManager.notePlayerDeployment();
        assert.isTrue(turnManager.canDeployPlayer());
    });

    suite.test('周瑜曲有誤周郎顧：敵方下一次群體技能無效，只擋一次', () => {
        const me = unit('me', P, 2, 1);
        const ctrl = setup([me, unit('a', E, 2, 5)]);
        assert.isTrue(cast(ctrl, 'ult-zhou-yu-2'));
        const enemyCast = () => ctrl['skillDispatcher'].dispatchDirectBattleSkill('zhang-fei-roar', SkillSourceType.SeedTactic, E);
        assert.isTrue(enemyCast().applied);
        assert.isFalse(has('me', StatusEffect.Stun));
        enemyCast();
        assert.isTrue(has('me', StatusEffect.Stun));
    });

    suite.test('諸葛亮草船借箭：遠程攻擊被吸收，近戰照打', () => {
        const me = unit('me', P, 2, 1);
        const archer = unit('archer', E, 2, 5, { attackRange: 3 }); const melee = unit('melee', E, 2, 2);
        const ctrl = setup([me, archer, melee]);
        assert.isTrue(cast(ctrl, 'ult-zhuge-liang-2'));
        strike(ctrl, me, 100, archer);
        assert.equals(1000, me.currentHp);
        assert.equals(100, me.shield);
        strike(ctrl, me, 150, melee);
        assert.equals(950, me.currentHp);
    });

    suite.test('諸葛亮草船借箭：遠程部隊射本陣不扣主將血，傷害轉成自軍護盾', () => {
        const archer = unit('archer', E, 2, 0, { attackRange: 3 });
        const me = unit('me', P, 4, 3);
        const ctrl = setup([me, archer]);
        assert.isTrue(cast(ctrl, 'ult-zhuge-liang-2'));
        const hp = ctrl.state.playerGeneral!.currentHp;
        (ctrl as unknown as { combatResolver: { damageEnemyGeneral(u: TroopUnit, s: unknown): void } }).combatResolver.damageEnemyGeneral(archer, services());
        assert.equals(hp, ctrl.state.playerGeneral!.currentHp);
        assert.isTrue(me.shield > 0);
    });

    suite.test('郭嘉鬼謀先機：偷敵主將 20% 精力，我軍連 3 回合疾行', () => {
        const ctrl = setup([unit('me', P, 2, 1), unit('a', E, 2, 5)]);
        const enemy = ctrl.state.enemyGeneral!;
        const mine = ctrl.state.playerGeneral!;
        enemy.vitality = enemy.maxVitality;
        mine.vitality = 70;
        const seen: number[] = [];
        services().event.on(EVENT_NAMES.GeneralVitalityChanged, (d: { faction: Faction; vitality: number }) => { if (d.faction === P) seen.push(d.vitality); });
        const stolen = Math.floor(enemy.maxVitality * 0.2);
        assert.isTrue(cast(ctrl, 'ult-guo-jia-1'));
        assert.equals(enemy.maxVitality - stolen, enemy.vitality);
        // 先拿到偷來的精力，之後才扣本招自身的精力成本
        assert.equals(70 + stolen, seen[0]);
        for (let round = 0; round < 3; round++) {
            assert.isTrue(has('me', StatusEffect.Haste));
            endRound(ctrl);
        }
        assert.isFalse(has('me', StatusEffect.Haste));
    });

    suite.test('郭嘉鬼謀先機：敵方沒精力可偷也照樣給疾行', () => {
        const ctrl = setup([unit('me', P, 2, 1)]);
        ctrl.state.enemyGeneral!.vitality = 0;
        assert.isTrue(cast(ctrl, 'ult-guo-jia-1'));
        assert.isTrue(has('me', StatusEffect.Haste));
    });

    suite.test('諸葛亮錦囊妙計：掛上揭示 2 回合', () => {
        const ctrl = setup([unit('a', E, 2, 5)]);
        assert.isTrue(cast(ctrl, 'ult-zhuge-liang-1'));
        assert.isTrue(ctrl.state.ougi.revealIntent.has(P));
        endRound(ctrl);
        assert.isTrue(ctrl.state.ougi.revealIntent.has(P));
        endRound(ctrl);
        assert.isFalse(ctrl.state.ougi.revealIntent.has(P));
    });

    suite.test('張飛蛇矛裂陣：下回合再刺一次', () => {
        const a = unit('a', E, 2, 4, { hp: 100000 });
        const ctrl = setup([unit('me', P, 2, 0), a]);
        assert.isTrue(cast(ctrl, 'ult-zhang-fei-3'));
        const first = 100000 - a.currentHp;
        endRound(ctrl);
        assert.isTrue(100000 - a.currentHp > first);
        const second = a.currentHp;
        endRound(ctrl);
        assert.equals(second, a.currentHp);
    });

    suite.test('周瑜曲有誤周郎顧／諸葛亮草船借箭：對方全軍連續扣血', () => {
        const a = unit('a', E, 2, 5);
        const ctrl = setup([a]);
        assert.isTrue(cast(ctrl, 'ult-zhou-yu-2'));
        assert.equals(750, a.currentHp);
        endRound(ctrl);
        assert.equals(500, a.currentHp);
        endRound(ctrl);
        assert.equals(500, a.currentHp);
        const b = unit('b', E, 2, 5);
        const boats = setup([b]);
        assert.isTrue(cast(boats, 'ult-zhuge-liang-2'));
        for (let round = 0; round < 5; round++) endRound(boats);
        assert.equals(600, b.currentHp);
    });

    suite.test('司馬懿狼顧之相：本回合與下回合對方只能增援一隊；沒有敵軍也能放', () => {
        const ctrl = setup([unit('me', P, 2, 1)]);
        assert.isTrue(cast(ctrl, 'ult-sima-yi-1'));
        assert.equals(2, ctrl.state.ougi.reinforceLimit.get(E));
        endRound(ctrl);
        assert.isTrue(ctrl.state.ougi.reinforceLimit.has(E));
        endRound(ctrl);
        assert.isFalse(ctrl.state.ougi.reinforceLimit.has(E));
    });

    suite.test('諸葛亮錦囊妙計：連 3 回合除掉最猛的一支，對方士氣下降', () => {
        const units = [0, 1, 2, 3, 4].map((lane) => unit(`e${lane}`, E, lane, 6, { attack: 100 + lane }));
        const ctrl = setup(units);
        assert.isTrue(cast(ctrl, 'ult-zhuge-liang-1'));
        const dead = () => units.filter((u) => u.isDead()).length;
        assert.equals(1, dead());
        assert.isTrue(units[4].isDead());
        assert.equals(-40, units[0].morale);
        assert.equals(0.3, ctrl.state.ougi.marks.get('e0')?.bonus);
        for (let round = 0; round < 3; round++) endRound(ctrl);
        assert.equals(3, dead());
    });

    suite.test('貂蟬紅顏絕計：連 4 回合除掉最猛的一支', () => {
        const units = [0, 1, 2, 3, 4].map((lane) => unit(`e${lane}`, E, lane, 6, { attack: 100 + lane }));
        const ctrl = setup([unit('me', P, 2, 1), ...units]);
        assert.isTrue(cast(ctrl, 'ult-diao-chan-4'));
        for (let round = 0; round < 5; round++) endRound(ctrl);
        assert.equals(4, units.filter((u) => u.isDead()).length);
    });

    suite.test('貂蟬連環離間：接連有人倒戈、對方士氣下降', () => {
        const units = [0, 1, 2, 3, 4].map((lane) => unit(`e${lane}`, E, lane, 6, { attack: 100 + lane }));
        const ctrl = setup(units);
        assert.isTrue(cast(ctrl, 'ult-diao-chan-2'));
        assert.equals(P, units[4].faction);
        assert.equals(-30, units[0].morale);
        endRound(ctrl);
        assert.equals(P, units[4].faction);
        assert.equals(1, units.filter((u) => u.faction === P).length);
        for (let round = 0; round < 5; round++) endRound(ctrl);
        assert.equals(0, units.filter((u) => u.faction === P).length);
    });

    suite.test('曹植洛神賦影：我軍連 3 回合疾行', () => {
        const ctrl = setup([unit('me', P, 2, 1), unit('a', E, 2, 5)]);
        assert.isTrue(cast(ctrl, 'ult-cao-zhi-2'));
        for (let round = 0; round < 3; round++) {
            assert.isTrue(has('me', StatusEffect.Haste));
            endRound(ctrl);
        }
        assert.isFalse(has('me', StatusEffect.Haste));
    });

    for (const [ultimateId, name] of [['ult-sun-quan-3', '孫權制衡吳都'], ['ult-sima-yi-2', '司馬懿韜光養晦']]) {
        suite.test(`${name}：陣亡部隊滿血歸隊，連 2 回合、每回合最多 3 支，主將化身除外`, () => {
            const units = [0, 1, 2, 3, 4].map((lane) => unit(`m${lane}`, P, lane, 1));
            const avatar = unit('player-general-x', P, 0, 0);
            const ctrl = setup([avatar, ...units, unit('a', E, 2, 6)]);
            for (const u of [avatar, ...units]) {
                u.currentHp = 0;
                ctrl.state.removeUnit(u.id);
            }
            const revived: string[] = [];
            services().event.on(EVENT_NAMES.UnitRevived, (d: { unitId: string }) => { revived.push(d.unitId); });
            assert.isTrue(cast(ctrl, ultimateId));
            assert.equals(3, revived.length);
            assert.equals(1000, ctrl.state.units.get('m0')!.currentHp);
            endRound(ctrl);
            assert.equals(5, revived.length);
            assert.isFalse(ctrl.state.units.has('player-general-x'));
        });
    }

    suite.test('二十招都有畫面提示', () => {
        for (const id of Object.keys(OUGI_TEXT_EFFECTS)) assert.isTrue(!!ougiHintLine(id), id);
        assert.equals(20, Object.keys(OUGI_TEXT_EFFECTS).length);
    });

    // ── 2026-12-25 使用者裁定：40 招照文字改 ──
    suite.test('文字沒寫傷害的奧義不附送傷害', () => {
        for (const id of ['ult-cao-cao-1', 'ult-sun-quan-4', 'ult-zhao-yun-4', 'ult-zhang-fei-4', 'ult-cao-zhi-3', 'ult-liu-bei-3']) {
            const foe = unit('e1', E, 2, 3);
            const ctrl = setup([unit('p1', P, 2, 1), foe]);
            assert.isTrue(cast(ctrl, id), id);
            assert.equals(1000, foe.currentHp, id);
        }
    });

    suite.test('六招保留傷害：施放後敵軍有掉血，並補上文字的效果', () => {
        const run = (id: string): { ctrl: BattleController; foe: TroopUnit } => {
            const foe = unit('e1', E, 2, 2, { hp: 1000000 });
            foe.shield = id === 'ult-sima-yi-4' ? 5 : 0;
            const ctrl = setup([unit('p1', P, 2, 1), foe]);
            assert.isTrue(cast(ctrl, id), id);
            assert.isTrue(foe.currentHp < 1000000, `${id} 要有傷害`);
            return { ctrl, foe };
        };
        run('ult-guo-jia-2');
        run('ult-guo-jia-3');
        run('ult-lu-bu-3');
        assert.isTrue(run('ult-guo-jia-5').ctrl.state.ougi.revealIntent.has(P));
        assert.equals(0, run('ult-sima-yi-4').foe.shield);
        assert.isTrue(run('ult-sun-quan-1').ctrl.state.ougi.marks.has('e1'));
    });

    suite.test('出師表·星落：全部敵軍受傷但有上限，敵方沉默 3 回合', () => {
        const foes = [unit('e1', E, 0, 6, { hp: 100 }), unit('e2', E, 4, 4, { hp: 100 })];
        // 我方要不少於敵方，否則會觸發英靈附體再放一次
        const ctrl = setup([unit('p1', P, 2, 1), unit('p2', P, 3, 1), ...foes]);
        seedUltimateDataForHeadless(ULTIMATES, { '5': 700 });
        assert.isTrue(cast(ctrl, 'ult-zhuge-liang-5'));
        for (const f of foes) assert.equals(40, f.currentHp);
        for (let n = 0; n < 3; n++) {
            assert.isTrue(ctrl.state.ougi.silenced.has(E), `第 ${n + 1} 回合`);
            endRound(ctrl);
        }
        assert.isFalse(ctrl.state.ougi.silenced.has(E));
    });

    suite.test('火燒連營：全部敵軍連燒 3 回合，我軍 3 回合不吃火傷', () => {
        const foe = unit('e1', E, 2, 6);
        const ctrl = setup([unit('p1', P, 2, 1), foe]);
        assert.isTrue(cast(ctrl, 'ult-zhuge-liang-3'));
        assert.equals(850, foe.currentHp);
        assert.isTrue(ctrl.state.ougi.fireproof.has(P));
        for (let n = 0; n < 4; n++) endRound(ctrl);
        assert.equals(550, foe.currentHp);
        assert.isFalse(ctrl.state.ougi.fireproof.has(P));
    });

    suite.test('當陽怒吼：只震退並暈眩前方敵軍，遠處的不受影響', () => {
        const near = unit('e1', E, 2, 3);
        const far = unit('e2', E, 5, 6);
        const ctrl = setup([unit('p1', P, 2, 1), near, far]);
        assert.isTrue(cast(ctrl, 'ult-zhang-fei-1'));
        assert.equals(5, near.depth);
        assert.isTrue(has('e1', StatusEffect.Stun));
        assert.isFalse(has('e2', StatusEffect.Stun));
    });

    suite.test('常山之誓：趙雲替部隊分擔四成傷害 4 回合並還給敵軍，自己剩三成生命就停', () => {
        const mine = unit('p1', P, 2, 1);
        const foe = unit('e1', E, 2, 2);
        const ctrl = setup([mine, foe]);
        const general = ctrl.state.playerGeneral!;
        assert.isTrue(cast(ctrl, 'ult-zhao-yun-4'));
        const full = general.currentHp;
        strike(ctrl, mine, 100, foe);
        assert.equals(940, mine.currentHp);
        assert.equals(full - 40, general.currentHp);
        endRound(ctrl);
        assert.equals(960, foe.currentHp, '擋下 40 就還 40');
        endRound(ctrl);
        assert.equals(960, foe.currentHp, '沒再擋就不再還');
        mine.currentHp = 940;
        general.currentHp = Math.ceil(general.maxHp * 0.3);
        strike(ctrl, mine, 100, foe);
        assert.equals(840, mine.currentHp, '生命剩三成就不再分擔');
        for (let n = 0; n < 2; n++) endRound(ctrl);
        assert.isFalse(ctrl.state.ougi.guardians.has(P));
    });

    suite.test('奧義文字：常山之誓不再寫嘲諷，遺計定北不再寫退場', () => {
        const text = (id: string): string => ULTIMATES.find((u) => u.id === id)?.description ?? '';
        assert.isTrue(text('ult-zhao-yun-4').length > 0 && text('ult-zhao-yun-4').indexOf('嘲諷') < 0);
        assert.isTrue(text('ult-guo-jia-4').length > 0 && text('ult-guo-jia-4').indexOf('退場') < 0);
    });

    // ── 2026-12-25 使用者定案：11 招加強、9 招各自不同的新效果 ──
    suite.test('奧義文字的數字與實際參數一致', () => {
        const pct = (v: number): string => `${Math.floor(v * 100 + 1e-6)}%`;
        const has40 = (id: string, ...parts: string[]): void => {
            const text = ULTIMATES.find((u) => u.id === id)?.description ?? '';
            for (const part of parts) assert.isTrue(text.indexOf(part) >= 0, `${id} 文字要有「${part}」：${text}`);
        };
        const L = OUGI_LITERAL_PARAMS;
        for (const id of ['ult-cao-cao-1', 'ult-cao-cao-4', 'ult-zhou-yu-4', 'ult-guan-yu-4', 'ult-sima-yi-5', 'ult-liu-bei-2', 'ult-liu-bei-5']) {
            const p = teamAuraParamsOf(id)!;
            has40(id, `+${pct(p.attackMultiplier - 1)}`, `${p.durationTurns} 回合`);
            if (p.defenseMultiplier > 1) assert.equals(p.attackMultiplier, p.defenseMultiplier, id);
            if (p.damageReduction > 0) has40(id, `減傷 ${pct(p.damageReduction)}`);
        }
        assert.equals(L.marchTurns, teamAuraParamsOf('ult-zhou-yu-4')!.durationTurns);
        has40('ult-liu-bei-5', `傷害 +${pct(L.firstStrikeBonus)}`);
        const burst = SELF_BURST_PARAMS['ult-zhang-fei-2'];
        has40('ult-zhang-fei-2', `攻擊 +${pct(burst.attackMultiplier - 1)}`, `暴擊率 +${pct(burst.critRateBonus)}`, `${burst.durationTurns} 回合`);
        for (const id of ['ult-zhang-fei-1', 'ult-zhang-fei-4']) {
            const p = ENEMY_MASS_DEBUFF_PARAMS[id];
            has40(id, `傷害 +${pct(p.damageTakenMultiplier - 1)}`, `${p.durationTurns} 回合`);
        }
        has40('ult-zhang-fei-4', `攻擊 -${pct(1 - ENEMY_MASS_DEBUFF_PARAMS['ult-zhang-fei-4'].attackMultiplier)}`);
        has40('ult-zhou-yu-1', pct(L.brandPct), `${L.brandTurns} 回合`);
        has40('ult-lu-bu-2', `${L.snipeShots} 箭`);
        const cheer = TEAM_RECOVER_PARAMS['ult-liu-bei-1'];
        has40('ult-liu-bei-1', `回復 ${cheer.moraleRestore}`, `${cheer.cleanseCount} 個`);
        has40('ult-liu-bei-3', `連 ${L.mercyTurns} 回合`, pct(TEAM_RECOVER_PARAMS['ult-liu-bei-3'].healPct), `${L.mercyAttackMult} 倍`, `減傷 ${pct(teamAuraParamsOf('ult-liu-bei-3')!.damageReduction)}`);
        const volley = teamAuraParamsOf('ult-sun-quan-2')!;
        assert.equals(L.volleyTurns, volley.durationTurns);
        has40('ult-sun-quan-2', `連 ${L.volleyTurns} 回合`, `命中 +${pct(volley.accuracyBonus!)}`, `${L.volleyRange} 格內`, `${L.volleyGeneralMult} 倍`);
        const guard = teamAuraParamsOf('ult-sun-quan-4')!;
        has40('ult-sun-quan-4', `連 ${L.shieldTurns} 回合`, pct(TEAM_RECOVER_PARAMS['ult-sun-quan-4'].shieldPct), `${L.shieldBurstRange} 格內`, `${L.shieldBurstFoes} 支`, `${L.shieldBurstMult} 倍`, `反擊率 +${pct(guard.counterRateBonus!)}`, `${guard.durationTurns} 回合`);
        const lure = ENEMY_MASS_DEBUFF_PARAMS['ult-diao-chan-3'];
        has40('ult-diao-chan-3', `命中 -${pct(lure.accuracyPenalty)}`, `暴擊 -${pct(lure.critPenalty)}`, `${lure.durationTurns} 回合`, `連 ${L.lureTurns} 回合`, pct(L.lureChance));
        const gloom = ENEMY_MASS_DEBUFF_PARAMS['ult-diao-chan-5'];
        assert.equals(L.despairTurns, gloom.durationTurns);
        has40('ult-diao-chan-5', `沉默 ${L.silenceTurns} 回合`, `連 ${L.despairTurns} 回合`, pct(gloom.dotPct), pct(L.despairPct));
        const oath = teamAuraParamsOf('ult-zhao-yun-4')!;
        assert.equals(L.guardTurns, oath.durationTurns);
        has40('ult-zhao-yun-4', `防禦 +${pct(oath.defenseMultiplier - 1)}`, `分擔 ${pct(L.guardRatio)}`, `${L.guardReturnFoes} 支`, `${L.guardTurns} 回合`);
        const spirit = teamAuraParamsOf('ult-cao-zhi-3')!;
        has40('ult-cao-zhi-3', `${TEAM_RECOVER_PARAMS['ult-cao-zhi-3'].cleanseCount} 個`, `抗性 +${pct(spirit.debuffResistChance!)}`, `${spirit.durationTurns} 回合`, `${L.recastTurns} 回合`, `${L.recastCount} 次`);
    });

    /** 放一招，跑 rounds 個輪末，回傳敵將掉的血 */
    const generalLoss = (ctrl: BattleController, id: string, rounds: number): number => {
        const foe = ctrl.state.enemyGeneral!;
        const before = foe.currentHp;
        assert.isTrue(cast(ctrl, id), id);
        for (let n = 0; n < rounds; n++) endRound(ctrl);
        return before - foe.currentHp;
    };

    suite.test('當陽怒吼：全體敵軍受到的傷害增加，包含沒被震退的', () => {
        const ctrl = setup([unit('p1', P, 2, 1), unit('e1', E, 2, 3), unit('e2', E, 5, 6)]);
        assert.isTrue(cast(ctrl, 'ult-zhang-fei-1'));
        assert.equals(ENEMY_MASS_DEBUFF_PARAMS['ult-zhang-fei-1'].damageTakenMultiplier, ctrl.state.getMassDebuff(E)?.damageTakenMultiplier);
        assert.equals(null, ctrl.state.getMassDebuff(P));
    });

    suite.test('轅門射戟：連射 3 箭，單支敵軍也吃滿 3 箭', () => {
        const foe = unit('e1', E, 2, 5, { hp: 1000000 });
        const ctrl = setup([unit('p1', P, 2, 1), foe]);
        let hits = 0;
        services().event.on(EVENT_NAMES.UnitDamaged, () => { hits += 1; });
        assert.isTrue(cast(ctrl, 'ult-lu-bu-2'));
        assert.equals(3, hits);
    });

    suite.test('碧眼統軍：盾被打破就炸傷附近敵軍，下回合補回；沒破就不炸', () => {
        const mine = unit('p1', P, 2, 1);
        const near = unit('e1', E, 2, 3, { hp: 10000 });
        const far = unit('e2', E, 4, 7, { hp: 10000 });
        const ctrl = setup([mine, unit('p2', P, 0, 0), near, far]);
        assert.isTrue(cast(ctrl, 'ult-sun-quan-4'));
        assert.equals(200, mine.shield);
        endRound(ctrl);
        assert.equals(10000, near.currentHp, '盾還在');
        mine.shield = 0;
        endRound(ctrl);
        assert.equals(10000 - 700, near.currentHp, '200 × 3.5');
        assert.equals(10000, far.currentHp, '3 格外不受影響');
        assert.equals(200, mine.shield);
        for (let n = 0; n < 3; n++) { mine.shield = 0; endRound(ctrl); }
        assert.equals(0, mine.shield, '5 回合後不再補');
    });

    suite.test('坐斷東南：弓兵 2 格內沒人就射敵將，連 4 回合', () => {
        const archer = new TroopUnit('p1', TroopType.Archer, P, { hp: 1000, attack: 100, defense: 0, moveRange: 0, attackRange: 2 });
        archer.moveTo(2, 0);
        const ctrl = setup([archer, unit('p2', P, 0, 0), unit('e1', E, 2, 7)]);
        assert.equals(200 * 4, generalLoss(ctrl, 'ult-sun-quan-2', 6));
    });

    suite.test('坐斷東南：沒有弓兵與水軍就由主將多射一輪，不落空；2 格內有人就打那一支', () => {
        const empty = setup([unit('p1', P, 2, 0), unit('e1', E, 2, 7)]);
        assert.equals(200 * 4, generalLoss(empty, 'ult-sun-quan-2', 6));
        const foe = unit('e1', E, 2, 2);
        const close = setup([unit('p1', P, 2, 0), foe]);
        assert.equals(0, generalLoss(close, 'ult-sun-quan-2', 0));
        assert.isTrue(foe.currentHp < 1000);
    });

    suite.test('貂影惑心：擲中就打身旁同伴，身旁沒人打自家主將；沒擲中不動', () => {
        const pair = [unit('e1', E, 2, 5, { hp: 10000 }), unit('e2', E, 2, 6, { hp: 10000 })];
        const ctrl = setup([unit('p1', P, 2, 0), unit('p2', P, 0, 0), ...pair], 0.1);
        assert.equals(0, generalLoss(ctrl, 'ult-diao-chan-3', 0));
        assert.equals('9900,9900', pair.map((u) => u.currentHp).join(','));
        const alone = setup([unit('p1', P, 2, 0), unit('e1', E, 2, 6)], 0.1);
        assert.equals(100 * 3, generalLoss(alone, 'ult-diao-chan-3', 5));
        const miss = setup([unit('p1', P, 2, 0), unit('e1', E, 2, 6)], 0.9);
        assert.equals(0, generalLoss(miss, 'ult-diao-chan-3', 5));
    });

    suite.test('傾國斷魂：敵將連 3 回合各損失 8% 生命，之後停止', () => {
        const ctrl = setup([unit('p1', P, 2, 0), unit('e1', E, 2, 6)]);
        assert.equals(Math.floor(ctrl.state.enemyGeneral!.maxHp * 0.08) * 3, generalLoss(ctrl, 'ult-diao-chan-5', 5));
    });

    suite.test('建安風骨：施放當下不放戰法，之後 4 回合每回合 2 次，不扣精力與 SP', () => {
        const ctrl = setup([unit('p1', P, 2, 0), unit('p2', P, 0, 0), unit('e1', E, 2, 6, { hp: 1000000 })]);
        (ctrl.state.playerGeneral as unknown as { skillId: string }).skillId = 'cao-cao-tactics';
        assert.isTrue(cast(ctrl, 'ult-cao-zhi-3'));
        let casts = 0;
        services().event.on(EVENT_NAMES.GeneralSkillEffect, () => { casts += 1; });
        const { vitality } = ctrl.state.playerGeneral!;
        endRound(ctrl);
        assert.equals(2, casts);
        for (let n = 0; n < 5; n++) endRound(ctrl);
        assert.equals(8, casts);
        assert.equals(vitality, ctrl.state.playerGeneral!.vitality);
    });

    suite.test('昭烈仁政：補滿後多的變成攻擊，受傷就先補血，4 回合後收回', () => {
        const full = unit('p1', P, 2, 0);
        const hurt = unit('p2', P, 0, 0);
        hurt.currentHp = 100;
        const ctrl = setup([full, hurt, unit('e1', E, 2, 6)]);
        assert.isTrue(cast(ctrl, 'ult-liu-bei-3'));
        assert.equals('80,0', [full, hurt].map((u) => u.attackBonus).join(','), '多 40% × 2 倍');
        assert.equals(500, hurt.currentHp);
        endRound(ctrl);
        assert.equals(900, hurt.currentHp);
        endRound(ctrl);
        assert.equals(60, hurt.attackBonus, '缺 10% 先補，多 30% × 2 倍');
        endRound(ctrl);
        assert.equals(80, full.attackBonus, '每回合重算、不累加');
        endRound(ctrl);
        assert.equals('0,0', [full, hurt].map((u) => u.attackBonus).join(','));
    });

    suite.test('敵方放同一招，次數與數值跟我方一樣', () => {
        const castAs = (id: string, units: TroopUnit[], prepare?: (c: BattleController) => void): BattleController => {
            const ctrl = setup(units, 0.1);
            prepare?.(ctrl);
            const def = ULTIMATES.find((u) => u.id === id) as CanonicalUltimateDefinition;
            assert.isTrue(ctrl.castBattleSkill(E, { battleSkillId: def.battleSkillId, targetMode: def.targetMode as never, ultimateId: id }, SkillSourceType.Ultimate).applied, id);
            for (let n = 0; n < 8; n++) endRound(ctrl);
            return ctrl;
        };
        const loss = (c: BattleController): number => c.state.playerGeneral!.maxHp - c.state.playerGeneral!.currentHp;
        const board = (): TroopUnit[] => [unit('p1', P, 2, 0), unit('e1', E, 2, 7)];
        assert.equals(200 * 4, loss(castAs('ult-sun-quan-2', board())));
        assert.equals(100 * 3, loss(castAs('ult-diao-chan-3', board())));
        const gloom = castAs('ult-diao-chan-5', board());
        assert.equals(Math.floor(gloom.state.playerGeneral!.maxHp * 0.08) * 3, loss(gloom));
        let casts = 0;
        castAs('ult-cao-zhi-3', [unit('p1', P, 2, 0, { hp: 1000000 }), unit('e1', E, 2, 7), unit('e2', E, 0, 7)], (c) => {
            (c.state.enemyGeneral as unknown as { skillId: string }).skillId = 'cao-cao-tactics';
            services().event.on(EVENT_NAMES.GeneralSkillEffect, () => { casts += 1; });
        });
        assert.equals(1 + 8, casts, '施放 1 次加免費 8 次');
        const mercy = castAs('ult-liu-bei-3', board());
        assert.equals(0, Array.from(mercy.state.units.values()).reduce((n, u) => n + u.attackBonus, 0));
    });

    return suite;
}
