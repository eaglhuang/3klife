// @spec-source → 戰場部署系統.md (doc_spec_0040)、demo_技術架構.md (doc_tech_0015)、戰場適性系統.md (doc_spec_0041)；PROG-2-1429 依建檔紀錄補標出處
import { TroopCounterAnnouncer } from '../../core/systems/TroopCounterScripts';
import { calmAdjustedAura, calmReductionOf, furyModifiersOf } from '../../core/systems/WhiteFactorTraits';
import { critLine, SP_FULL_LINE } from '../../core/systems/NumericalScriptLines';
import { EVENT_NAMES, Faction, GAME_CONFIG, SP_PER_KILL, StatusEffect, TERRAIN_DEFENSE_MOD, TerrainType, Weather } from '../../core/config/Constants';
import { doubleTerrainBonus } from '../shared/OugiState';
import { comboChanceOfLevel } from '../../core/systems/ComboAttackKin';
import { KIN_BATTLE_CONFIG } from '../../core/systems/KinBattleConfig';
import { KIN_LEVEL_RANK, KIN_RESCUE_CHANCE, kinRescueSplit, type KinLevel } from '../../core/systems/KinBattleEffects';
import { services } from '../../core/managers/ServiceLoader';
import type { TroopUnit } from '../../core/models/TroopUnit';
import type { GeneralUnit } from '../../core/models/GeneralUnit';
import { fieldTallySetMods, type TallySetMember } from '../../core/systems/TigerTallySetBonus';
import type { BattleState } from '../models/BattleState';
import { BattleTurnManager } from './BattleTurnManager';
import { resolveBattleTacticBehavior, sceneDefenseMultiplierOf, sceneLadderDefenseBypassOf } from '../shared/BattleTacticBehavior';
import { canTargetUnderStealth, isHiddenOnTile, isRangedAttack } from '../shared/StealthTile';
import { weatherRangedHitDelta, weatherRangedRangeDelta } from '../../core/systems/WeatherTacticRestriction';
import { lastSpurtAdjustedDamage } from '../../core/systems/LastSpurt';
import { battleAptitudeProfileOf, hitRateOf, resolveAptitude, rollHit, type ResolvedAptitude } from '../../core/systems/BattleAptitude';
import { getTerrainTroopEffect, terrainAttackRangeCapOf, terrainEvasionBonusOf } from '../../core/systems/TerrainTroopRules';
import { zoneDefenseMultiplier } from '../shared/FormationZone';
import { clearGeneralSortieBoost } from '../shared/GeneralSortieBoost';
import { massDebuffAccuracyDelta, massDebuffAttackMultiplier, massDebuffCritDelta, massDebuffDamageTakenMultiplier } from '../shared/EnemyMassDebuff';
import { TEAM_AURA_DEBUFF_EFFECTS, applyTeamAuraToDamage, teamAuraAccuracyDelta, teamAuraAttackMultiplier, teamAuraCounterRate, teamAuraDefenseMultiplier, teamAuraVsDebuffedMultiplier } from '../shared/TeamAura';
import { consumeSelfBurstExtraAction, selfBurstAttackMultiplier, selfBurstBlocksEffect, selfBurstCritBonus } from '../shared/SelfBurstWindow';
import {
  extraAttackHitsOf,
  advanceTallyCombo,
  tallyComboDamageMultiplierOf,
  tallyAttackMultiplierOf,
  tallyBackRowDamageMultiplierOf,
  tallyDefenseMultiplierOf,
  tallyRearguardDefenseMultiplierOf,
  tallyDefensePenetrationOf,
  tallyEnemyAuraAttackMultiplierOf,
  tallyEvasionBonusOf,
  tallyEvadeCounterRatioOf,
  tallyPhysicalDamageTakenOf,
  tallyTroopTypeDamageMultiplierOf,
  applyFearCharge,
  tallySplashTargetsOf,
  tallyDamageGuardOf,
  tallyIgniteCellsOf,
  tallyDeathConfusionOf,
} from '../shared/TallyPassive';
import { clearMorale } from '../shared/Morale';
import { critDamageOf, critRateOf, rollCrit } from '../../core/systems/CombatCrit';
import { tacticTriggerRate } from '../../core/systems/TacticTriggerRate';
import { tileStateRuleOf } from '../shared/TileStateRules';
import { BURN_CONFIG } from '../shared/BurnStatus';
import { FIRE_HAZARD_DAMAGE_PER_TURN } from '../skills/SkillEffectFormulas';
import {
  canNavalCombinedAttack,
  hasNavalAptitude,
  hasBattleEffect,
  isFogHitGuaranteed,
  isOrthogonallyAdjacent,
  NAVAL_COMBINED_DAMAGE_RATIO,
} from '../../core/systems/FactorTacticLinkage';

import { settleDeathTriggers } from '../skills/special/SpecialRuleDispatch';
import type { UltimateSpecialRuleDef } from '../../shared/SkillRuntimeContract';
import { counterReflectDamage, evaluateTroopCounter, troopRangeBonus } from '../shared/TroopCounterTactics';
import { duelVictoryCritBonus } from '../shared/DuelVictoryBuff';
import { applyAttackerStatusPenalty } from '../shared/AttackerStatusPenalty';
export interface BattleCombatAction {
  attackerId: string;
  targetId: string | null;
}

export interface BattleCombatResolverContext {
  readonly state: BattleState;
  readonly turnManager?: BattleTurnManager;
  getPlayerGeneralUnitId(): string | null;
  getEnemyGeneralUnitId(): string | null;
  setPlayerGeneralUnitId(unitId: string | null): void;
  setEnemyGeneralUnitId(unitId: string | null): void;
  /** 兩個部隊背後武將的羈絆等級（doc_spec_1358）；沒提供時不觸發合攻與援護 */
  kinLevelBetween?(unitIdA: string, unitIdB: string): KinLevel;
  /** 重算「兄弟齊心」光環旗標（結算每次出手前呼叫，位置與存活可能已變）；沒提供時無光環 */
  refreshKinAura?(): void;
  /** 死亡觸發掛勾 id 對應的 USPECIAL 規則（ULT-10，PROG-2-1979）；沒提供時陣亡只清掛勾不結算 */
  getUltimateSpecialRule?(ultimateId: string): UltimateSpecialRuleDef | null | undefined;
  /** 兵種動態相剋是否啟用（doc_spec_0309 §3，PROG-2-9368）；沒提供時視為關閉。教學戰由呼叫端回 false */
  isTroopCounterTacticsEnabled?(): boolean;
  /** 一支部隊被擊破、移出戰場後呼叫（戰中名聲入帳用，PROG-2-9395） */
  onTroopDefeated?(defeated: { unitId: string; faction: Faction }): void;
}

/** 堅盾（靈感戰法，PROG-2-1600 暫定）：防禦 ×1.2 */
export const FORTIFIED_DEFENSE_MULTIPLIER = 1.2;

/** 部隊打主將的保底傷害：max(1, round(攻擊力 × 保底比例))（總PM 2026-11-16 裁決） */
export function generalMinDamage(effectiveAttack: number): number {
  return Math.max(1, Math.round(Math.max(0, effectiveAttack) * GAME_CONFIG.generalMinDamageRatio));
}

/** 九宮格鄰格偏移（合攻與生死相隨共用）：固定掃描順序 lane 再 depth，同一局重播結果一致（doc_spec_1358 §2.4） */
const NEIGHBOR_OFFSETS_9 = [
  { dl: -1, dd: -1 }, { dl: -1, dd: 0 }, { dl: -1, dd: 1 },
  { dl: 0, dd: -1 }, { dl: 0, dd: 1 },
  { dl: 1, dd: -1 }, { dl: 1, dd: 0 }, { dl: 1, dd: 1 },
];

export class BattleCombatResolver {
  /** 命中判定用亂數；測試可換成固定序列（PROG-2-0080） */
  /** 命中與暴擊的擲骰走戰場種子亂數源（Q25），不用 Math.random */
  public hitRandom: () => number = () => services().session.randomSource();

  private readonly counterAnnouncer = new TroopCounterAnnouncer();

  constructor(private readonly context: BattleCombatResolverContext) {}

  /** 部隊所在格的適性修正：取同陣營主將的兵種 / 地形 / 天氣適性（PROG-2-0071） */
  /** 虎符部隊的攻擊乘數：星級 × 同陣營在場 Set 的攻擊加成（PROG-2-0574）× 被動地形加成（PROG-2-1433）；非虎符單位恆為 1 */
  public getTallyAttackMod(unit: TroopUnit): number {
    // 錦帆恐懼光環（PROG-2-1457）：周圍有帶光環的敵方虎符部隊時，任何部隊（含非虎符）攻擊下降
    // 白色因子（PROG-2-1586 暫定）：主將冷靜減輕恐懼懲罰、暴躁攻擊 +3%/級，對全隊生效
    const genes = this.context.state.getGeneral?.(unit.faction)?.genes;
    const aura = calmAdjustedAura(tallyEnemyAuraAttackMultiplierOf(unit, this.context.state.units.values()), genes)
      * furyModifiersOf(genes).attack;
    if (!unit.tallyId) return aura;
    // 虎符被動攻擊加成（解煩／丹陽／吳國，PROG-2-1433）：依部隊所站地形判定
    const terrain = this.context.state.getCell(unit.lane, unit.depth)?.terrain ?? TerrainType.Plain;
    return unit.tallyStarMultiplier * this.tallySetMods(unit.faction).atkMod * tallyAttackMultiplierOf(unit, terrain) * aura;
  }

  /** 部隊攻擊（物理）傷害的虎符被動乘數：攻方止啼符打後排 × 兵種剋制（白耳、元戎，PROG-2-1457）× 守方藤甲減傷（PROG-2-1437）；普攻、合攻、反擊共用 */
  public getTallyPhysicalDamageMod(attacker: TroopUnit, defender: TroopUnit): number {
    return tallyBackRowDamageMultiplierOf(attacker, defender)
      * tallyTroopTypeDamageMultiplierOf(attacker, defender)
      * tallyPhysicalDamageTakenOf(defender)
      * tallyComboDamageMultiplierOf(attacker, defender);
  }

