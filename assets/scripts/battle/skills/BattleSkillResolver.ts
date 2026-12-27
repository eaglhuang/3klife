// @spec-source → 戰法系統.md (doc_spec_0038)；PROG-2-1429 依建檔紀錄補標出處
import type { FormationZone } from '../shared/FormationZone';
import { Faction, StatusEffect, TerrainType, Weather } from '../../core/config/Constants';
import { GeneralUnit } from '../../core/models/GeneralUnit';
import { TroopUnit } from '../../core/models/TroopUnit';
import type { BattleSkillRequest, SkillExecutionResult } from '../../shared/SkillRuntimeContract';
import type { BattleSkillCellRef } from './BattleSkillTargetSelector';
import type { SummonSpec } from '../shared/SummonRule';

export interface BattleSkillExecutionContext {
  getFactionUnits(faction: Faction): TroopUnit[];
  getOpposingUnits(casterFaction: Faction): TroopUnit[];
  getBoardCells(): BattleSkillCellRef[];
  getUnit(unitId: string): TroopUnit | null;
  getCasterGeneral(casterFaction: Faction): GeneralUnit | null;
  /** 回復所屬陣營武將的精力（對酒當歌）：回復精力上限 × ratio，封頂；有武將回 true。舊測試 context 可不提供 */
  restoreFactionVitality?(faction: Faction, ratio: number): boolean;
  /** 立刻多打一次普通攻擊（坐斷東南）；舊測試 context 可不提供 */
  resolveBasicAttack?(attacker: TroopUnit, defender: TroopUnit): void;
  /** 直接扣某陣營主將的生命；舊測試 context 可不提供 */
  damageGeneral?(faction: Faction, damage: number): void;
  /** 主將免費多放一次主戰法（建安風骨）：不扣計謀點、SP、精力；有生效回 true */
  castFreeTactic?(faction: Faction, targetUnitUid: string): boolean;
  getTerrain(lane: number, depth: number): TerrainType;
  /** 是否已進入破釜沉舟殘局（FORM-06，PROG-2-1992）；舊測試 context 可不提供，視為未進入 */
  isLastSpurt?(): boolean;
  /** 該陣營主將體力是否已耗盡（FORM-07）；舊測試不提供時視為未耗盡 */
  isStaminaExhausted?(faction: Faction): boolean;
  /** 施放者所在格（PROG-2-0756：衝鋒判定直線用）；舊測試 context 可不提供，視為無衝鋒 */
  getCasterCell?(casterFaction: Faction): { lane: number; depth: number } | null;
  /** 施放者的射程上限（林地 D 視野受限，PROG-2-0789）；沒有上限時為 null */
  getCasterRangeCap?(casterFaction: Faction): number | null;
  /** 目前戰場天氣（PROG-2-0406：火計大風 ×2）；舊測試 context 可不提供，視為晴天 */
  getWeather?(): Weather;
  /** 目前戰鬥回合數（PROG-2-0773：威震華夏首回合加倍用）；舊測試 context 可不提供，視為非首回合 */
  getTurnNumber?(): number;
  /** 戰場種子亂數源（爆擊擲骰用）；舊測試 context 可不提供，視為不擲骰 */
  randomSource?(): number;
  /** 施放者的戰場單位 id（PROG-2-0761：防禦區陣亡即移除用）；舊測試 context 可不提供 */
  getCasterUnitId?(casterFaction: Faction): string | null;
  /** 站位上的持續防禦區倍率（PROG-2-0761）；舊測試 context 可不提供，視為 1 */
  getDefenseZoneMultiplier?(unit: TroopUnit): number;
  /** 場景對目標承受火計傷害的倍率（火燒偷襲戰我方火抗，PROG-2-1459）；舊測試 context 可不提供，視為 1 */
  getSceneFireDamageTakenMultiplier?(unit: TroopUnit): number;
  /** 新增持續防禦區（PROG-2-0761） */
  addFormationZone?(zone: FormationZone): void;
  /** 位移：目標格是否可站立（PROG-2-0767）；舊測試 context 可不提供，視為不可位移 */
  isCellFreeForPush?(lane: number, depth: number): boolean;
  /** 位移：格子是否為每回合扣血的危險地形（力量推入，PROG-2-1608）；舊測試 context 可不提供 */
  isHazardCell?(lane: number, depth: number): boolean;
  /** 位移：把單位搬到新格（PROG-2-0767） */
  pushUnitTo?(unit: TroopUnit, lane: number, depth: number): void;
  /** 對單位施加持續傷害（毒箭，PROG-2-0766）；舊測試 context 可不提供 */
  addUnitDot?(unit: TroopUnit, ratio: number, turns: number, kind?: 'poison' | 'burn'): void;
  /** 把指定格設為火場等持續傷害格（PROG-2-0757）；舊測試 context 可不提供 */
  setTileHazard?(cell: { lane: number; depth: number }, damagePerTurn: number): void;
  /** 對單位施加燃燒（PROG-2-9726；疊層沿用 BuffStackHeal）；舊測試 context 可不提供 */
  addUnitBurn?(unit: TroopUnit): void;
  /** 戰法格子特效（火計、水計）：施放命中的格子要播哪種格子 hook；舊測試 context 可不提供 */
  emitGridVfx?(kind: 'grid-fire' | 'grid-water-ripple', cell: { lane: number; depth: number }): void;
  /** 戰法分組特效命中格（PROG-2-10138）：施放成功後送出受影響單位所在格，View 蓄力結束時播命中特效 */
  emitTacticHit?(skillId: string, group: string, cells: ReadonlyArray<{ lane: number; depth: number }>): void;
  applyDamage(unit: TroopUnit, damage: number, casterFaction: Faction): void;
  healUnit(unit: TroopUnit, amount: number, casterFaction: Faction): void;
  applyBuff(unit: TroopUnit, effect: StatusEffect, turns: number): void;
  registerDamageLink(primaryUnit: TroopUnit, linkedUnits: TroopUnit[], shareRatio: number, battleSkillId: string): void;
  registerCounterReaction(targetUnit: TroopUnit, battleSkillId: string, counterRatio: number, statusTurns: number, triggers: number, meleeOnly: boolean): void;
  registerActionReset(targetUnit: TroopUnit, battleSkillId: string, firstHitMultiplier: number, extraActions: number): void;
  emitSkillEffect(skillId: string, casterFaction: Faction): void;
  /** 把敵兵控制為施放者陣營 turns 回合（PROG-2-1335 挾天子令）；舊測試 context 可不提供 */
  controlUnit?(unit: TroopUnit, casterFaction: Faction, turns: number): boolean;
  /** 復活施放者陣營的一名陣亡兵（PROG-2-1334 唯才是舉）；沒有可復活的兵或沒有空格時回 null；舊測試 context 可不提供 */
  reviveFallenFriendly?(casterFaction: Faction, hpRatio: number): TroopUnit | null;
  /**
   * 生成一隊召喚物（PROG-2-10253，doc_spec_1359）：由戰場控制器以民兵規格建立、標記施放者與到期回合、本回合不可行動；
   * 格子由呼叫端（SummonSkillResolver）依 pickSummonCell 選好。失敗回 null；舊測試 context 可不提供。
   */
  spawnSummon?(casterFaction: Faction, spec: SummonSpec, lane: number, depth: number, casterUnitId: string | null): TroopUnit | null;
}

export interface BattleSkillResolver {
  canResolve(request: BattleSkillRequest): boolean;
  execute(request: BattleSkillRequest, context: BattleSkillExecutionContext): SkillExecutionResult;
}
