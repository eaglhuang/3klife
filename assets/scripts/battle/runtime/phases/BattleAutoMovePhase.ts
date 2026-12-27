// @spec-source → 戰場部署系統.md (doc_spec_0040)、demo_技術架構.md (doc_tech_0015)；PROG-2-1429 依建檔紀錄補標出處
import { BattleTactic, EVENT_NAMES, Faction, GAME_CONFIG, StatusEffect, TerrainType, TroopType } from '../../../core/config/Constants';
import { services } from '../../../core/managers/ServiceLoader';
import type { TroopUnit } from '../../../core/models/TroopUnit';
import type { BattleState } from '../../models/BattleState';
import { BattleTurnManager } from '../BattleTurnManager';
import { resolveBattleTacticBehavior } from '../../shared/BattleTacticBehavior';
import { applyAptitudeMove } from '../../../core/systems/BattleAptitude';
import { forestMoveBonusFor } from '../../../core/systems/FactorTacticLinkage';
import { forcedMoveBlockedDamageRatio, resolveForcedMove } from '../../shared/ForcedMoveTile';
import { resolveGhostPath, type GhostPathCell } from '../../shared/GhostMovePath';
import { hasGhostMove, tallyTerrainMoveBonusOf, tallyTileMoveDeltaOf, canTrampleOver } from '../../shared/TallyPassive';
import { findPikeInterceptor } from '../../shared/TroopCounterTactics';
import { battleZocField, type ZocField } from '../../shared/ZoneOfControl';
import { POISON_MOVE_PENALTY } from '../../shared/BuffStackHeal';

const FORWARD_DIR: Record<Faction, number> = {
  [Faction.Player]: 1,
  [Faction.Enemy]: -1,
};

/**
 * 單回合自動前進格數上限（具名常數，方便日後調整）。
 * 原因：實機騎兵在平原一回合可從深度 0 衝到深度 6（基礎移動 + 地形 + 適性等加成疊加且無上限），
 * 幾乎一回合橫越全場，玩家看不懂也沒有應對空間。上限套在所有加成算完之後，對整回合累計生效，
 * 我方與敵方一致。被擊退、強制位移（forcedMove）、技能瞬移不計入，只限制一般自動前進。
 * 數值來源：GAME_CONFIG.maxMoveCellsPerTurn（Constants.ts）。此處轉出供測試引用。
 */
export const MAX_MOVE_CELLS_PER_TURN: number = GAME_CONFIG.maxMoveCellsPerTurn;

export interface BattleAutoMovePhaseContext {
  readonly state: BattleState;
  readonly actingFaction: Faction;
  readonly turnManager: BattleTurnManager;
  consumeTileBuff(unit: TroopUnit): void;
  getFactionUnits(faction: Faction): TroopUnit[];
  isCellMovementBlocked(lane: number, depth: number): boolean;
  isGeneralUnit(unitId: string): boolean;
  /** 主將適性給的移動修正（PROG-2-0080）；不提供時視為 0 */
  getAptitudeMoveDelta?(unit: TroopUnit): number;
  getAptitudeMoveSetTo?(unit: TroopUnit): number | null;
  /** 位移受阻的傷害（GRD-03，PROG-2-0577）；不提供時受阻只停下、不扣血 */
  applyForcedMoveDamage?(unit: TroopUnit, damage: number): void;
  /** 七進七出穿透敵格的傷害（PROG-2-0776）；不提供時穿透不扣血 */
  applyGhostPassDamage?(target: TroopUnit, damage: number): void;
  /** 槍兵攔截的那一擊；不提供時只停下、不扣血 */
  resolvePikeIntercept?(pike: TroopUnit, cavalry: TroopUnit, arrived: boolean): void;
}

export function executeBattleAutoMovePhase(context: BattleAutoMovePhaseContext): void {
  const svc = services();
  const units = context.getFactionUnits(context.actingFaction);
  units.sort((a, b) => {
    const depthDelta = context.actingFaction === Faction.Player
      ? b.depth - a.depth
      : a.depth - b.depth;
    if (depthDelta !== 0) {
      return depthDelta;
    }
    return a.lane - b.lane;
  });

  // 移動階段中敵方不動，壓制區整個階段算一次（FORM-09，PROG-2-2130）
  const zocField = resolveZocField(context);
  for (const unit of units) {
    const alreadyHeld = pikeInterceptorOf(unit, svc, context) !== null;
    stepMoveUnit(unit, svc, context, zocField);
    if (unit.isDead()) continue;
    const pike = pikeInterceptorOf(unit, svc, context);
    if (pike) context.resolvePikeIntercept?.(pike, unit, !alreadyHeld);
  }
}

