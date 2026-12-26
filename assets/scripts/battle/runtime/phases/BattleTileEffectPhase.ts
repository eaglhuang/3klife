// @spec-source → 戰場格子系統.md (doc_spec_0044)、戰場適性系統.md (doc_spec_0041)；PROG-2-1429 依建檔紀錄補標出處
import { BattleTactic, Faction, StatusEffect } from '../../../core/config/Constants';
import { services } from '../../../core/managers/ServiceLoader';
import { EVENT_NAMES } from '../../../core/config/Constants';
import type { TroopUnit } from '../../../core/models/TroopUnit';
import type { BattleState } from '../../models/BattleState';
import { advanceFormationZonesOf } from '../../shared/FormationZone';
import { tickSelfBurst } from '../../shared/SelfBurstWindow';
import { tickTeamAura } from '../../shared/TeamAura';
import { massDebuffDotDamage, tickEnemyMassDebuff } from '../../shared/EnemyMassDebuff';
import { advanceMoraleOf } from '../../shared/Morale';
import { advanceUnitDot, dotTickAmount } from '../../shared/UnitDot';
import { advanceUnitBurn, burnDamageOf } from '../../shared/BurnStatus';
import { igniteUnit } from '../BurnIgnite';
import { tileStateRuleOf } from '../../shared/TileStateRules';
import { AMBUSH_TRAP_ROOT_TURNS, AMBUSH_TRAP_TILE_NOTE, ROCK_DEBRIS_TILE_NOTE, sceneFireDamageTakenOf } from '../../shared/BattleTacticBehavior';
import { applyTallyDefection, applyTallyTeamMoraleAura } from '../../shared/TallyPassive';
import type { StageSalvageGainedEvent } from '../../shared/StageSalvage';
import { tickDuelVictoryBuff } from '../../shared/DuelVictoryBuff';
import { addStageSalvage, FIRE_RAID_TILE_NOTE, FLOODGATE_TILE_NOTE, floodgateCaptureGain, hazardDamageTakenOf, luckSalvageMultiplierOf, ROCK_SLIDE_TILE_NOTE, rollFirePlunderGain, rollRockBreakGain, scaleSalvageGain } from '../../shared/StageSalvage';

export interface BattleTileEffectPhaseContext {
  readonly state: BattleState;
  readonly actingFaction: Faction;
  readonly playerGeneralUnitId: string | null;
  readonly enemyGeneralUnitId: string | null;
  applyUnitDamage(
    unit: TroopUnit,
    damage: number,
    attackerFaction: Faction | null,
    options: {
      attackerId: string | null;
      attackerLane: number | null;
      attackerDepth: number | null;
      damageSource?: string;
      allowDamageLink: boolean;
    },
  ): void;
  onGeneralUnitKilled(faction: Faction, svc: ReturnType<typeof services>): void;
  onUnitKilled(unit: TroopUnit, killer: TroopUnit | null, svc: ReturnType<typeof services>): void;
  /** 沙漠每回合精力消耗（APT-05，PROG-2-0785）：單位本回合要扣主將的精力；不提供時為 0 */
  getTerrainVitalityDrain?(unit: TroopUnit): number;
  /** 掠奪擲骰亂數源（PROG-2-1462）；不提供時用 session 亂數 */
  random?(): number;
}