  private applyTallyPhysicalDamageMod(damage: number, attacker: TroopUnit, defender: TroopUnit): number {
    const mod = this.getTallyPhysicalDamageMod(attacker, defender);
    return mod === 1 ? damage : Math.max(1, Math.floor(damage * mod));
  }

  /** 虎符部隊的防禦乘數：星級 × 同陣營在場 Set 的防禦加成（PROG-2-0574）× 被動防禦乘數（虎痴符，PROG-2-1444）；非虎符單位恆為 1 */
  public getTallyDefenseMod(unit: TroopUnit): number {
    // 暴躁（PROG-2-1586 暫定）：防禦 −3%/級，對全隊生效
    const furyBase = furyModifiersOf(this.context.state.getGeneral?.(unit.faction)?.genes).defense;
    const fury = furyBase * sceneDefenseMultiplierOf(unit, this.context.state)
      * (services().buff.hasBuff(unit.id, StatusEffect.Fortified) ? FORTIFIED_DEFENSE_MULTIPLIER : 1);
    if (!unit.tallyId) return fury;
    return fury * unit.tallyStarMultiplier * this.tallySetMods(unit.faction).defMod * tallyDefenseMultiplierOf(unit)
      * tallyRearguardDefenseMultiplierOf(unit, this.context.state.units.values());
  }

  private tallySetMods(faction: Faction): { atkMod: number; defMod: number } {
    const members: TallySetMember[] = [];
    for (const unit of this.context.state.units.values()) {
      if (unit.faction !== faction) continue;
      members.push({ templateId: unit.tallyTemplateId, alive: unit.currentHp > 0 });
    }
    return fieldTallySetMods(members);
  }

  public getUnitAptitude(unit: TroopUnit): ResolvedAptitude {
    const state = this.context.state;
    const cell = state.getCell(unit.lane, unit.depth);
    const terrain = cell?.terrain ?? TerrainType.Plain;
    const aptitude = resolveAptitude(battleAptitudeProfileOf(state.getGeneral(unit.faction)), {
      troopType: unit.type,
      terrain,
      weather: state.weather,
    });
    return this.isRiverPlainBoosted(unit.faction, terrain) ? doubleTerrainBonus(aptitude) : aptitude;
  }

  /** 江東帝業：該陣營站在水域／平原時加成翻倍 */
  private isRiverPlainBoosted(faction: Faction, terrain: TerrainType): boolean {
    return (terrain === TerrainType.River || terrain === TerrainType.Plain) && !!this.context.state.ougi?.riverPlainBoost.has(faction);
  }

  /** 兵種 × 地形防禦倍率（步兵山地 +30%，PROG-2-0200）；沒有規則時為 1 */
  /** 站位防禦倍率 = 地形兵種加成 × 持續防禦區倍率（PROG-2-0760） */
  public getUnitTerrainDefenseMultiplier(unit: TroopUnit): number {
    const cell = this.context.state.getCell(unit.lane, unit.depth);
    const terrain = cell?.terrain ?? TerrainType.Plain;
    const zone = zoneDefenseMultiplier(this.context.state.getFormationZone(unit.lane, unit.depth), unit.faction);
    // 江東帝業：地形本身的防禦加成（水域 +5%）也翻倍
    const boost = this.isRiverPlainBoosted(unit.faction, terrain) ? 1 + TERRAIN_DEFENSE_MOD[terrain] : 1;
    return (1 + getTerrainTroopEffect(unit.type, terrain).defenseMult) * zone * boost;
  }

  /** 移動格數修正 = 適性等級修正 + 兵種 × 地形固定效果（PROG-2-0089） */
  public getUnitMoveDelta(unit: TroopUnit): number {
    const cell = this.context.state.getCell(unit.lane, unit.depth);
    const terrain = cell?.terrain ?? TerrainType.Plain;
    const troopMove = getTerrainTroopEffect(unit.type, terrain).moveDelta;
    return this.getUnitAptitude(unit).moveDelta + (troopMove > 0 && this.isRiverPlainBoosted(unit.faction, terrain) ? troopMove * 2 : troopMove);
  }

  /** 移動力直接設值（水域 D「移動力歸 1」，PROG-2-0786）；null 表示用加減修正 */
  public getUnitMoveSetTo(unit: TroopUnit): number | null {
    return this.getUnitAptitude(unit).moveSetTo;
  }

  public getFactionUnits(faction: Faction): TroopUnit[] {
    const result: TroopUnit[] = [];
    this.context.state.units.forEach((unit) => {
      if (unit.faction === faction) {
        result.push(unit);
      }
    });
    return result;
  }

  public isCellMovementBlocked(lane: number, depth: number): boolean {
    return tileStateRuleOf(this.context.state.getTileEffect(lane, depth)).blocksOnEnter;
  }

  public isGeneralUnit(unitId: string): boolean {
    return unitId === this.context.getPlayerGeneralUnitId() || unitId === this.context.getEnemyGeneralUnitId();
  }

  public buildAttackAction(
    unit: TroopUnit,
    options: { ignoreDeadOccupants?: boolean } = {},
  ): BattleCombatAction | null {
    const target = this.findCombatTarget(unit, options);
    if (target) {
      return { attackerId: unit.id, targetId: target.id };
    }
    if (this.canAttackGeneral(unit)) {
      return { attackerId: unit.id, targetId: null };
    }
    return null;
  }

  public damageEnemyGeneral(attacker: TroopUnit, svc: ReturnType<typeof services>): void {
    const tacticBehavior = resolveBattleTacticBehavior(this.context.state.battleTactic);
    const enemyFaction = attacker.faction === Faction.Player ? Faction.Enemy : Faction.Player;
    const general = this.context.state.getGeneral(enemyFaction);
    if (!general || general.isDead()) return;
    // 單挑敗逃當回合不可被攻擊（PROG-2-9386）：不扣血、不發事件
    if (this.isGeneralFleeImmune(enemyFaction)) return;

    // 武將可以閃躲兵硬攻擊（對應 E-14 閃躲機率）
    const wasDodged = svc.formula.rollDodge(general.luk);
    if (wasDodged) {
      svc.event.emit(EVENT_NAMES.GeneralDamaged, {
        faction: enemyFaction,
        hp: general.currentHp,
        damage: 0,
        attackerId: attacker.id,
        wasDodged: true,
        isCrit: false,
      });
      return;
    }

    let rawDamage: number;
    let isCrit = false;
    if (GAME_CONFIG.generalDamageUsesUnitPipeline) {
      ({ damage: rawDamage, isCrit } = this.generalPipelineDamage(attacker, general, enemyFaction, svc));
      // 保底：扣完主將防禦後至少打出攻擊力的一定比例，避免被削弱的部隊每回合只打 1 點、戰鬥拖不完
      rawDamage = Math.max(rawDamage, generalMinDamage(attacker.getEffectiveAttack()));
    } else {
      // 舊行為：直接以攻擊力扣血，不受防禦與地形影響（設定關閉時保留對照用）
      const damageAdjustment = tacticBehavior.resolveDamageAdjustment({
        kind: 'general',
        attacker,
        baseDamage: attacker.getEffectiveAttack(),
        state: this.context.state,
      });
      rawDamage = damageAdjustment.damage;
      const actionReset = this.context.state.getActionReset(attacker.id);
      if (actionReset?.firstHitPending) {
        rawDamage = Math.max(1, Math.floor(rawDamage * actionReset.firstHitMultiplier));
      }
      rawDamage = applyAttackerStatusPenalty(svc.buff, attacker.id, rawDamage);
    }
    // 主將 HP 以整數結算（HUD 不顯示小數）；命中至少 1 點，閃避已在上方提前返回
    const damage = Math.max(1, Math.round(rawDamage));
    // 草船借箭：遠程部隊射本陣的傷害也吸收，轉成自軍護盾
    if (isRangedAttack(attacker.attackRange) && this.context.state.ougi?.absorbRanged.has(enemyFaction)) {
      const receiver = this.absorbShieldReceiver(enemyFaction);
      if (receiver) this.grantAbsorbShield(receiver, damage, svc);
      return;
    }
    general.takeDamage(damage);
    this.grantSp(attacker.faction, GAME_CONFIG.spPerDamagingHit, svc);
    svc.event.emit(EVENT_NAMES.GeneralDamaged, {
      faction: enemyFaction,
      hp: general.currentHp,
      damage,
      attackerId: attacker.id,
      wasDodged: false,
      isCrit,
    });
  }