/** 正攔著這隊騎兵的敵方槍兵；主將棋子不攔人也不被攔 */
function pikeInterceptorOf(unit: TroopUnit, svc: ReturnType<typeof services>, context: BattleAutoMovePhaseContext): TroopUnit | null {
  if (unit.type !== TroopType.Cavalry || context.isGeneralUnit(unit.id)) return null;
  const foe = unit.faction === Faction.Player ? Faction.Enemy : Faction.Player;
  return findPikeInterceptor(unit, context.getFactionUnits(foe)
    .filter((p) => p.type === TroopType.Pikeman && !context.isGeneralUnit(p.id) && !svc.buff.hasBuff(p.id, StatusEffect.Stun)));
}

function resolveZocField(context: BattleAutoMovePhaseContext): ZocField {
  const presserFaction = context.actingFaction === Faction.Player ? Faction.Enemy : Faction.Player;
  const sources = context.getFactionUnits(presserFaction)
    .filter((unit) => !unit.isDead() && context.isGeneralUnit(unit.id));
  return battleZocField(context.state.battleTactic, context.state.getGeneral(presserFaction), context.state.getGeneral(context.actingFaction), sources);
}

function stepMoveUnit(
  unit: TroopUnit,
  svc: ReturnType<typeof services>,
  context: BattleAutoMovePhaseContext,
  zocField: ZocField,
): void {
  unit.chargeCells = 0;
  // 剛部署的部隊當回合就行動（使用者 2026-11-17 定案「先部署、後行動」，PROG-2-9397 取代 PROG-2-9048 的原地待命）
  if (svc.buff.hasBuff(unit.id, StatusEffect.Stun)) {
    unit.isShieldWallActive = false;
    return;
  }
  if (svc.buff.hasBuff(unit.id, StatusEffect.Rooted)) {
    return;
  }
  // 守城戰來攻主將駐守後方本陣不前進（PROG-2-9429）；玩家仍可打過去擊殺
  if (context.state.siegeDefender === Faction.Player && unit.faction === Faction.Enemy && context.isGeneralUnit(unit.id)) {
    return;
  }

  const dir = FORWARD_DIR[unit.faction];
  // 中毒移動 -1（doc_spec_0359 §3，PROG-2-9720）
  const poisonPenalty = context.state.unitDots.has(unit.id) ? POISON_MOVE_PENALTY : 0;
  const slowPenalty = (svc.buff.hasBuff(unit.id, StatusEffect.Slow) ? 1 : 0) + poisonPenalty;
  // 疾行（PROG-2-1600 暫定）：移動 +1，以負懲罰計
  const hasteBonus = svc.buff.hasBuff(unit.id, StatusEffect.Haste) ? 1 : 0;
  const tacticMoveRange = resolveBattleTacticBehavior(context.state.battleTactic).getEffectiveMoveRange(unit, context.state);
  const isFloodBattle = context.state.battleTactic === BattleTactic.FloodAttack;
  const baseMoveRange = isFloodBattle
    ? 1
    : applyAptitudeMove(tacticMoveRange, context.getAptitudeMoveDelta?.(unit) ?? 0, context.getAptitudeMoveSetTo?.(unit) ?? null);
  let remainingMoveBudget = Math.max(0, baseMoveRange - slowPenalty + hasteBonus);
  if (!isFloodBattle) {
    // 神威符無視地形（PROG-2-1576）：減移動的格子效果對它無效
    remainingMoveBudget += tallyTileMoveDeltaOf(unit, resolveTileMoveRangeDelta(context.state, unit.lane, unit.depth));
    // 林地適性（PROG-2-0584）：站在林地且有 forest-move-bonus 的部隊移動力 +1
    const cell = context.state.getCell(unit.lane, unit.depth);
    remainingMoveBudget += forestMoveBonusFor(cell?.terrain ?? TerrainType.Plain, unit.factorEffects);
    // 虎符地形特化（丹陽山地、吳國水域，PROG-2-1433）：站在指定地形時移動力 +2
    remainingMoveBudget += tallyTerrainMoveBonusOf(unit, cell?.terrain ?? TerrainType.Plain);
  }
  // 所有加成算完後套單回合上限（PROG-2-9052）
  remainingMoveBudget = Math.min(remainingMoveBudget, MAX_MOVE_CELLS_PER_TURN);

  if (hasGhostMove(unit)) {
    stepGhostMoveUnit(unit, remainingMoveBudget, svc, context);
    return;
  }

  // unit.chargeCells 為本回合已實際走過的格數（踐踏計 2、換位計 1、一般前進計 1），
  // 地形回饋可能在途中加回移動力，因此以實際格數作為硬上限
  while (remainingMoveBudget > 0 && unit.chargeCells < MAX_MOVE_CELLS_PER_TURN) {
    // 旁邊有敵方武將棋子就停下來打（PROG-2-9340）；旁邊的小兵不理（troopEngageAdjacent 已關）
    if (hasFlankingEnemy(unit, dir, context)) break;
    // 槍兵攔截：走進攔截範圍就停；本來就在範圍內的騎兵，每回合仍可推進 1 格
    if (unit.chargeCells > 0 && pikeInterceptorOf(unit, svc, context)) break;
    const nextDepth = unit.depth + dir;
    const nextCell = context.state.getCell(unit.lane, nextDepth);
    if (!nextCell) break;
    if (context.isCellMovementBlocked(unit.lane, nextDepth)) break;

    // 擋路的敵軍交給下方處理（踐踏、盾牆）；空格與友軍格才因壓制停下
    const nextZoc = zocField.at(unit.lane, nextDepth);
    const nextOccupant = nextCell.occupantId ? context.state.units.get(nextCell.occupantId) : null;
    const enemyAhead = !!nextOccupant && nextOccupant.faction !== unit.faction;
    if (nextZoc.blocksEntry && !enemyAhead) break;

    if (nextCell.occupantId) {
      const blocker = context.state.units.get(nextCell.occupantId)!;

      // 巨型踐踏（南蠻，PROG-2-1578）：越過敵方步兵，落在後一格（需空著且可通行），花 1 點移動力
      if (canTrampleOver(unit, blocker) && unit.chargeCells + 2 <= MAX_MOVE_CELLS_PER_TURN) {
        const landDepth = nextDepth + dir;
        const landCell = context.state.getCell(unit.lane, landDepth);
        const landZoc = zocField.at(unit.lane, landDepth);
        if (landCell && !landCell.occupantId && !context.isCellMovementBlocked(unit.lane, landDepth) && !landZoc.blocksEntry) {
          const fromDepth = unit.depth;
          context.state.getCell(unit.lane, fromDepth)!.occupantId = null;
          unit.moveTo(unit.lane, landDepth);
          landCell.occupantId = unit.id;
          unit.chargeCells += 2;
          svc.event.emit(EVENT_NAMES.UnitMoved, {
            unitId: unit.id,
            lane: unit.lane,
            depth: landDepth,
            fromLane: unit.lane,
            fromDepth,
            ghostMove: true,
          });
          context.turnManager.markUnitMoved(unit.id);
          context.consumeTileBuff(unit);
          remainingMoveBudget -= 1 + landZoc.extraCost;
          remainingMoveBudget += applyTileEffectOnEnter(unit, dir, svc, context);
          if (unit.isDead()) return;
          continue;
        }
      }

      if (
        blocker.faction === unit.faction
        && context.isGeneralUnit(unit.id)
        && !context.isGeneralUnit(blocker.id)
        && context.turnManager.canUseGeneralSwap(unit.faction)
      ) {
        const previousLane = unit.lane;
        const previousDepth = unit.depth;

        context.state.getCell(previousLane, previousDepth)!.occupantId = blocker.id;
        nextCell.occupantId = unit.id;

        blocker.moveTo(previousLane, previousDepth);
        unit.moveTo(unit.lane, nextDepth);
        unit.chargeCells += 1;
        context.turnManager.markGeneralSwapUsed(unit.faction);

        svc.event.emit(EVENT_NAMES.UnitMoved, {
          unitId: blocker.id,
          lane: blocker.lane,
          depth: blocker.depth,
          fromLane: unit.lane,
          fromDepth: nextDepth,
          isSwapPassenger: true,
          swapPartnerId: unit.id,
        });
        context.turnManager.markUnitMoved(blocker.id);
        svc.event.emit(EVENT_NAMES.UnitMoved, {
          unitId: unit.id,
          lane: unit.lane,
          depth: unit.depth,
          fromLane: previousLane,
          fromDepth: previousDepth,
          swapWithUnitId: blocker.id,
          swapDuration: 2.0,
          swapPassengerFromLane: blocker.lane,
          swapPassengerFromDepth: nextDepth,
          swapPassengerToLane: previousLane,
          swapPassengerToDepth: previousDepth,
        });
        context.turnManager.markUnitMoved(unit.id);

        context.consumeTileBuff(unit);
        remainingMoveBudget -= 1 + nextZoc.extraCost;
        remainingMoveBudget += applyTileEffectOnEnter(unit, dir, svc, context);
        if (unit.isDead()) return;
        continue;
      }

      if (blocker.faction !== unit.faction && unit.type === TroopType.Shield) {
        unit.isShieldWallActive = true;
      }
      break;
    }

    const prevLane = unit.lane;
    const prevDepth = unit.depth;
    context.state.getCell(unit.lane, unit.depth)!.occupantId = null;
    unit.moveTo(unit.lane, nextDepth);
    nextCell.occupantId = unit.id;
    unit.chargeCells += 1;
    svc.event.emit(EVENT_NAMES.UnitMoved, {
      unitId: unit.id,
      lane: unit.lane,
      depth: nextDepth,
      fromLane: prevLane,
      fromDepth: prevDepth,
    });
    context.turnManager.markUnitMoved(unit.id);
    context.consumeTileBuff(unit);
    remainingMoveBudget -= 1 + nextZoc.extraCost;
    remainingMoveBudget += applyTileEffectOnEnter(unit, dir, svc, context);
    // 位移受阻傷害可能讓單位陣亡：不再拿死掉的單位走下一步
    if (unit.isDead()) return;
  }
}