export function executeBattleTileEffectPhase(context: BattleTileEffectPhaseContext): void {
  const svc = services();
  advanceFormationZonesOf(context.state.formationZones, context.actingFaction, (casterUnitId) => {
    const caster = context.state.units.get(casterUnitId);
    return !!caster && !caster.isDead();
  });
  advanceMoraleOf(context.state.units.values(), context.actingFaction);
  // 單挑勝方暴擊加成在勝方自己的回合頭倒數（PROG-2-9369）；測試用的精簡 state 沒有時略過
  if (context.state.getDuelVictoryBuff) {
    context.state.setDuelVictoryBuff(context.actingFaction, tickDuelVictoryBuff(context.state.getDuelVictoryBuff(context.actingFaction)));
  }
  // 自身爆發窗口在施放陣營自己的回合倒數（SYS-SKILL-ULT-0001）
  // 測試用的精簡 state 沒有爆發窗口時略過
  if (context.state.getSelfBurst) {
    const before = context.state.getSelfBurst(context.actingFaction);
    const ticked = tickSelfBurst(before);
    context.state.setSelfBurst(context.actingFaction, ticked.window);
    if (ticked.phase === 'ended' && before) {
      svc.event.emit(EVENT_NAMES.SelfBurstChanged, {
        faction: context.actingFaction, phase: 'ended', ultimateId: before.ultimateId, turns: 0,
      });
    }
  }
  // 全隊增益 aura 同樣在施放陣營自己的回合倒數（SYS-SKILL-ULT-0002）
  if (context.state.getTeamAura) {
    const auraBefore = context.state.getTeamAura(context.actingFaction);
    const auraTicked = tickTeamAura(auraBefore);
    context.state.setTeamAura(context.actingFaction, auraTicked.aura);
    if (auraTicked.phase === 'ended' && auraBefore) {
      svc.event.emit(EVENT_NAMES.TeamAuraChanged, {
        faction: context.actingFaction, phase: 'ended', ultimateId: auraBefore.ultimateId, turns: 0,
      });
    }
  }
  // 本階段扣血倒下的部隊：先記下，階段最後一起離場
  const killed: TroopUnit[] = [];
  const killedIds = new Set<string>();
  // 敵方全體減益（SYS-SKILL-ULT-0004）：被減益陣營自己的回合先吃 DOT 再倒數
  if (context.state.getMassDebuff) {
    const debuff = context.state.getMassDebuff(context.actingFaction);
    if (debuff && debuff.dotPct > 0) {
      for (const unit of Array.from(context.state.units.values())) {
        if (unit.faction !== context.actingFaction || unit.isDead()) continue;
        context.applyUnitDamage(unit, massDebuffDotDamage(debuff, unit.maxHp), null, {
          attackerId: null, attackerLane: null, attackerDepth: null, damageSource: 'mass-debuff-dot', allowDamageLink: false,
        });
        if (unit.isDead() && !killedIds.has(unit.id)) {
          killedIds.add(unit.id);
          killed.push(unit);
        }
      }
    }
    const ticked = tickEnemyMassDebuff(debuff);
    context.state.setMassDebuff(context.actingFaction, ticked.debuff);
    if (ticked.phase === 'ended') {
      svc.event.emit(EVENT_NAMES.MassDebuffChanged, { faction: context.actingFaction, phase: 'ended', debuff: null });
    }
  }
  // 全隊魅力（大喬，PROG-2-1582 暫定）：換算為己方回合開始全隊士氣 +20
  applyTallyTeamMoraleAura(context.state.units.values(), context.actingFaction);
  // 鷹視狼顧（狼顧符，PROG-2-1572）：己方回合開始策反一支殘血敵軍，主將部隊不會被策反
  applyTallyDefection(
    context.state.units.values(),
    context.actingFaction,
    (unit) => unit.id === context.playerGeneralUnitId || unit.id === context.enemyGeneralUnitId,
    context.random ?? (() => svc.session.randomSource()),
  );
  plunderFireRaidTiles(context, svc);
  breakRockSlideTiles(context, svc);
  captureFloodgates(context, svc);

  // 燃燒（PROG-2-9726，使用者 11/22 裁決）：所屬陣營的燃燒單位在本階段扣最大 HP 的比例；不蔓延。
  // 先結算既有燃燒、再讓踩火格的單位新燃燒，所以剛燒起來的單位要到下一回合才扣。
  for (const [unitId, burn] of Array.from(context.state.unitBurns)) {
    const unit = context.state.units.get(unitId);
    if (!unit || unit.isDead()) {
      context.state.unitBurns.delete(unitId);
      continue;
    }
    if (unit.faction !== context.actingFaction) continue;
    if (!context.state.ougi?.fireproof.has(unit.faction)) context.applyUnitDamage(unit, burnDamageOf(unit.maxHp, burn.stacks), null, {
      attackerId: null,
      attackerLane: null,
      attackerDepth: null,
      damageSource: 'burn',
      allowDamageLink: false,
    });
    if (!advanceUnitBurn(burn)) {
      context.state.unitBurns.delete(unitId);
    }
    if (unit.isDead()) {
      context.state.unitBurns.delete(unitId);
      if (!killedIds.has(unit.id)) {
        killedIds.add(unit.id);
        killed.push(unit);
      }
    }
  }

  for (const [, unit] of context.state.units) {
    if (unit.faction !== context.actingFaction) {
      continue;
    }
    const effect = context.state.getTileEffect(unit.lane, unit.depth);
    if (!effect?.damagePerTurn || !tileStateRuleOf(effect).damagesOnTurnEnd || unit.isDead()) {
      continue;
    }
    // 埋伏陷阱只抓敵軍（B-3 森林埋伏，PROG-2-1750）：我方伏兵踩到不受傷
    const isAmbushTrap = effect.notes === AMBUSH_TRAP_TILE_NOTE;
    if (isAmbushTrap && unit.faction !== Faction.Enemy) {
      continue;
    }

    // 火燒偷襲戰我方火抗（PROG-2-1459）：火格傷害依場景倍率減免
    const fireTaken = effect.state === 'hazard-fire' ? sceneFireDamageTakenOf(unit, context.state) : 1;
    // 統率抗地形懲罰（PROG-2-1607 暫定）：所屬陣營主將統率越高，地形傷害越低
    const taken = fireTaken * hazardDamageTakenOf(context.state.getGeneral?.(unit.faction)?.lea);
    const tileDamage = taken === 1 ? effect.damagePerTurn : Math.max(1, Math.floor(effect.damagePerTurn * taken));
    context.applyUnitDamage(unit, tileDamage, null, {
      attackerId: null,
      attackerLane: null,
      attackerDepth: null,
      damageSource: effect.state,
      allowDamageLink: true,
    });
    // 踩到火格燃燒（PROG-2-9726）
    if (effect.state === 'hazard-fire' && !unit.isDead()) igniteUnit(context.state, unit);
    // 陷阱一次性：傷害後定身並移除，計入已觸發數
    if (isAmbushTrap) {
      if (!unit.isDead() && !context.state.ougi?.isControlImmune(unit.id)) svc.buff.applyBuff(unit.id, StatusEffect.Rooted, AMBUSH_TRAP_ROOT_TURNS);
      context.state.removeTileEffect(unit.lane, unit.depth);
      context.state.triggeredAmbushTraps += 1;
    }

    if (unit.isDead() && !killedIds.has(unit.id)) {
      killedIds.add(unit.id);
      killed.push(unit);
    }
  }

  // 戰法火格的存在回合（PROG-2-9726）：每輪（玩家戰術階段）-1，歸零移除；沒有 remainingTurns 的是地圖原生火格，永久
  if (context.actingFaction === Faction.Player) {
    for (const effect of Array.from(context.state.tileEffects.values())) {
      if (effect.remainingTurns === undefined) continue;
      effect.remainingTurns -= 1;
      if (effect.remainingTurns <= 0) context.state.removeTileEffect(effect.lane, effect.depth);
    }
  }

  // 毒箭（PROG-2-0766）：所屬陣營的中毒單位在本階段結算
  for (const [unitId, dot] of Array.from(context.state.unitDots)) {
    const unit = context.state.units.get(unitId);
    // 單位被擊殺後會從 units 移除：記錄找不到單位就丟掉，否則會殘留到戰鬥結束（單位 id 重用時還會誤中毒）
    if (!unit) {
      context.state.unitDots.delete(unitId);
      continue;
    }
    if (unit.faction !== context.actingFaction) continue;
    if (unit.isDead()) {
      context.state.unitDots.delete(unitId);
      continue;
    }
    // 依該筆 DOT 自身的比例結算（毒 5%、都督符燃燒 3%；PROG-2-10886 前一律用毒的比例）
    context.applyUnitDamage(unit, dotTickAmount(unit.maxHp, dot.ratio), null, {
      attackerId: null,
      attackerLane: null,
      attackerDepth: null,
      damageSource: 'poison',
      allowDamageLink: false,
    });
    if (!advanceUnitDot(dot)) {
      context.state.unitDots.delete(unitId);
    }
    if (unit.isDead() && !killedIds.has(unit.id)) {
      killedIds.add(unit.id);
      killed.push(unit);
    }
  }

  // 沙漠精力消耗（APT-05，PROG-2-0785）：同陣營本回合站在沙漠的部隊取最大值，主將精力扣一次（暫定）
  let desertDrain = 0;
  for (const [, unit] of context.state.units) {
    if (unit.faction !== context.actingFaction || unit.isDead()) continue;
    desertDrain = Math.max(desertDrain, context.getTerrainVitalityDrain?.(unit) ?? 0);
  }
  const actingGeneral = context.state.getGeneral(context.actingFaction);
  if (actingGeneral && desertDrain > 0) {
    const before = actingGeneral.vitality;
    actingGeneral.vitality = Math.max(0, actingGeneral.vitality - desertDrain);
    if (actingGeneral.vitality !== before) {
      svc.event.emit(EVENT_NAMES.GeneralVitalityChanged, { faction: context.actingFaction, vitality: actingGeneral.vitality, maxVitality: actingGeneral.maxVitality, before });
    }
  }

  for (const dead of killed) {
    if (dead.id === context.playerGeneralUnitId) {
      context.onGeneralUnitKilled(Faction.Player, svc);
    } else if (dead.id === context.enemyGeneralUnitId) {
      context.onGeneralUnitKilled(Faction.Enemy, svc);
    }
    context.onUnitKilled(dead, null, svc);
  }
}