  /**
   * 部隊打主將的傷害管線（PROG-2-9304）：與 resolveHit 同一套攻方乘數與結算順序。
   * 差異：主將沒有兵種，兵種剋制不套（中立）；主將沒有兵種適性，防守方適性為中立；
   * 防禦來自統率（GeneralUnit 無防禦欄位）；無盾牆、無虎符被動（主將不是部隊）。
   * 回傳未取整的傷害，由呼叫端取整。
   */
  private generalPipelineDamage(
    attacker: TroopUnit,
    general: GeneralUnit,
    enemyFaction: Faction,
    svc: ReturnType<typeof services>,
  ): { damage: number; isCrit: boolean } {
    const tacticBehavior = resolveBattleTacticBehavior(this.context.state.battleTactic);
    const attackerGeneral = this.context.state.getGeneral(attacker.faction);
    const attackerBurst = this.context.state.getSelfBurst(attacker.faction);
    const aCell = this.context.state.getCell(attacker.lane, attacker.depth);
    // 主將站位地形：化身單位在場上取其格，不在場上視為平原
    const generalUnitId = enemyFaction === Faction.Player
      ? this.context.getPlayerGeneralUnitId()
      : this.context.getEnemyGeneralUnitId();
    const generalUnit = generalUnitId ? this.context.state.units.get(generalUnitId) : undefined;
    const generalTerrain = (generalUnit ? this.context.state.getCell(generalUnit.lane, generalUnit.depth)?.terrain : undefined)
      ?? TerrainType.Plain;
    const preferredBonus = general.preferredTerrain === generalTerrain ? general.terrainDefenseBonus : 0;

    // 攻方乘數同 resolveHit；generalDamageMultiplier 乘在攻方、扣防禦之前
    let damage = svc.formula.calculateDamage({
      attackerAttack: attacker.getEffectiveAttack() * this.getTallyAttackMod(attacker) * selfBurstAttackMultiplier(attackerBurst)
        * teamAuraAttackMultiplier(this.context.state.getTeamAura(attacker.faction))
        * massDebuffAttackMultiplier(this.context.state.getMassDebuff(attacker.faction))
        * GAME_CONFIG.generalDamageMultiplier,
      defenderDefense: general.lea * GAME_CONFIG.generalDefensePerLea,
      // 主將無兵種：defenderType 取攻方同型，剋制查表必不命中，等同不套剋制
      attackerType: attacker.type,
      defenderType: attacker.type,
      attackerTerrain: aCell?.terrain ?? TerrainType.Plain,
      defenderTerrain: generalTerrain,
      defenseBonus: preferredBonus,
      attackBonus: attackerGeneral?.attackBonus,
      attackerAptitudeMultiplier: this.getUnitAptitude(attacker).attackMultiplier,
    });

    const damageAdjustment = tacticBehavior.resolveDamageAdjustment({
      kind: 'general',
      attacker,
      baseDamage: damage,
      state: this.context.state,
    });
    damage = damageAdjustment.damage;
    // 殘局倍率（破釜沉舟）與部隊路徑相同
    if (this.context.state.lastSpurtMode && attackerGeneral) {
      damage = lastSpurtAdjustedDamage(damage, attackerGeneral.str, 1, this.context.state.isStaminaExhausted(attacker.faction));
    }
    const actionReset = this.context.state.getActionReset(attacker.id);
    if (actionReset?.firstHitPending) {
      damage = Math.max(1, Math.floor(damage * actionReset.firstHitMultiplier));
    }
    damage = applyAttackerStatusPenalty(svc.buff, attacker.id, damage);

    // 暴擊：與部隊路徑同一組暴擊率與倍率，擲骰走戰場亂數源
    const critRate = critRateOf((tacticBehavior.getCritBonus?.(attacker, this.context.state) ?? 0) + selfBurstCritBonus(attackerBurst)
      + massDebuffCritDelta(this.context.state.getMassDebuff(attacker.faction))
      // 單挑勝方全軍暴擊加成（doc_spec_0314 §4.1，PROG-2-9369）
      + duelVictoryCritBonus(this.context.state.getDuelVictoryBuff?.(attacker.faction))
      // 戰中升階「天下無雙」全軍暴擊加成（doc_spec_0309 §4.2，PROG-2-9394）
      + (this.context.state.ascensionCritBonus?.get(attacker.faction) ?? 0)
      // 兄弟齊心光環暴擊加成（doc_spec_1358 §2.2 ②）：同名只算一次，不隨兄弟人數增加
      + (attacker.kinAura ? KIN_BATTLE_CONFIG.aura.critBonus : 0));
    let isCrit = false;
    if (rollCrit(critRate, this.hitRandom)) {
      damage = critDamageOf(damage);
      isCrit = true;
    }
    const generalDebuffed = generalUnitId !== null && TEAM_AURA_DEBUFF_EFFECTS.some((effect) => svc.buff.hasBuff(generalUnitId, effect));
    damage = Math.floor(damage * teamAuraVsDebuffedMultiplier(this.context.state.getTeamAura(attacker.faction), generalDebuffed));
    damage = Math.floor(damage * massDebuffDamageTakenMultiplier(this.context.state.getMassDebuff(enemyFaction)));
    damage = Math.max(1, applyTeamAuraToDamage(this.context.state.getTeamAura(enemyFaction), damage, 0).hpDamage);
    if (isCrit && attackerGeneral) svc.event.emit(EVENT_NAMES.BattleSkillNotice, critLine(attackerGeneral.name, damage));
    return { damage, isCrit };
  }

  public resolveCombat(attacker: TroopUnit, defender: TroopUnit, svc: ReturnType<typeof services>): void {
    // 結姻連射（PROG-2-0775）：攻擊次數 = 1 + 額外次數；每一下都是完整的命中、傷害、反擊解算
    const hits = 1 + extraAttackHitsOf(attacker, this.isAdjacentToMaleGeneral(attacker));
    // 恐懼衝鋒（鐵騎，PROG-2-1514）：每次發動攻擊時周圍敵軍士氣扣減
    applyFearCharge(attacker, this.context.state.units.values(), (u) => 1 - calmReductionOf(this.context.state.getGeneral?.(u.faction)?.genes));
    // 工甲連弩（PROG-2-1581）：連續攻擊同一目標累積連擊層數
    advanceTallyCombo(attacker, defender);
    for (let hit = 0; hit < hits; hit += 1) {
      if (attacker.isDead() || defender.isDead()) return;
      this.resolveHit(attacker, defender, svc);
    }
  }

  /** 攻擊方的主將是男性，且部隊站在主將所在排的前一排（武將不在格子上，只看排位） */
  private isAdjacentToMaleGeneral(unit: TroopUnit): boolean {
    const general = this.context.state.getGeneral(unit.faction);
    if (general?.gender !== '男') return false;
    const generalDepth = unit.faction === Faction.Player ? GAME_CONFIG.GRID_DEPTH : -1;
    return Math.abs(generalDepth - unit.depth) === 1;
  }

  /**
   * 槍兵攔截（使用者 12/26 改裁拿掉，現由 pikeInterceptRange 0 關閉，正式戰鬥不會走到）：騎兵停在槍兵攔截範圍內時挨一次普通攻擊，傷害、命中照一般規則。
   * arrived＝這回合剛被攔下，才播演出和戰報；原地續挨打不重複播。
   */
  public resolvePikeIntercept(pike: TroopUnit, cavalry: TroopUnit, arrived: boolean, svc: ReturnType<typeof services>): void {
    if (arrived) {
      svc.event.emit(EVENT_NAMES.TroopCounterTriggered, { mechanic: 'PIKE_INTERCEPT', attackerId: cavalry.id, defenderId: pike.id });
      svc.event.emit(EVENT_NAMES.TroopCounterLine, '【攔截】槍兵舉槍，騎兵被迫停下！');
    }
    this.resolveHit(pike, cavalry, svc);
    // 不在戰鬥階段，沒有人代收陣亡：自己讓倒下的一方離場（主將不攔人也不被攔）
    if (cavalry.isDead()) this.onUnitKilled(cavalry, pike, svc);
    if (pike.isDead()) this.onUnitKilled(pike, cavalry, svc);
  }

  /** 奧義追加的普攻：規則同一般互打；不在戰鬥階段，沒有人代收陣亡，打完自己收尾（含主將判定） */
  public resolveExtraAttack(attacker: TroopUnit, defender: TroopUnit, svc: ReturnType<typeof services>): void {
    this.resolveCombat(attacker, defender, svc);
    for (const [unit, killer] of [[defender, attacker], [attacker, defender]] as const) {
      // 反擊、濺射可能已經收過，離場的不再收一次
      if (!unit.isDead() || !this.context.state.units.has(unit.id)) continue;
      if (unit.id === this.context.getPlayerGeneralUnitId()) this.onGeneralUnitKilled(Faction.Player, svc);
      else if (unit.id === this.context.getEnemyGeneralUnitId()) this.onGeneralUnitKilled(Faction.Enemy, svc);
      this.onUnitKilled(unit, killer, svc);
    }
  }