/** 接敵判定用的相鄰格：斜前方兩格、側面兩格（正前方由原本的擋路邏輯處理）。 */
const FLANK_OFFSETS: ReadonlyArray<{ dl: number; forward: number }> = [{ dl: -1, forward: 1 }, { dl: 1, forward: 1 }, { dl: -1, forward: 0 }, { dl: 1, forward: 0 }];

/**
 * 一般部隊的斜前方或側面是否有「該停下來打」的敵軍。
 * 設計（使用者 2026-11-17 裁示）：正旁邊（同一排左右）是敵方武將棋子 → 停下來主動打（troopEngageAdjacentGeneral）；
 * 斜前方的武將不擋路：能不能走到它旁邊仍由壓制區（FORM-09）決定，停在斜角時攻擊階段照樣打得到它；
 * 旁邊是敵方小兵 → 不理、照走，小兵對小兵只打同一路正面（troopEngageAdjacent 維持關閉）。
 * 武將棋子自己不受這個限制。
 */
function hasFlankingEnemy(unit: TroopUnit, dir: number, context: BattleAutoMovePhaseContext): boolean {
  if (context.isGeneralUnit(unit.id)) return false;
  if (!GAME_CONFIG.troopEngageAdjacent && !GAME_CONFIG.troopEngageAdjacentGeneral) return false;
  const tactic = resolveBattleTacticBehavior(context.state.battleTactic);
  return FLANK_OFFSETS.some(({ dl, forward }) => {
    const occupantId = context.state.getCell(unit.lane + dl, unit.depth + forward * dir)?.occupantId;
    const occupant = occupantId ? context.state.units.get(occupantId) : undefined;
    return !!occupant && !occupant.isDead() && occupant.faction !== unit.faction
      && (context.isGeneralUnit(occupant.id) ? GAME_CONFIG.troopEngageAdjacentGeneral && forward === 0 : GAME_CONFIG.troopEngageAdjacent)
      && !tactic.isFactionHiddenFrom(unit.faction, occupant.faction, context.state);
  });
}