/**
 * 火燒偷襲戰掠奪（戰法場景規格書 B-3，PROG-2-1462）：我方回合結束時站在火攻格 = 佔領 = 掠奪成功，
 * 每格一次，補給、武器材料、教官經驗寫入 Stage_Salvage（PROG-2-1509）。場景戰法只由玩家發動（B-1），敵方不掠奪。
 */
/**
 * 擊破落石（峽谷落石戰，PROG-2-1583 暫定）：我方回合開始，我方部隊同列前後相鄰的落石格被擊破，
 * 移除封鎖並把掉落寫入 Stage_Salvage；相鄰的碎石格則只清開、沒有掉落（PROG-2-9376）。
 */
function breakRockSlideTiles(context: BattleTileEffectPhaseContext, svc: ReturnType<typeof services>): void {
  if (context.actingFaction !== Faction.Player) return;
  const random = context.random ?? (() => svc.session.randomSource());
  for (const [, unit] of context.state.units) {
    if (unit.faction !== Faction.Player || unit.isDead()) continue;
    for (const depth of [unit.depth - 1, unit.depth + 1]) {
      const effect = context.state.getTileEffect(unit.lane, depth);
      if (effect?.state !== 'hazard-rock') continue;
      // 碎石先清開、不給掉落（PROG-2-9376）：碎石鋪在落石前一格且一踩就被推回，
      // 不清掉的話部隊永遠站不到落石旁，中間三路整場破不了石、雙方打不到
      if (effect.notes === ROCK_DEBRIS_TILE_NOTE) { context.state.removeTileEffect(unit.lane, depth); continue; }
      if (effect.notes !== ROCK_SLIDE_TILE_NOTE) continue;
      context.state.removeTileEffect(unit.lane, depth);
      context.state.recoveredRockSlides += 1;
      gainSalvage(context, svc, { lane: unit.lane, depth, source: 'rock-slide', gain: scaleSalvageGain(rollRockBreakGain(random), playerLuckMultiplier(context)) });
    }
  }
}

