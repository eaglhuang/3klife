// @spec-source → 戰場部署系統.md (doc_spec_0040)、demo_技術架構.md (doc_tech_0015)；PROG-2-1429 依建檔紀錄補標出處
import { EVENT_NAMES, Faction, TroopType } from '../../../core/config/Constants';
import { BATTLE_FRONT_DEPTH } from '../../BattleTypes';
import { services } from '../../../core/managers/ServiceLoader';
import type { TroopUnit } from '../../../core/models/TroopUnit';
import type { BattleState } from '../../models/BattleState';
import { tallyHealsAllies, tallySiegeMultiplierOf } from '../../shared/TallyPassive';
import { applySceneCatapult, sceneSiegeDamageMultiplierOf } from '../../shared/BattleTacticBehavior';
import { BattleTurnManager } from '../BattleTurnManager';
import type { SkillExecutionResult } from '../../../shared/SkillRuntimeContract';
import { gainedHealAmount } from '../../shared/HealShieldFeedback';

const FORWARD_DIR: Record<Faction, number> = {
  [Faction.Player]: 1,
  [Faction.Enemy]: -1,
};


export interface BattleSpecialResolvePhaseContext {
  readonly state: BattleState;
  readonly actingFaction: Faction;
  readonly turnManager: BattleTurnManager;
  castEnemySeedTactic(battleSkillId: string | null, tacticId?: string | null, targetUnitUid?: string | null): SkillExecutionResult;
  /** 敵方選技（PROG-2-0918）：回傳本回合要施放的戰法；null 時退回武將主技能 */
  chooseEnemyTactic?(): { tacticId: string; battleSkillId: string; targetUnitUid?: string } | null;
  /** 敵方本回合是否不放戰法（PROG-2-1466，低 IQ 或難度表禁用）；true 時 SP 保留 */
  shouldEnemyHoldTactic?(): boolean;
  /**
   * 敵方有戰法可選、但評分後沒有值得放的（全 0 分或中 IQ 無傷害）時為 true（PROG-2-9848）：
   * 規格要求此時改普攻，不再退回武將主技能硬放；SP 保留。沒有戰法槽時為 false，仍用主技能。
   */
  enemyTacticDeclined?(): boolean;
  /** 敵將戰法施放成功後扣計謀點（裁決 11/23） */
  spendEnemyTacticPoints?(tacticId: string | null): void;
  /** 守城戰敵方每隊工兵每回合投石扣我方城寨（PROG-2-9429）；非守城或未設定為 0 */
  defenseEngineerBombard?: number;
}

export function executeBattleSpecialResolvePhase(context: BattleSpecialResolvePhaseContext): void {
  const svc = services();
  const currentTurn = svc.battle.getSnapshot().turn;

  for (const [, unit] of context.state.units) {
    if (unit.faction !== context.actingFaction) {
      continue;
    }
    // 常山女騎（PROG-2-1526）沿用醫療兵治療
    if (unit.type === TroopType.Medic || tallyHealsAllies(unit)) {
      resolveMedic(unit, context.state, svc);
    }
    // 先登（PROG-2-1579 暫定）：非工兵也能在前線攻城，傷害 × 攻城倍率
    if (unit.type === TroopType.Engineer || tallySiegeMultiplierOf(unit) > 1) {
      resolveEngineer(unit, context.state, svc);
    }
    // 投石機（攻城戰，PROG-2-1596）：工兵不論站位，每回合轟擊城牆區
    if (unit.type === TroopType.Engineer) applySceneCatapult(unit, context.state);
  }
  resolveDefenseBombard(context, svc);

  const enemyGeneral = context.state.enemyGeneral;
  if (
    context.actingFaction === Faction.Enemy
    && enemyGeneral?.canUseSkill()
    && context.turnManager.canEnemyAutoCastSkill(currentTurn)
    && !(context.shouldEnemyHoldTactic?.() ?? false)
  ) {
    const chosen = context.chooseEnemyTactic?.() ?? null;
    const declined = !chosen && (context.enemyTacticDeclined?.() ?? false);
    const result = declined ? { applied: false } as SkillExecutionResult : context.castEnemySeedTactic(
      chosen?.battleSkillId ?? enemyGeneral.skillId ?? enemyGeneral.battlePrimarySkillId ?? null,
      chosen?.tacticId ?? null,
      chosen?.targetUnitUid ?? null,
    );
    if (result.applied) {
      context.spendEnemyTacticPoints?.(chosen?.tacticId ?? null);
      context.turnManager.markEnemyAutoSkillUsed(currentTurn);
      enemyGeneral.currentSp = 0;
      svc.event.emit(EVENT_NAMES.GeneralSpChanged, {
        faction: Faction.Enemy,
        sp: enemyGeneral.currentSp,
        maxSp: enemyGeneral.maxSp,
      });
      svc.event.emit(EVENT_NAMES.GeneralSkillUsed, {
        faction: Faction.Enemy,
        skillName: result.battleSkillId,
        generalName: enemyGeneral.name,
      });
    }
  }
}