/**
 * 七進七出（Ghost_Move）：沿前進方向找最遠的有效終點，穿過敵軍不停下，每個穿過的敵軍各扣一次傷害。
 * 終點必須空；路徑上有岩石或友軍、或終點被佔時縮短，都無效時原地不動（PM 暫定裁定）。
 */
function stepGhostMoveUnit(
  unit: TroopUnit,
  moveBudget: number,
  svc: ReturnType<typeof services>,
  context: BattleAutoMovePhaseContext,
): void {
  const dir = FORWARD_DIR[unit.faction];
  const path: GhostPathCell[] = [];
  for (let step = 1; step <= moveBudget; step++) {
    const depth = unit.depth + dir * step;
    const cell = context.state.getCell(unit.lane, depth);
    if (!cell) break;
    const occupant = cell.occupantId ? context.state.units.get(cell.occupantId) : undefined;
    path.push({
      lane: unit.lane,
      depth,
      occupantFaction: occupant?.faction ?? null,
      blocksMovement: context.isCellMovementBlocked(unit.lane, depth),
    });
  }

  for (let length = path.length; length > 0; length--) {
    const result = resolveGhostPath(path.slice(0, length), unit.faction);
    if (result.blocked) continue;

    const destination = path[length - 1];
    const prevLane = unit.lane;
    const prevDepth = unit.depth;
    context.state.getCell(prevLane, prevDepth)!.occupantId = null;
    unit.moveTo(unit.lane, destination.depth);
    context.state.getCell(unit.lane, unit.depth)!.occupantId = unit.id;
    svc.event.emit(EVENT_NAMES.UnitMoved, {
      unitId: unit.id,
      lane: unit.lane,
      depth: unit.depth,
      fromLane: prevLane,
      fromDepth: prevDepth,
      ghostMove: true,
    });
    context.turnManager.markUnitMoved(unit.id);
    context.consumeTileBuff(unit);

    if (context.applyGhostPassDamage) {
      const passDamage = Math.round(unit.getEffectiveAttack());
      for (const passed of result.passedEnemyCells) {
        const target = context.state.units.get(context.state.getCell(passed.lane, passed.depth)!.occupantId!);
        if (target && passDamage > 0) context.applyGhostPassDamage(target, passDamage);
      }
    }
    applyTileEffectOnEnter(unit, dir, svc, context);
    return;
  }
}