/** 水門佔領（PROG-2-1863 暫定）：我方回合，我方部隊站在水門格上即佔領，移除水門並入帳情報與補給 */
function captureFloodgates(context: BattleTileEffectPhaseContext, svc: ReturnType<typeof services>): void {
  if (context.actingFaction !== Faction.Player) return;
  for (const [, unit] of context.state.units) {
    if (unit.faction !== Faction.Player || unit.isDead()) continue;
    if (context.state.getTileEffect(unit.lane, unit.depth)?.notes !== FLOODGATE_TILE_NOTE) continue;
    context.state.removeTileEffect(unit.lane, unit.depth);
    context.state.capturedFloodgates += 1;
    gainSalvage(context, svc, { lane: unit.lane, depth: unit.depth, source: 'floodgate', gain: scaleSalvageGain(floodgateCaptureGain(), playerLuckMultiplier(context)) });
  }
}

/** 入帳 Stage_Salvage 並通知畫面飄金色字（戰法系統 §H-3，PROG-2-1852） */
function gainSalvage(context: BattleTileEffectPhaseContext, svc: ReturnType<typeof services>, event: StageSalvageGainedEvent): void {
  addStageSalvage(context.state.stageSalvage, event.gain);
  svc.event.emit(EVENT_NAMES.StageSalvageGained, event);
}

/** 我方主將運勢的掠奪倍率（PROG-2-1606） */
function playerLuckMultiplier(context: BattleTileEffectPhaseContext): number {
  return luckSalvageMultiplierOf(context.state.getGeneral?.(Faction.Player)?.luk);
}

function plunderFireRaidTiles(context: BattleTileEffectPhaseContext, svc: ReturnType<typeof services>): void {
  if (context.actingFaction !== Faction.Player || context.state.battleTactic !== BattleTactic.FireAttack) return;
  const random = context.random ?? (() => svc.session.randomSource());
  for (const [, unit] of context.state.units) {
    if (unit.faction !== Faction.Player || unit.isDead()) continue;
    const effect = context.state.getTileEffect(unit.lane, unit.depth);
    if (effect?.state !== 'hazard-fire' || effect.notes !== FIRE_RAID_TILE_NOTE) continue;
    const key = `${unit.lane},${unit.depth}`;
    if (context.state.plunderedTiles.has(key)) continue;
    context.state.plunderedTiles.add(key);
    gainSalvage(context, svc, { lane: unit.lane, depth: unit.depth, source: 'fire-raid', gain: scaleSalvageGain(rollFirePlunderGain(random), playerLuckMultiplier(context)) });
  }
}