  private resolveHit(attacker: TroopUnit, defender: TroopUnit, svc: ReturnType<typeof services>): void {
    this.context.refreshKinAura?.();
    const tacticBehavior = resolveBattleTacticBehavior(this.context.state.battleTactic);
    const attackerGeneral = this.context.state.getGeneral(attacker.faction);
    const aCell = this.context.state.getCell(attacker.lane, attacker.depth);
    const dCell = this.context.state.getCell(defender.lane, defender.depth);

    // 適性命中：命中率 < 100% 時擲骰，落空就不造成傷害、也不觸發反擊（PROG-2-0080）
    // 隱蔽（弓兵林地 +20%，PROG-2-0201）：防守方的隱蔽讓攻擊方命中率 −隱蔽值，仍受命中下限約束
    const defenderCell = this.context.state.getCell(defender.lane, defender.depth);
    const defenderStealth = getTerrainTroopEffect(defender.type, defenderCell?.terrain ?? TerrainType.Plain).stealthBonus;
    // 場景命中加成（夜襲 -25%，SCN-06）：加在適性與隱蔽之後
    const sceneAccuracy = tacticBehavior.getAccuracyDelta?.(attacker, this.context.state) ?? 0;
    // 林地 S 迴避 +30%（PROG-2-0788）：防守方在林地且林地適性 S 時，攻擊方命中率再 −30%
    const defenderEvasion = terrainEvasionBonusOf(defenderCell?.terrain ?? TerrainType.Plain, this.getUnitAptitude(defender).terrain);
    // 常山女迴避（PROG-2-1457）：防守方虎符迴避加成再降低命中率
    // 天氣強約束（PROG-2-1460）：遠程攻擊命中雨 -20%／霧 -30%／夜 -25%；夜襲場景已有全局 -25%，夜戰不再疊加（暫定）
    const weatherAccuracy = this.getWeatherRangedHitDelta(attacker);
    const attackerAccuracy = this.getUnitAptitude(attacker).accuracyDelta - defenderStealth - defenderEvasion - tallyEvasionBonusOf(defender) + sceneAccuracy + weatherAccuracy
      // 全隊增益條件型命中（孫權坐斷東南，SYS-SKILL-ULT-0002）
      + teamAuraAccuracyDelta(this.context.state.getTeamAura(attacker.faction), attacker.type)
      // 敵方全體減益命中下降（貂蟬貂影惑心，SYS-SKILL-ULT-0004）
      + massDebuffAccuracyDelta(this.context.state.getMassDebuff(attacker.faction));
    // 魅惑（貂蟬閉月傾城）：有機率下不了手
    const ougi = this.context.state.ougi;
    if (ougi?.charmed.has(attacker.id) && this.hitRandom() < ougi.charmMissChance) {
      svc.event.emit(EVENT_NAMES.UnitAttackMissed, { attackerId: attacker.id, targetId: defender.id, hitRate: 1 - ougi.charmMissChance });
      return;
    }
    // 洛神賦影：閃避提升
    const ougiDodge = ougi?.dodge.has(defender.id) ? ougi.dodgeBonus : 0;
    // 大霧免疫（PROG-2-0584）：大霧天氣下攻擊方有此效果時命中必中，略過擲骰
    const fogGuaranteed = isFogHitGuaranteed(this.context.state.weather, attacker.factorEffects);
    if (!fogGuaranteed && !rollHit(attackerAccuracy - ougiDodge, this.hitRandom)) {
      svc.event.emit(EVENT_NAMES.UnitAttackMissed, {
        attackerId: attacker.id,
        targetId: defender.id,
        hitRate: hitRateOf(attackerAccuracy - ougiDodge),
      });
      this.tryTallyEvadeCounter(defender, attacker, svc);
      return;
    }


    // 盾牆：防禦力加倍
    const effectiveDef = defender.getEffectiveDefense() * (defender.isShieldWallActive ? 2 : 1) * this.getUnitTerrainDefenseMultiplier(defender) * this.getTallyDefenseMod(defender) * (1 - tallyDefensePenetrationOf(attacker))
      // 雲梯（攻城戰，PROG-2-1597）：我方步兵攀城，抵銷城牆地利
      * sceneLadderDefenseBypassOf(attacker, defender, this.context.state)
      // 全隊增益 aura 防禦倍率（SYS-SKILL-ULT-0002）
      * teamAuraDefenseMultiplier(this.context.state.getTeamAura(defender.faction));

    const attackerBurst = this.context.state.getSelfBurst(attacker.faction);
    let damage = svc.formula.calculateDamage({
      attackerAttack: attacker.getEffectiveAttack() * this.getTallyAttackMod(attacker) * selfBurstAttackMultiplier(attackerBurst)
        * teamAuraAttackMultiplier(this.context.state.getTeamAura(attacker.faction))
        * massDebuffAttackMultiplier(this.context.state.getMassDebuff(attacker.faction)),
      defenderDefense: effectiveDef,
      attackerType: attacker.type,
      defenderType: defender.type,
      attackerTerrain: aCell?.terrain ?? TerrainType.Plain,
      defenderTerrain: dCell?.terrain ?? TerrainType.Plain,
      attackBonus: attackerGeneral?.attackBonus,
      attackerAptitudeMultiplier: this.getUnitAptitude(attacker).attackMultiplier,
      defenderAptitudeMultiplier: this.getUnitAptitude(defender).defenseMultiplier,
    });

    const damageAdjustment = tacticBehavior.resolveDamageAdjustment({
      kind: 'unit',
      attacker,
      baseDamage: damage,
      state: this.context.state,
    });
    damage = this.applyTallyPhysicalDamageMod(damageAdjustment.damage, attacker, defender);
    // 破釜沉舟（FORM-06，PROG-2-1992）：殘局後普攻傷害 × √(STR/500)（STR 軟上限折半）
    if (this.context.state.lastSpurtMode && attackerGeneral) {
      damage = lastSpurtAdjustedDamage(damage, attackerGeneral.str, 1, this.context.state.isStaminaExhausted(attacker.faction));
    }
    const actionReset = this.context.state.getActionReset(attacker.id);
    if (actionReset?.firstHitPending) {
      damage = Math.max(1, Math.floor(damage * actionReset.firstHitMultiplier));
    }
    damage = applyAttackerStatusPenalty(svc.buff, attacker.id, damage);

    // 兵種動態相剋（doc_spec_0309 §3，PROG-2-9368）：疊在五角剋制之上；同路才算正面，本回合有移動才算衝鋒
    const counter = this.context.isTroopCounterTacticsEnabled?.()
      ? evaluateTroopCounter({
        attackerTroop: attacker.type,
        defenderTroop: defender.type,
        attackerTerrain: aCell?.terrain ?? TerrainType.Plain,
        isCharge: attacker.chargeCells > 0,
        frontal: attacker.lane === defender.lane,
        defenderShielded: defender.isShieldWallActive,
      })
      : null;
    // 剋制戰鬥句（兵種 §G，PROG-2-1772）：命中才算，同一場每組一次。
    // 這一擊已觸發兵種動態相剋時改由相剋自己的句子說明，兩句同時出現會互相矛盾（PROG-2-9375）
    if (!counter?.mechanic) {
      const counterLine = this.counterAnnouncer.take(attacker.type, defender.type);
      if (counterLine) svc.event.emit(EVENT_NAMES.TroopCounterLine, counterLine);
    }
    const emitCounterHighlight = (): void => {
      if (counter?.mechanic) svc.event.emit(EVENT_NAMES.TroopCounterTriggered, { mechanic: counter.mechanic, attackerId: attacker.id, defenderId: defender.id });
    };
    if (counter?.mechanic === 'JUMA_PIKE_WALL') {
      emitCounterHighlight();
      // 拒馬槍陣：這一擊打不進去，騎兵反受傷害並停滯。狀態在回合結尾遞減，所以多給 1 才會擋到下一回合
      const reflect = Math.max(1, counterReflectDamage(damage, counter));
      svc.event.emit(EVENT_NAMES.TroopCounterLine, `【拒馬槍陣】騎兵衝鋒被槍陣擋下，反受 ${reflect} 傷害，停滯 ${counter.attackerStalledTurns} 回合`);
      svc.buff.applyBuff(attacker.id, StatusEffect.Rooted, counter.attackerStalledTurns + 1);
      this.applyUnitDamage(attacker, reflect, defender.faction, {
        attackerId: defender.id,
        attackerLane: defender.lane,
        attackerDepth: defender.depth,
        damageSource: 'troop-counter',
        allowDamageLink: false,
      });
      return;
    }
    if (counter?.mechanic) damage = Math.max(1, Math.floor(damage * counter.damagePct / 100));

    // 暴擊（SCN-06）：基礎 5% + 場景加成，暴擊時傷害 ×1.5；擲骰走戰場亂數源
    const critRate = critRateOf((tacticBehavior.getCritBonus?.(attacker, this.context.state) ?? 0) + selfBurstCritBonus(attackerBurst)
      + massDebuffCritDelta(this.context.state.getMassDebuff(attacker.faction))
      // 單挑勝方全軍暴擊加成（doc_spec_0314 §4.1，PROG-2-9369）
      + duelVictoryCritBonus(this.context.state.getDuelVictoryBuff?.(attacker.faction))
      // 戰中升階「天下無雙」全軍暴擊加成（doc_spec_0309 §4.2，PROG-2-9394）
      + (this.context.state.ascensionCritBonus?.get(attacker.faction) ?? 0)
      // 兄弟齊心光環暴擊加成（doc_spec_1358 §2.2 ②）：同名只算一次，不隨兄弟人數增加
      + (attacker.kinAura ? KIN_BATTLE_CONFIG.aura.critBonus : 0));
    let isCrit = false;
    if (counter?.forceCrit || rollCrit(critRate, this.hitRandom)) {
      damage = critDamageOf(damage);
      isCrit = true;
    }
    // 全隊增益條件型增傷（郭嘉十勝定論，SYS-SKILL-ULT-0002）：目標身上有負面狀態才生效
    const defenderDebuffed = TEAM_AURA_DEBUFF_EFFECTS.some((effect) => svc.buff.hasBuff(defender.id, effect));
    damage = Math.floor(damage * teamAuraVsDebuffedMultiplier(this.context.state.getTeamAura(attacker.faction), defenderDebuffed));
    // 敵方全體減益易傷（郭嘉奉孝天機崩解，SYS-SKILL-ULT-0004）
    damage = Math.floor(damage * massDebuffDamageTakenMultiplier(this.context.state.getMassDebuff(defender.faction)));
    // 全隊增益減傷（SYS-SKILL-ULT-0002）：護盾尚未接，先只套減傷
    damage = Math.max(1, applyTeamAuraToDamage(this.context.state.getTeamAura(defender.faction), damage, 0).hpDamage);
    // 數值系統 §G-1 暴擊句（PROG-2-1782）：傷害用最終結算值
    const critGeneral = isCrit ? this.context.state.getGeneral(attacker.faction) : null;
    if (critGeneral) svc.event.emit(EVENT_NAMES.BattleSkillNotice, critLine(critGeneral.name, damage));

    this.applyUnitDamage(defender, damage, attacker.faction, {
      attackerId: attacker.id,
      attackerLane: attacker.lane,
      attackerDepth: attacker.depth,
      damageSource: damageAdjustment.damageSource,
      allowDamageLink: true,
      isCrit,
    });
    if (counter?.mechanic === 'DEEP_RAID') {
      svc.event.emit(EVENT_NAMES.TroopCounterLine, `【縱深突襲】騎兵衝散弓兵，造成 ${damage} 傷害，弓兵下回合無法射擊`);
      // 狀態在整輪結尾遞減：我方先動，所以敵弓的「下回合」就是同一輪稍後；敵騎打我方弓兵則要撐到下一輪
      if (!defender.isDead()) svc.buff.applyBuff(defender.id, StatusEffect.NoShoot, counter.defenderNoShootTurns + (attacker.faction === Faction.Enemy ? 1 : 0));
    } else if (counter?.mechanic === 'HIGH_GROUND_VOLLEY') {
      svc.event.emit(EVENT_NAMES.TroopCounterLine, `【高地射程】弓兵居高臨下，造成 ${damage} 傷害`);
    }
    emitCounterHighlight();
    this.resolveTallySplash(attacker, defender, damage, svc);
    this.resolveTallyIgnite(attacker, defender);

    if (!defender.isDead()) {
      this.tryTriggerCounterReaction(defender, attacker, svc);
    }
    this.resolveNavalCombinedFollowUp(attacker, defender, svc);
    this.resolveKinComboFollowUp(attacker, defender, svc);
  }