function applyTileEffectOnEnter(
  unit: TroopUnit,
  moveDir: number,
  svc: ReturnType<typeof services>,
  context: BattleAutoMovePhaseContext,
): number {
  const effect = context.state.getTileEffect(unit.lane, unit.depth);
  if (!effect?.forcedMoveSteps) {
    return resolveTileMoveRangeDelta(context.state, unit.lane, unit.depth);
  }

  const pushDir = effect.forcedMoveDirection === 'backward' ? -moveDir : moveDir;
  forceMoveUnit(unit, pushDir, effect.forcedMoveSteps, svc, context, `${effect.state}:enter`);
  return resolveTileMoveRangeDelta(context.state, unit.lane, unit.depth);
}

function forceMoveUnit(
  unit: TroopUnit,
  dir: number,
  steps: number,
  svc: ReturnType<typeof services>,
  context: BattleAutoMovePhaseContext,
  reason: string,
): void {
  if (dir !== 1 && dir !== -1) return;
  // 先算出要推幾格、是否受阻（GRD-03 純邏輯）；受阻傷害依剩餘步數計
  const plan = resolveForcedMove(unit.depth, dir, steps, (depth) => {
    const cell = context.state.getCell(unit.lane, depth);
    return !cell || !!cell.occupantId || context.isCellMovementBlocked(unit.lane, depth);
  });

  for (let index = 0; index < plan.movedSteps; index++) {
    const nextDepth = unit.depth + dir;
    const nextCell = context.state.getCell(unit.lane, nextDepth)!;
    const prevLane = unit.lane;
    const prevDepth = unit.depth;
    context.state.getCell(unit.lane, unit.depth)!.occupantId = null;
    unit.moveTo(unit.lane, nextDepth);
    nextCell.occupantId = unit.id;
    svc.event.emit(EVENT_NAMES.UnitMoved, {
      unitId: unit.id,
      lane: unit.lane,
      depth: unit.depth,
      fromLane: prevLane,
      fromDepth: prevDepth,
      forcedMove: true,
      forcedMoveReason: reason,
    });
    context.turnManager.markUnitMoved(unit.id);
  }

  if (plan.blocked && context.applyForcedMoveDamage) {
    const ratio = forcedMoveBlockedDamageRatio(plan.remainingSteps);
    const damage = Math.round(unit.maxHp * ratio);
    if (damage > 0) context.applyForcedMoveDamage(unit, damage);
  }
}

function resolveTileMoveRangeDelta(state: BattleState, lane: number, depth: number): number {
  return state.getTileEffect(lane, depth)?.moveRangeDelta ?? 0;
}