/** 守城投石（PROG-2-9429）：敵方工兵活著就不論站位扣我方城寨，整回合合併一次扣、一次通知 */
function resolveDefenseBombard(context: BattleSpecialResolvePhaseContext, svc: ReturnType<typeof services>): void {
  const perEngineer = context.defenseEngineerBombard ?? 0;
  const state = context.state;
  if (perEngineer <= 0 || context.actingFaction !== Faction.Enemy || state.siegeDefender !== Faction.Player) return;
  let engineers = 0;
  for (const [, unit] of state.units) {
    if (unit.faction === Faction.Enemy && unit.type === TroopType.Engineer && !unit.isDead()) engineers += 1;
  }
  if (engineers === 0 || state.playerFortressHp <= 0) return;
  state.playerFortressHp = Math.max(0, state.playerFortressHp - perEngineer * engineers);
  svc.event.emit(EVENT_NAMES.FortressDamaged, { faction: Faction.Player, hp: state.playerFortressHp });
}

function resolveMedic(medic: TroopUnit, state: BattleState, svc: ReturnType<typeof services>): void {
  const dir = FORWARD_DIR[medic.faction];
  const checks = [
    { lane: medic.lane, depth: medic.depth - dir },
    { lane: medic.lane - 1, depth: medic.depth },
    { lane: medic.lane + 1, depth: medic.depth },
  ];

  for (const { lane, depth } of checks) {
    const cell = state.getCell(lane, depth);
    if (!cell?.occupantId) continue;

    const ally = state.units.get(cell.occupantId);
    if (!ally || ally.faction !== medic.faction || ally.currentHp >= ally.getEffectiveMaxHp()) continue;

    const amount = svc.formula.calculateHeal(ally.getEffectiveMaxHp());
    // 飄字顯示實際回復量（溢出不計，PROG-2-10760）；回血數值仍是原來的 amount
    const gained = gainedHealAmount(ally.currentHp, ally.getEffectiveMaxHp(), amount);
    ally.heal(amount);
    svc.event.emit(EVENT_NAMES.UnitHealed, {
      unitId: ally.id,
      amount: gained,
      hp: ally.currentHp,
      sourceId: medic.id,
      lane: ally.lane,
      depth: ally.depth,
    });
  }
}

function resolveEngineer(engineer: TroopUnit, state: BattleState, svc: ReturnType<typeof services>): void {
  if (engineer.depth !== BATTLE_FRONT_DEPTH[engineer.faction]) return;

  const FORTRESS_DMG = 30 * tallySiegeMultiplierOf(engineer) * sceneSiegeDamageMultiplierOf(engineer, state);
  if (engineer.faction === Faction.Player) {
    state.enemyFortressHp = Math.max(0, state.enemyFortressHp - FORTRESS_DMG);
    svc.event.emit(EVENT_NAMES.FortressDamaged, { faction: Faction.Enemy, hp: state.enemyFortressHp });
  } else {
    state.playerFortressHp = Math.max(0, state.playerFortressHp - FORTRESS_DMG);
    svc.event.emit(EVENT_NAMES.FortressDamaged, { faction: Faction.Player, hp: state.playerFortressHp });
  }
}