  /** 都督符火燒連營（PROG-2-1531）：目標及周圍格設為火場；固定地形格不覆蓋（同技能火場） */
  private resolveTallyIgnite(attacker: TroopUnit, defender: TroopUnit): void {
    const state = this.context.state;
    for (const cell of tallyIgniteCellsOf(attacker, defender)) {
      state.placeFireTile(cell.lane, cell.depth, FIRE_HAZARD_DAMAGE_PER_TURN, BURN_CONFIG.fireTile.durationTurns, `tally-fire-${cell.lane}-${cell.depth}`, 'tally:du-du-fu');
    }
  }

  /** 南蠻巨型踐踏濺射（PROG-2-1527）：目標周圍敵軍受主傷害比例傷害，不反擊、不連結；打死照常結算 */
  private resolveTallySplash(attacker: TroopUnit, defender: TroopUnit, damage: number, svc: ReturnType<typeof services>): void {
    const { targets, ratio } = tallySplashTargetsOf(attacker, defender, this.context.state.units.values());
    for (const target of targets) {
      this.applyUnitDamage(target, Math.max(1, Math.floor(damage * ratio)), attacker.faction, {
        attackerId: attacker.id,
        attackerLane: attacker.lane,
        attackerDepth: attacker.depth,
        damageSource: 'tally-splash',
        allowDamageLink: false,
      });
      if (!target.isDead()) continue;
      if (target.id === this.context.getPlayerGeneralUnitId()) {
        this.onGeneralUnitKilled(Faction.Player, svc);
      } else if (target.id === this.context.getEnemyGeneralUnitId()) {
        this.onGeneralUnitKilled(Faction.Enemy, svc);
      }
      this.onUnitKilled(target, attacker, svc);
    }
  }

  /**
   * 水域合攻（PM 暫定，PROG-2-0584）：攻擊方站在河流格且有 naval-combined-attack 時，
   * 與目標相鄰的一個我方非主將部隊追加一次 50% 傷害，不觸發反擊、不擲命中。
   * 目標已死或找不到相鄰友軍時不發生。
   */
  private resolveNavalCombinedFollowUp(attacker: TroopUnit, defender: TroopUnit, svc: ReturnType<typeof services>): void {
    if (defender.isDead() || attacker.isDead()) return;
    const attackerCell = this.context.state.getCell(attacker.lane, attacker.depth);
    const navalAptitude = hasNavalAptitude(this.getUnitAptitude(attacker).terrain, hasBattleEffect(attacker.factorEffects, 'naval-combined-attack'));
    if (!canNavalCombinedAttack(attackerCell?.terrain ?? TerrainType.Plain, navalAptitude)) return;

    const helper = this.findCombinedHelper(attacker, defender, () => true);
    if (!helper) return;
    this.applyCombinedFollowUpDamage(helper, defender, svc, 'naval-combined-attack');
  }

  /**
   * 羈絆合攻（doc_spec_1358 §2.2）：目標九宮格（含斜角）內的我方義兄弟、夫妻或戰友部隊，依等級觸發（義兄弟 26%、夫妻 26%、戰友 20%），
   * 多位符合時取等級最高者；追加一次 50% 傷害，不觸發反擊、不擲命中，單次攻擊最多一位合攻者。
   */
  private resolveKinComboFollowUp(attacker: TroopUnit, defender: TroopUnit, svc: ReturnType<typeof services>): void {
    const levelOf = this.context.kinLevelBetween;
    if (!levelOf || defender.isDead() || attacker.isDead()) return;
    const helper = this.pickKinNeighbor(defender, attacker.faction, attacker.id, (unit) => levelOf(attacker.id, unit.id), ['SWORN', 'SPOUSE', 'COMRADE']);
    if (!helper) return;
    const chance = comboChanceOfLevel(levelOf(attacker.id, helper.id));
    if (this.hitRandom() >= chance) return;
    svc.event.emit(EVENT_NAMES.KinComboAttack, { attackerId: attacker.id, helperId: helper.id, targetId: defender.id });
    this.applyCombinedFollowUpDamage(helper, defender, svc, 'kin-combo-attack');
  }

  /** 合攻追加傷害：助攻方對目標的傷害 × 追加比例（海戰 NAVAL 常數、羈絆合攻讀資料檔，皆 50%），不擲命中、不反擊 */
  private applyCombinedFollowUpDamage(
    helper: TroopUnit,
    defender: TroopUnit,
    svc: ReturnType<typeof services>,
    damageSource: 'naval-combined-attack' | 'kin-combo-attack',
  ): void {
    const helperCell = this.context.state.getCell(helper.lane, helper.depth);
    const dCell = this.context.state.getCell(defender.lane, defender.depth);
    const baseDamage = svc.formula.calculateDamage({
      attackerAttack: helper.getEffectiveAttack() * this.getTallyAttackMod(helper),
      defenderDefense: defender.getEffectiveDefense() * (defender.isShieldWallActive ? 2 : 1) * this.getUnitTerrainDefenseMultiplier(defender) * this.getTallyDefenseMod(defender) * (1 - tallyDefensePenetrationOf(helper)),
      attackerType: helper.type,
      defenderType: defender.type,
      attackerTerrain: helperCell?.terrain ?? TerrainType.Plain,
      defenderTerrain: dCell?.terrain ?? TerrainType.Plain,
      attackerAptitudeMultiplier: this.getUnitAptitude(helper).attackMultiplier,
      defenderAptitudeMultiplier: this.getUnitAptitude(defender).defenseMultiplier,
    });
    const damage = this.applyTallyPhysicalDamageMod(Math.max(1, Math.floor(baseDamage * (damageSource === 'kin-combo-attack' ? KIN_BATTLE_CONFIG.combo.followUpRatio : NAVAL_COMBINED_DAMAGE_RATIO))), helper, defender);

    this.applyUnitDamage(defender, damage, helper.faction, {
      attackerId: helper.id,
      attackerLane: helper.lane,
      attackerDepth: helper.depth,
      damageSource,
      allowDamageLink: true,
    });
  }

  /** 與目標四方向相鄰的我方非主將、存活部隊（海戰合攻用，維持四方向；固定掃描順序，取第一個） */
  private findCombinedHelper(attacker: TroopUnit, defender: TroopUnit, accept: (unit: TroopUnit) => boolean): TroopUnit | null {
    for (const unit of this.neighborUnits(defender, attacker.faction, attacker.id)) {
      if (!isOrthogonallyAdjacent(unit.lane, unit.depth, defender.lane, defender.depth)) continue;
      if (accept(unit)) return unit;
    }
    return null;
  }

  /** center 九宮格（8 格，含斜角）內的同陣營非主將存活部隊，依固定掃描順序；排除 excludeId 與 center 自己 */
  private neighborUnits(center: TroopUnit, faction: Faction, excludeId: string): TroopUnit[] {
    const result: TroopUnit[] = [];
    for (const { dl, dd } of NEIGHBOR_OFFSETS_9) {
      const cell = this.context.state.getCell(center.lane + dl, center.depth + dd);
      if (!cell?.occupantId) continue;
      const unit = this.context.state.units.get(cell.occupantId);
      if (!unit || unit.id === excludeId || unit.id === center.id || unit.faction !== faction) continue;
      if (unit.isDead() || this.isGeneralUnit(unit.id)) continue;
      result.push(unit);
    }
    return result;
  }

  /**
   * 合攻助攻者與援護者共用的挑選（doc_spec_1358 §2.4）：九宮格內等級在 allowed 內者，取等級最高；
   * 同等級取固定掃描順序第一個。
   */
  private pickKinNeighbor(
    center: TroopUnit,
    faction: Faction,
    excludeId: string,
    levelOf: (unit: TroopUnit) => KinLevel,
    allowed: readonly KinLevel[],
  ): TroopUnit | null {
    let best: TroopUnit | null = null;
    let bestRank = 0;
    for (const unit of this.neighborUnits(center, faction, excludeId)) {
      const level = levelOf(unit);
      if (!allowed.includes(level)) continue;
      if (KIN_LEVEL_RANK[level] > bestRank) {
        best = unit;
        bestRank = KIN_LEVEL_RANK[level];
      }
    }
    return best;
  }

  public resolveActionResetAfterAttack(
    attacker: TroopUnit,
    didKill: boolean,
    actions: BattleCombatAction[],
  ): void {
    this.resolveSelfBurstExtraAction(attacker, actions);
    const actionReset = this.context.state.getActionReset(attacker.id);
    if (!actionReset) {
      return;
    }

    if (attacker.isDead()) {
      this.context.state.removeActionReset(attacker.id);
      return;
    }

    const nextState = {
      ...actionReset,
      firstHitPending: false,
    };

    if (didKill && nextState.remainingExtraActions > 0) {
      const followUpAction = this.buildAttackAction(attacker, { ignoreDeadOccupants: true });
      nextState.remainingExtraActions -= 1;
      if (followUpAction) {
        actions.push(followUpAction);
      }
    } else {
      nextState.remainingExtraActions = 0;
    }

    if (!nextState.firstHitPending && nextState.remainingExtraActions <= 0) {
      this.context.state.removeActionReset(attacker.id);
      return;
    }

    this.context.state.setActionReset(nextState);
  }

  /** 自身爆發再行動（SYS-SKILL-ULT-0001）：窗口內首位出手者追加一次攻擊，次數用完不再連鎖 */
  private resolveSelfBurstExtraAction(attacker: TroopUnit, actions: BattleCombatAction[]): void {
    if (attacker.isDead() || !this.context.state.getSelfBurst) return;
    const consumed = consumeSelfBurstExtraAction(this.context.state.getSelfBurst(attacker.faction));
    if (!consumed.allowed) return;
    this.context.state.setSelfBurst(attacker.faction, consumed.window);
    const followUpAction = this.buildAttackAction(attacker, { ignoreDeadOccupants: true });
    if (followUpAction) actions.push(followUpAction);
  }

  public applyUnitDamage(
    unit: TroopUnit,
    damage: number,
    attackerFaction: Faction | null,
    options: {
      attackerId: string | null;
      attackerLane: number | null;
      attackerDepth: number | null;
      damageSource?: string;
      allowDamageLink: boolean;
      /** 已被代為承傷轉移過，不再轉移（PROG-2-1530） */
      skipGuard?: boolean;
      /** 本擊為暴擊：只帶給直接受擊者的 UnitDamaged，連鎖分攤不算（PROG-2-1875） */
      isCrit?: boolean;
      /** 本擊已是生死相隨的分攤傷害，不再被援護（避免連鎖，PROG-2-10204） */
      skipKinRescue?: boolean;
    },
  ): void {
    const svc = services();
    const route = this.routeUnitDamage(unit, attackerFaction, options.skipGuard === true, this.context.state.units.values());
    if (route && 'blocked' in route) { this.emitDamageBlocked(unit, damage, attackerFaction, options.attackerId, route.blocked, svc); return; }
    if (route) {
      const { guard } = route;
      this.applyUnitDamage(guard, damage, attackerFaction, { ...options, damageSource: 'tally-guard', skipGuard: true });
      if (guard.isDead()) this.onUnitKilled(guard, null, svc);
      return;
    }
    // 弱點標記（司馬懿狼顧之相）：標記方造成的傷害提高
    const mark = this.context.state.ougi?.marks.get(unit.id);
    if (mark && mark.faction === attackerFaction) damage = Math.floor(damage * (1 + mark.bonus));
    // 草船借箭：遠程部隊的攻擊被吸收，轉成挨打部隊的護盾
    if (this.isAbsorbedRanged(unit.faction, options.attackerId)) {
      this.emitDamageBlocked(unit, damage, attackerFaction, options.attackerId, 'invincible', svc);
      this.grantAbsorbShield(unit, damage, svc);
      return;
    }
    // 生死相隨（PROG-2-10204）：致命傷害時相鄰戰友／義兄弟有機率介入，分攤一部分傷害
    if (!options.skipKinRescue) damage = this.resolveKinRescue(unit, damage, attackerFaction, options, svc);
    if (attackerFaction !== null && attackerFaction !== unit.faction) damage -= this.shareWithGuardian(unit, damage, options.attackerId, svc);
    // 護盾吸收量（PROG-2-9437）：只給畫面決定跳字與格擋演出，不改結算
    const shieldBefore = (unit as { shield?: number }).shield ?? 0;
    unit.takeDamage(damage);
    const shieldAbsorbed = Math.max(0, shieldBefore - ((unit as { shield?: number }).shield ?? 0));
    if (damage > 0 && attackerFaction !== null && attackerFaction !== unit.faction) this.grantSp(attackerFaction, GAME_CONFIG.spPerDamagingHit, svc);
    svc.event.emit(EVENT_NAMES.UnitDamaged, {
      unitId: unit.id,
      damage,
      hp: unit.currentHp,
      attackerId: options.attackerId,
      attackerLane: options.attackerLane,
      attackerDepth: options.attackerDepth,
      defenderLane: unit.lane,
      defenderDepth: unit.depth,
      attackerFaction,
      damageSource: options.damageSource,
      isCrit: options.isCrit ?? false,
      shieldAbsorbed,
    });

    if (!options.allowDamageLink) {
      return;
    }

    const link = this.context.state.getDamageLink(unit.id);
    if (!link) {
      return;
    }

    const sharedDamage = this.linkShareDamage(damage, link.shareRatio);
    for (const linkedUnitUid of link.linkedUnitUids) {
      const linkedUnit = this.context.state.units.get(linkedUnitUid);
      if (!linkedUnit || linkedUnit.isDead()) {
        continue;
      }
      // 連鎖分攤也不能打到敗逃當回合的主將化身（PROG-2-9388）
      if (this.isFleeProtected(linkedUnit, attackerFaction)) continue;
      linkedUnit.takeDamage(sharedDamage);
      svc.event.emit(EVENT_NAMES.UnitDamaged, {
        unitId: linkedUnit.id,
        damage: sharedDamage,
        hp: linkedUnit.currentHp,
        attackerId: options.attackerId,
        attackerLane: options.attackerLane,
        attackerDepth: options.attackerDepth,
        defenderLane: linkedUnit.lane,
        defenderDepth: linkedUnit.depth,
        attackerFaction,
        damageSource: `linked-share:${link.battleSkillId}`,
      });
      if (linkedUnit.isDead()) {
        if (linkedUnit.id === this.context.getPlayerGeneralUnitId()) {
          this.onGeneralUnitKilled(Faction.Player, svc);
        } else if (linkedUnit.id === this.context.getEnemyGeneralUnitId()) {
          this.onGeneralUnitKilled(Faction.Enemy, svc);
        }
        this.onUnitKilled(linkedUnit, null, svc);
      }
    }
  }

  /**
   * 生死相隨（動態關係規格 §3.1，PROG-2-10204）：unit 這一擊會致命（傷害 ≥ 兵力＋護盾）時，
   * 找九宮格（含斜角，與合攻同一套）內的我方義兄弟／夫妻／戰友部隊（等級高者優先），50% 介入承受 30% 傷害；回傳被救者實際承受的傷害。
   * 每次致命傷害最多一人援護；援護傷害帶 skipKinRescue，援護者不會再被援護（不連鎖）；援護者自己死亡照常結算。
   */
  private resolveKinRescue(
    unit: TroopUnit,
    damage: number,
    attackerFaction: Faction | null,
    options: { attackerId: string | null; attackerLane: number | null; attackerDepth: number | null },
    svc: ReturnType<typeof services>,
  ): number {
    const candidate = this.findKinRescue(unit, damage);
    if (!candidate) return damage;
    if (this.hitRandom() >= KIN_RESCUE_CHANCE) return damage;
    const { helper, helperDamage, rescuedDamage } = candidate;
    svc.event.emit(EVENT_NAMES.KinRescue, {
      rescuedId: unit.id,
      helperId: helper.id,
      helperName: helper.name,
      rescuedName: unit.name,
      sharedDamage: helperDamage,
      lane: helper.lane,
      depth: helper.depth,
    });
    this.applyUnitDamage(helper, helperDamage, attackerFaction, {
      attackerId: options.attackerId,
      attackerLane: options.attackerLane,
      attackerDepth: options.attackerDepth,
      damageSource: 'kin-rescue',
      allowDamageLink: false,
      skipGuard: true,
      skipKinRescue: true,
    });
    if (helper.isDead()) this.onUnitKilled(helper, null, svc);
    return rescuedDamage;
  }

  private grantAbsorbShield(unit: TroopUnit, amount: number, svc: ReturnType<typeof services>): void {
    if (!(amount > 0)) return;
    unit.shield += amount;
    svc.event.emit(EVENT_NAMES.ShieldGranted, { unitId: unit.id, amount, lane: unit.lane, depth: unit.depth });
  }

  /** 本陣被吸收的傷害給誰：主將部隊，沒上場時給最前排部隊 */
  private absorbShieldReceiver(faction: Faction): TroopUnit | null {
    const generalId = faction === Faction.Player ? this.context.getPlayerGeneralUnitId() : this.context.getEnemyGeneralUnitId();
    const generalUnit = generalId ? this.context.state.units.get(generalId) : undefined;
    if (generalUnit && !generalUnit.isDead() && generalUnit.faction === faction) return generalUnit;
    const dir = faction === Faction.Player ? 1 : -1;
    return this.getFactionUnits(faction).filter((u) => !u.isDead()).sort((a, b) => (b.depth - a.depth) * dir || a.lane - b.lane)[0] ?? null;
  }

  /** 這次攻擊是否來自遠程部隊，且守方正在吸收遠程攻擊 */
  private isAbsorbedRanged(defender: Faction, attackerId: string | null): boolean {
    if (!attackerId || !this.context.state.ougi?.absorbRanged.has(defender)) return false;
    const attacker = this.context.state.units.get(attackerId);
    return !!attacker && attacker.faction !== defender && isRangedAttack(attacker.attackRange);
  }

  // ── 傷害路由判定（唯讀：不扣血、不發事件、不擲骰）；實際結算與放招前預覽（BattleSkillPreview）共用 ──

  /**
   * 這一擊打到誰：整個擋下（無敵、敗逃主將）、改由護衛承受（代為承傷），或 null＝本人承受。
   * units 為判定護衛用的場上單位（預覽傳複製出來的單位）。
   */
  public routeUnitDamage(
    unit: TroopUnit,
    attackerFaction: Faction | null,
    skipGuard: boolean,
    units: Iterable<TroopUnit>,
  ): { blocked: 'invincible' | 'flee-immune' } | { guard: TroopUnit } | null {
    // 無敵（白馬銀槍·不滅，PM 裁定）：有無敵狀態的單位本次結算傷害歸零，不扣血、不發傷害事件
    if (services().buff.hasBuff(unit.id, StatusEffect.Invincible)) return { blocked: 'invincible' };
    if (this.isFleeProtected(unit, attackerFaction)) return { blocked: 'flee-immune' };
    // 代為承傷（白耳護主將 PROG-2-1529、惡來護友軍 PROG-2-1530）：改由相鄰護衛承受，護衛陣亡照常結算
    const guard = skipGuard ? null : tallyDamageGuardOf(unit, units, () => this.isGeneralUnit(unit.id));
    return guard ? { guard } : null;
  }

  /** 單挑敗逃的主將化身當回合不可被攻擊（PROG-2-9386）；自己人的效果不擋 */
  public isFleeProtected(unit: TroopUnit, attackerFaction: Faction | null): boolean {
    return attackerFaction !== unit.faction && this.isGeneralFleeImmune(unit.faction) && this.isGeneralUnit(unit.id);
  }

  /** 傷害連結分攤給每個連結單位的傷害 */
  public linkShareDamage(damage: number, shareRatio: number): number {
    return Math.max(1, Math.floor(damage * shareRatio));
  }

  /** 生死相隨的候選援護（是否真的介入另擲骰）；不會致命或沒有援護者回 null。lookup 省略時查實際戰場 */
  public findKinRescue(
    unit: TroopUnit,
    damage: number,
    lookup?: (unitId: string) => TroopUnit | null,
  ): { helper: TroopUnit; helperDamage: number; rescuedDamage: number } | null {
    const levelOf = this.context.kinLevelBetween;
    if (!levelOf || damage <= 0 || unit.isDead()) return null;
    if (damage < unit.currentHp + ((unit as { shield?: number }).shield ?? 0)) return null;
    const { helperDamage, rescuedDamage } = kinRescueSplit(damage);
    if (helperDamage < 1) return null;
    const picked = this.pickKinNeighbor(unit, unit.faction, unit.id, (other) => levelOf(unit.id, other.id), ['SWORN', 'SPOUSE', 'COMRADE']);
    const helper = picked && lookup ? lookup(picked.id) : picked;
    return helper && !helper.isDead() ? { helper, helperDamage, rescuedDamage } : null;
  }

  public onGeneralUnitKilled(faction: Faction, svc: ReturnType<typeof services>): void {
    const general = this.context.state.getGeneral(faction);
    if (general) {
      general.currentHp = 0;
      svc.event.emit(EVENT_NAMES.GeneralDamaged, {
        faction,
        hp: 0,
        damage: 0,
        attackerId: null,
      });
    }
    if (faction === Faction.Player) {
      this.context.setPlayerGeneralUnitId(null);
    } else {
      this.context.setEnemyGeneralUnitId(null);
    }
    // Q5=A（使用者 11/22 裁決）：主將倒下時全軍加倍消失，不做撤回
    clearGeneralSortieBoost(this.context.state.units.values(), faction);
  }

  public onUnitKilled(
    unit: TroopUnit,
    killer: TroopUnit | null,
    svc: ReturnType<typeof services>,
  ): void {
    if (!this.context.state.units.has(unit.id)) return;

    const { lane, depth, faction, type } = unit;
    this.context.state.removeUnit(unit.id);
    svc.buff.clearUnit(unit.id);
    clearMorale(unit);
    svc.event.emit(EVENT_NAMES.UnitDied, { unitId: unit.id, name: unit.name, lane, depth, faction, type });
    // 召喚物（doc_spec_1359 §2.4）：陣亡不計擊殺名聲、不給擊殺 SP
    const isSummon = unit.summonedBy !== null;
    if (!isSummon) this.context.onTroopDefeated?.({ unitId: unit.id, faction });
    // USPECIAL 死亡觸發（ULT-10，PROG-2-1979）：取出即清，每個掛勾只觸發一次
    settleDeathTriggers(this.context.state, unit.id, faction, (id) => this.context.getUltimateSpecialRule?.(id));
    // 遺計定遼（奉孝符，PROG-2-1572）：陣亡時全場敵軍混亂（暈眩）
    const confusion = tallyDeathConfusionOf(unit, this.context.state.units.values());
    if (confusion) {
      for (const target of confusion.targets) {
        if (selfBurstBlocksEffect(this.context.state.getSelfBurst(target.faction), StatusEffect.Stun)) continue;
        if (this.context.state.ougi?.isControlImmune(target.id)) continue;
        svc.buff.applyBuff(target.id, StatusEffect.Stun, confusion.turns);
        target.isShieldWallActive = false;
      }
    }

    if (killer && !isSummon) {
      this.grantSp(killer.faction, SP_PER_KILL, svc);
    }
  }

  /** 常山之誓：主將替部隊分擔一部分傷害，回傳替掉的量；主將生命剩下 floorPct 就停，不會因此倒下 */
  private shareWithGuardian(unit: TroopUnit, damage: number, attackerId: string | null, svc: ReturnType<typeof services>): number {
    const guardian = this.context.state.ougi?.guardians.get(unit.faction);
    const general = guardian ? this.context.state.getGeneral(unit.faction) : null;
    if (!guardian || !general || general.isDead() || general.id === unit.id) return 0;
    const spare = Math.max(0, general.currentHp - Math.ceil(general.maxHp * guardian.floorPct));
    const shared = Math.min(Math.floor(damage * guardian.ratio), Math.floor(spare));
    if (shared <= 0) return 0;
    general.takeDamage(shared);
    guardian.absorbed += shared;
    svc.event.emit(EVENT_NAMES.GeneralDamaged, { faction: unit.faction, hp: general.currentHp, damage: shared, attackerId, wasDodged: false, isCrit: false });
    return shared;
  }

  /** 主將獲得 SP：敵方乘難度表倍率（小數捨去）；玩家跨過滿格時在戰報說一次。base 為玩家拿到的量。 */
  private grantSp(faction: Faction, base: number, svc: ReturnType<typeof services>): void {
    const general = this.context.state.getGeneral(faction);
    if (!general || general.isDead()) return;
    const gain = faction === Faction.Enemy ? Math.floor(base * this.context.state.aiSpGainModifier) : base;
    if (gain <= 0) return;
    const before = general.currentSp;
    general.addSp(gain);
    if (general.currentSp === before) return;
    // 數值系統 §G-1 SP 蓄滿（PROG-2-1782）：只有玩家能發動，跨過滿格時說一次
    if (faction === Faction.Player && general.currentSp >= general.maxSp) svc.event.emit(EVENT_NAMES.BattleSkillNotice, SP_FULL_LINE);
    svc.event.emit(EVENT_NAMES.GeneralSpChanged, { faction, sp: general.currentSp, maxSp: general.maxSp });
  }

  private findCombatTarget(
    unit: TroopUnit,
    options: { ignoreDeadOccupants?: boolean } = {},
  ): TroopUnit | null {
    const dir = this.getForwardDirection(unit);
    const effectiveAttackRange = this.getEffectiveAttackRange(unit);

    const enemyGeneralId = unit.faction === Faction.Player
      ? this.context.getEnemyGeneralUnitId()
      : this.context.getPlayerGeneralUnitId();
    if (enemyGeneralId) {
      const generalUnit = this.context.state.units.get(enemyGeneralId);
      if (generalUnit && !generalUnit.isDead() && !this.isHiddenFromAttacker(unit, generalUnit)) {
        const dist = Math.max(
          Math.abs(unit.lane - generalUnit.lane),
          Math.abs(unit.depth - generalUnit.depth),
        );
        if (dist <= effectiveAttackRange) {
          return generalUnit;
        }
      }
    }

    if (this.isGeneralUnit(unit.id)) {
      const adjacentEnemy = this.findAdjacentEnemy(unit);
      if (adjacentEnemy) {
        return adjacentEnemy;
      }
    }

    for (let range = 1; range <= effectiveAttackRange; range += 1) {
      const cell = this.context.state.getCell(unit.lane, unit.depth + dir * range);
      if (!cell) {
        break;
      }
      if (!cell.occupantId) {
        continue;
      }
      const occupant = this.context.state.units.get(cell.occupantId);
      if (!occupant) {
        continue;
      }
      if (occupant.isDead()) {
        if (options.ignoreDeadOccupants) {
          continue;
        }
        break;
      }
      if (occupant.faction !== unit.faction && !this.isHiddenFromAttacker(unit, occupant)) {
        return occupant;
      }
      if (effectiveAttackRange > 1 && occupant.faction === unit.faction) {
        continue;
      }
      break;
    }

    // 同路正前方沒有目標時，一般部隊改打斜前方或側面的敵軍，之後才輪到打主將（PROG-2-9322）
    if (GAME_CONFIG.troopEngageAdjacent && !this.isGeneralUnit(unit.id)) return this.findAdjacentEnemy(unit);
    return null;
  }

  /** 找出武將單位周圍（含斜對角一格以內）的敵方目標 */
  private findAdjacentEnemy(unit: TroopUnit): TroopUnit | null {
    const dir = this.getForwardDirection(unit);
    // 優先正前方，其次斜前方，再其次側面
    const offsets = [
      { dl: 0, dd: dir },
      { dl: -1, dd: dir },
      { dl: 1, dd: dir },
      { dl: -1, dd: 0 },
      { dl: 1, dd: 0 },
    ];
    for (const { dl, dd } of offsets) {
      const cell = this.context.state.getCell(unit.lane + dl, unit.depth + dd);
      if (!cell?.occupantId) continue;
      const occ = this.context.state.units.get(cell.occupantId);
      if (occ && !occ.isDead() && occ.faction !== unit.faction && !this.isHiddenFromAttacker(unit, occ)) return occ;
    }
    return null;
  }

  /**
   * 傷害被整個擋下（PROG-2-9437）：以前直接略過、不發事件，攻擊方揮空也沒聲沒字。
   * 只通知畫面，不扣血、不給 SP、不算進統計；自己人的效果與 0 傷害不發。
   */
  private emitDamageBlocked(
    unit: TroopUnit, damage: number, attackerFaction: Faction | null, attackerId: string | null,
    reason: 'invincible' | 'flee-immune', svc: ReturnType<typeof services>,
  ): void {
    if (damage <= 0 || attackerFaction === unit.faction) return;
    svc.event.emit(EVENT_NAMES.UnitDamageBlocked, { unitId: unit.id, attackerId, attackerFaction, damage, reason });
  }

  /** faction 的主將本回合是否因單挑敗逃而不可被攻擊（PROG-2-9386） */
  private isGeneralFleeImmune(faction: Faction): boolean {
    // 測試用的精簡 state 可能沒有這個方法，沒有就當作沒有保護
    return this.context.state.isGeneralFleeImmune?.(faction, services().battle.getSnapshot().turn) ?? false;
  }

  private canAttackGeneral(unit: TroopUnit): boolean {
    if (this.isGeneralFleeImmune(unit.faction === Faction.Player ? Faction.Enemy : Faction.Player)) return false;
    if (this.isFactionHiddenFrom(unit.faction, unit.faction === Faction.Player ? Faction.Enemy : Faction.Player)) {
      return false;
    }
    // 掩體格（GRD-04，PROG-2-0595）：敵方武將站在掩體格時，遠程攻擊者不可直接攻擊
    const enemyGeneralId = unit.faction === Faction.Player
      ? this.context.getEnemyGeneralUnitId()
      : this.context.getPlayerGeneralUnitId();
    const enemyGeneral = enemyGeneralId ? this.context.state.units.get(enemyGeneralId) : undefined;
    if (enemyGeneral) {
      const tileState = this.context.state.getTileEffect(enemyGeneral.lane, enemyGeneral.depth)?.state ?? null;
      if (!canTargetUnderStealth(this.getEffectiveAttackRange(unit), isHiddenOnTile(tileState))) {
        return false;
      }
    }
    // 韜光養晦：隱匿中的主將本陣打不到
    if (this.context.state.ougi?.stealth.has(unit.faction === Faction.Player ? Faction.Enemy : Faction.Player)) return false;
    const generalDepth = unit.faction === Faction.Player ? GAME_CONFIG.GRID_DEPTH : -1;
    const distanceToGeneral = Math.abs(generalDepth - unit.depth);
    return distanceToGeneral <= this.getEffectiveAttackRange(unit);
  }

  /** 攻擊者能否鎖定目標：陣營隱蔽，或目標站在掩體格且攻擊者為遠程（GRD-04，PROG-2-0593） */
  private isHiddenFromAttacker(attacker: TroopUnit, target: TroopUnit): boolean {
    // 韜光養晦：隱匿中的單位不能被選為目標
    if (this.context.state.ougi?.isStealthedUnit(target.id)) return true;
    // 敗逃當回合的主將化身不能被選為目標（PROG-2-9386）
    if (this.isGeneralFleeImmune(target.faction) && this.isGeneralUnit(target.id)) return true;
    if (this.isUnitHiddenFrom(attacker.faction, target)) return true;
    const tileState = this.context.state.getTileEffect(target.lane, target.depth)?.state ?? null;
    return !canTargetUnderStealth(this.getEffectiveAttackRange(attacker), isHiddenOnTile(tileState));
  }

  private isUnitHiddenFrom(attackerFaction: Faction, target: TroopUnit): boolean {
    return this.isFactionHiddenFrom(attackerFaction, target.faction);
  }

  private isFactionHiddenFrom(attackerFaction: Faction, targetFaction: Faction): boolean {
    return resolveBattleTacticBehavior(this.context.state.battleTactic).isFactionHiddenFrom(attackerFaction, targetFaction, this.context.state);
  }

  /** 戰術修正後的射程 + 兵種 × 地形射程修正（弓兵水域 −1，PROG-2-0201）；有射程的兵種至少保留 1 */
  private getWeatherRangedHitDelta(attacker: TroopUnit): number {
    if (!isRangedAttack(attacker.attackRange)) return 0;
    const weather = this.context.state.weather;
    if (weather === Weather.Night && this.context.state.sceneFlags.nightRaid) return 0;
    return weatherRangedHitDelta(weather);
  }

  private getEffectiveAttackRange(unit: TroopUnit): number {
    const baseRange = resolveBattleTacticBehavior(this.context.state.battleTactic).getEffectiveAttackRange(unit, this.context.state);
    if (baseRange === 0) return 0;
    const cell = this.context.state.getCell(unit.lane, unit.depth);
    const terrain = cell?.terrain ?? TerrainType.Plain;
    // 天氣強約束（PROG-2-1460）：大風遠程射程 -2，最少留 1 格
    const weatherRange = isRangedAttack(unit.attackRange) ? weatherRangedRangeDelta(this.context.state.weather) : 0;
    // 高地射程（doc_spec_0309 §3，PROG-2-9368）：弓兵站山地射程 +1
    const highGround = this.context.isTroopCounterTacticsEnabled?.() ? troopRangeBonus(unit.type, terrain) : 0;
    const range = Math.max(1, baseRange + getTerrainTroopEffect(unit.type, terrain).attackRangeDelta + weatherRange + highGround);
    // 林地 D 視野受限（PROG-2-0789）：射程上限 1，只打相鄰格
    const cap = terrainAttackRangeCapOf(terrain, this.getUnitAptitude(unit).terrain);
    return cap === null ? range : Math.min(range, cap);
  }

  private getForwardDirection(unit: TroopUnit): number {
    return unit.faction === Faction.Player ? 1 : -1;
  }

  /** 閃避後反擊（龍膽符七進七出，PROG-2-1595）：攻擊落空且攻方在守方射程內時回擊一次；不擲命中、不連結 */
  private tryTallyEvadeCounter(defender: TroopUnit, attacker: TroopUnit, svc: ReturnType<typeof services>): void {
    const ratio = tallyEvadeCounterRatioOf(defender);
    if (ratio <= 0 || defender.isDead() || attacker.isDead()) return;
    const distance = Math.abs(defender.lane - attacker.lane) + Math.abs(defender.depth - attacker.depth);
    if (distance > defender.attackRange) return;
    const defenderCell = this.context.state.getCell(defender.lane, defender.depth);
    const attackerCell = this.context.state.getCell(attacker.lane, attacker.depth);
    const damage = svc.formula.calculateDamage({
      attackerAttack: Math.max(1, Math.floor(defender.getEffectiveAttack() * this.getTallyAttackMod(defender) * ratio)),
      defenderDefense: attacker.getEffectiveDefense() * (attacker.isShieldWallActive ? 2 : 1) * this.getUnitTerrainDefenseMultiplier(attacker) * this.getTallyDefenseMod(attacker),
      attackerType: defender.type,
      defenderType: attacker.type,
      attackerTerrain: defenderCell?.terrain ?? TerrainType.Plain,
      defenderTerrain: attackerCell?.terrain ?? TerrainType.Plain,
    });
    this.applyUnitDamage(attacker, damage, defender.faction, {
      attackerId: defender.id,
      attackerLane: defender.lane,
      attackerDepth: defender.depth,
      damageSource: 'counter:tally-evade',
      allowDamageLink: false,
    });
    if (attacker.isDead()) {
      if (attacker.id === this.context.getPlayerGeneralUnitId()) {
        this.onGeneralUnitKilled(Faction.Player, svc);
      } else if (attacker.id === this.context.getEnemyGeneralUnitId()) {
        this.onGeneralUnitKilled(Faction.Enemy, svc);
      }
      this.onUnitKilled(attacker, defender, svc);
    }
  }

  private tryTriggerCounterReaction(
    defender: TroopUnit,
    attacker: TroopUnit,
    svc: ReturnType<typeof services>,
  ): void {
    const reaction = this.context.state.getCounterReaction(defender.id);
    if (!reaction || reaction.remainingTriggers <= 0) {
      return;
    }
    if (reaction.meleeOnly && attacker.attackRange > 1) {
      return;
    }
    if (attacker.isDead()) {
      return;
    }

    const defenderGeneral = this.context.state.getGeneral(defender.faction);
    // 反擊屬於被動自動觸發（PROG-2-1317）：依守方武將智力擲發動率；未過不反擊，也不消耗觸發次數
    // 全隊反擊率（孫權碧眼統軍，SYS-SKILL-ULT-0003）加在發動率上
    if (defenderGeneral && this.hitRandom() >= teamAuraCounterRate(this.context.state.getTeamAura(defender.faction), tacticTriggerRate(defenderGeneral.int))) {
      return;
    }
    const defenderCell = this.context.state.getCell(defender.lane, defender.depth);
    const attackerCell = this.context.state.getCell(attacker.lane, attacker.depth);
    const counterDamage = svc.formula.calculateDamage({
      attackerAttack: Math.max(1, Math.floor(defender.getEffectiveAttack() * this.getTallyAttackMod(defender) * reaction.counterRatio)),
      defenderDefense: attacker.getEffectiveDefense() * (attacker.isShieldWallActive ? 2 : 1) * this.getUnitTerrainDefenseMultiplier(attacker) * this.getTallyDefenseMod(attacker) * (1 - tallyDefensePenetrationOf(defender)),
      attackerType: defender.type,
      defenderType: attacker.type,
      attackerTerrain: defenderCell?.terrain ?? TerrainType.Plain,
      defenderTerrain: attackerCell?.terrain ?? TerrainType.Plain,
      attackBonus: defenderGeneral?.attackBonus,
      attackerAptitudeMultiplier: this.getUnitAptitude(defender).attackMultiplier,
      defenderAptitudeMultiplier: this.getUnitAptitude(attacker).defenseMultiplier,
    });

    this.applyUnitDamage(attacker, this.applyTallyPhysicalDamageMod(counterDamage, defender, attacker), defender.faction, {
      attackerId: defender.id,
      attackerLane: defender.lane,
      attackerDepth: defender.depth,
      damageSource: `counter:${reaction.battleSkillId}`,
      allowDamageLink: true,
    });

    svc.buff.applyBuff(attacker.id, StatusEffect.Weak, reaction.statusTurns);
    svc.event.emit(EVENT_NAMES.BuffApplied, {
      unitId: attacker.id,
      effect: StatusEffect.Weak,
      turns: reaction.statusTurns,
    });

    if (attacker.isDead()) {
      if (attacker.id === this.context.getPlayerGeneralUnitId()) {
        this.onGeneralUnitKilled(Faction.Player, svc);
      } else if (attacker.id === this.context.getEnemyGeneralUnitId()) {
        this.onGeneralUnitKilled(Faction.Enemy, svc);
      }
      this.onUnitKilled(attacker, defender, svc);
    }

    if (reaction.remainingTriggers <= 1) {
      this.context.state.removeCounterReaction(defender.id);
      return;
    }

    this.context.state.setCounterReaction({
      ...reaction,
      remainingTriggers: reaction.remainingTriggers - 1,
    });
  }
}