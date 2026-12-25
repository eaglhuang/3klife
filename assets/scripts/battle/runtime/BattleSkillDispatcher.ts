// @spec-source → 戰法系統.md (doc_spec_0038)、戰場部署系統.md (doc_spec_0040)；PROG-2-1429 依建檔紀錄補標出處
import { BURN_CONFIG, BURN_STATUS_ID } from '../shared/BurnStatus';
import { mergeUnitDot } from '../shared/UnitDot';
import { POISON_STATUS_ID } from '../shared/StatusEffectLabel';
import { igniteUnit } from './BurnIgnite';
import {
  EVENT_NAMES,
  Faction,
  GAME_CONFIG,
  StatusEffect,
  TerrainType,
} from '../../core/config/Constants';
import { TroopUnit } from '../../core/models/TroopUnit';
import type { GeneralUnit } from '../../core/models/GeneralUnit';
import type { SummonSpec } from '../shared/SummonRule';
import { BattleState } from '../models/BattleState';
import { BattleCombatResolver } from './BattleCombatResolver';
import { isBattleSkillImplemented, resolveBattleSkillProfile, resolveBattleSkillTargetMode } from '../skills/BattleSkillProfiles';
import { WEATHER_RESTRICTION_TOAST, checkTacticWeather } from '../../core/systems/WeatherTacticRestriction';
import { evaluateCasterTacticConditions, type TacticCondition, type TacticConditionResult } from '../../core/systems/TacticCondition';
import { canPerformAction, spendUltimateVitality, vitalityBandOf, type BattleActionKind } from '../../core/systems/VitalityBattleGate';
import { BattleSkillSourceTranslator } from '../skills/adapters/BattleSkillSourceTranslator';
import type { BattleSkillExecutionContext } from '../skills/BattleSkillResolver';
import { BattleSkillExecutor } from '../skills/BattleSkillExecutor';
import { createDefaultBattleSkillExecutor } from '../skills/BattleSkillResolverFactory';
import { zoneDefenseMultiplier, type FormationZone } from '../shared/FormationZone';
import { isFixedTileState, tileStateRuleOf } from '../shared/TileStateRules';
import { terrainAttackRangeCapOf } from '../../core/systems/TerrainTroopRules';
import {
  BattleSkillTargetMode,
  BattleSkillTiming,
  SkillSourceType,
  type BattleSkillRequest,
  type SkillExecutionResult,
} from '../../shared/SkillRuntimeContract';
import { services } from '../../core/managers/ServiceLoader';
import { battleTr } from '../../core/managers/BattleTr';
import { ultimateDisplayName } from '../shared/UltimateNameLabel';
import { dispatchSpecialRule, type SpecialRuleDispatchResult } from '../skills/special/SpecialRuleDispatch';
import type { UltimateSpecialRuleDef } from '../../shared/SkillRuntimeContract';
import { isControlEffect, selfBurstBlocksEffect, startSelfBurst } from '../shared/SelfBurstWindow';
import { startTeamAura, teamAuraResistsDebuff } from '../shared/TeamAura';
import { resolveTeamRecover } from '../shared/TeamRecover';
import { MORALE_DURATION_TURNS } from '../shared/Morale';
import { dispelPick, dispelShieldPct, enemyMassDebuffParamsOf, massDebuffStatusesFor, massDebuffTargets, startEnemyMassDebuff } from '../shared/EnemyMassDebuff';
import { SKILL_PUSH_REASON } from '../shared/HeldPush';
import { ultimateAttackOf } from '../../core/systems/UltimateDamage';
import { ultimateCastLine, ultimateVitalityLowLine } from '../../core/systems/UltimateScriptLines';

export const TACTIC_CONDITION_BLOCKED_LINE = '戰法條件未達成，無法發動';
export const ULTIMATE_USED_LINE = '此奧義本場已施放過';
export const RETREAT_BLOCKED_LINE = '本回合撤退失敗，無法行動';
/** 精力耗盡（非究極奧義的戰法）擋下時的戰報／吐司字；畫面端經 fixedLineText 換成當前語系 */
export const VITALITY_EXHAUSTED_LINE = '精力耗盡，無法發動戰法';
import { sceneFireDamageTakenOf } from '../shared/BattleTacticBehavior';
import { markPendingComboUltimate } from '../shared/ComboCutinCap';
import { consumeOugiNullify, ougiAddedEffectOf, ougiHintLine, ougiTextEffectOf, type OugiEffectInput } from './OugiTextEffects';
import { COMBO_ULTIMATE_MULTIPLIER, comboUltimateLogLine, findComboUltimate } from '../shared/ComboUltimate';
import { ANCESTRAL_SPIRIT_LOG, ancestralSpiritAttackOf, isOutnumbered } from '../shared/AncestralSpirit';

export interface GeneralSkillCastOptions {
  tacticId?: string | null;
  /** 奧義的 ultimate id（用來查精力成本；同一戰法可對應多個奧義，只能靠 ultimateId 區分） */
  ultimateId?: string | null;
  battleSkillId?: string | null;
  targetMode?: BattleSkillTargetMode;
  targetUnitUid?: string | null;
  targetTileId?: string | null;
  /** 由副將施放（使用者裁決 2026-12-22）：精力、能力值、每場一次都算在他身上；不給就是該陣營主將 */
  casterGeneral?: GeneralUnit | null;
  /** 被擋下時不跳提示（副將同一個原因本場只提示一次） */
  quietBlock?: boolean;
}

export interface BattleSkillDispatcherContext {
  readonly state: BattleState;
  readonly combatResolver: BattleCombatResolver;
  getPlayerGeneralUnitId(): string | null;
  getEnemyGeneralUnitId(): string | null;
  /** 戰法的 tcond 條件表（TAC-07）；查不到或沒有條件時回 undefined，視為無條件 */
  getTacticConditions?(tacticId: string): readonly TacticCondition[] | undefined;
  /** 奧義的精力成本比例（例如 0.05 = 5%）；查不到時不扣精力 */
  getUltimateVitalityCostPct?(ultimateId: string): number | undefined;
  /** 撤退失敗、本回合鎖定行動的單位（PROG-2-0441）；未提供時視為沒有鎖定 */
  isUnitActionBlocked?(unitId: string): boolean;
  /** 奧義的槽位與主屬性（PROG-2-0927）；查不到時不套用奧義攻擊基準 */
  getUltimateDamageDef?(ultimateId: string): { slot?: number; scalingStat?: string | null; name?: string } | undefined;
  /** 奧義 base_power 表（NumericalConfig.Ult_Base_Power）；未載入時不套用（PROG-2-0927） */
  getUltBasePowerTable?(): Readonly<Record<string, number>> | undefined;
  /** 部隊的來源武將模板 id（虎符 sourceTemplateId）；組合奧義判定搭檔用（PROG-2-1588） */
  getUnitSourceGeneralId?(unitId: string): string | null;
  /** 祖先成名奧義的戰法 id（英靈附體，PROG-2-1603）；查不到回 null，沿用本體奧義 */
  getAncestorSignatureSkillId?(ancestorTemplateId: string | null): string | null;
  /** 奧義的 USPECIAL 特殊規則（ULT-10，PROG-2-1978）；查不到或沒填回 undefined，不走特殊規則 */
  getUltimateSpecialRule?(ultimateId: string): UltimateSpecialRuleDef | null | undefined;
  /** 團隊回復的已損 HP 比例（PM 11/22）；未提供視為 0 */
  getUltimateTeamHealMissingRatio?(ultimateId: string): number | undefined;
  /** 生成召喚物（PROG-2-10253）；未提供時召喚招式施放失敗 */
  spawnSummon?(casterFaction: Faction, spec: SummonSpec, lane: number, depth: number, casterUnitId: string | null): TroopUnit | null;
}

/** 負責技能分發與執行上下文建立（seed tactic、direct skill、skill request 執行、context builder） */
export class BattleSkillDispatcher {
  private readonly skillExecutor: BattleSkillExecutor = createDefaultBattleSkillExecutor();
  /** 本場已生效的奧義（陣營:ultimateId）；E-9 每場戰鬥每個奧義限用 1 次（PROG-2-1451） */
  private readonly usedUltimates = new Set<string>();
  /** 本場已發動英靈附體的陣營（PROG-2-1587，每場一次） */
  private readonly ancestralSpiritUsed = new Set<Faction>();
  /** 施放期間的副將；null 代表由主將施放。只在 withDeputyCaster 內有值 */
  private deputyCaster: GeneralUnit | null = null;
  private quietBlock = false;
  /** 上一次施放被「曲有誤周郎顧」看破：資源照扣，但不套任何後續效果 */
  private lastCastNullified = false;

  constructor(
    private readonly context: BattleSkillDispatcherContext,
    private readonly skillSourceTranslator: BattleSkillSourceTranslator,
  ) {}

  /**
   * 根據武將的 skillId 分發至具體技能實作。
   * 若 resolver 判定沒有合法 target，回傳 applied=false，呼叫端不可先扣 SP。
   */
  public dispatchDirectBattleSkill(
    skillId: string | null,
    sourceType: SkillSourceType,
    casterFaction: Faction,
    options: GeneralSkillCastOptions = {},
  ): SkillExecutionResult {
    const deputy = options.casterGeneral ?? null;
    if (!deputy) return this.dispatchDirect(skillId, sourceType, casterFaction, options);
    this.deputyCaster = deputy;
    this.quietBlock = options.quietBlock === true;
    try {
      return this.dispatchDirect(skillId, sourceType, casterFaction, options);
    } finally {
      this.deputyCaster = null;
      this.quietBlock = false;
    }
  }

  /** 該陣營這次的施放者：副將施放期間是副將，其餘是主將 */
  private casterGeneralOf(faction: Faction): GeneralUnit | null {
    return this.deputyCaster && this.deputyCaster.faction === faction ? this.deputyCaster : this.context.state.getGeneral(faction);
  }

  private dispatchDirect(
    skillId: string | null,
    sourceType: SkillSourceType,
    casterFaction: Faction,
    options: GeneralSkillCastOptions,
  ): SkillExecutionResult {
    if (!skillId) {
      return {
        requestId: `${casterFaction}:missing-skill`,
        battleSkillId: 'missing-skill',
        applied: false,
        blockedReason: 'missing-skill-id',
        deltas: [],
        battleLogLines: ['Missing general skill id'],
      };
    }
    const general = this.casterGeneralOf(casterFaction);
    if (!general) {
      return {
        requestId: `${casterFaction}:${skillId}`,
        battleSkillId: skillId,
        applied: false,
        blockedReason: 'missing-caster-general',
        deltas: [],
        battleLogLines: [`Missing caster general for ${skillId}`],
      };
    }

    if (this.context.state.ougi.silenced.has(casterFaction) && (sourceType === SkillSourceType.Ultimate || sourceType === SkillSourceType.SeedTactic)) {
      return { requestId: `${general.id}:${skillId}`, battleSkillId: skillId, applied: false, blockedReason: 'silenced', deltas: [], battleLogLines: [`${skillId}:silenced`] };
    }
    const result = this.executeBattleSkillRequest(this.buildDirectRequest(general.id, skillId, sourceType, casterFaction, options));
    // 自身爆發家族奧義施放成功後開窗（SYS-SKILL-ULT-0001）；非爆發奧義 startSelfBurst 原樣回傳
    if (result.applied && options.ultimateId && !this.lastCastNullified) {
      const state = this.context.state;
      const before = state.getSelfBurst(casterFaction);
      const after = startSelfBurst(before, options.ultimateId);
      state.setSelfBurst(casterFaction, after);
      if (after && after !== before) {
        services().event.emit(EVENT_NAMES.SelfBurstChanged, {
          faction: casterFaction, phase: 'started', ultimateId: after.ultimateId, turns: after.remainingTurns,
        });
      }
      // 全隊增益家族（SYS-SKILL-ULT-0002）：同家族逐欄取高不疊加
      // 團隊回復家族（SYS-SKILL-ULT-0003）：施放當下對我方存活單位補血、淨化、回士氣、加護盾
      this.applyTeamRecover(casterFaction, options.ultimateId);
      const auraBefore = state.getTeamAura(casterFaction);
      const auraAfter = startTeamAura(auraBefore, options.ultimateId);
      state.setTeamAura(casterFaction, auraAfter);
      if (auraAfter && auraAfter !== auraBefore) {
        services().event.emit(EVENT_NAMES.TeamAuraChanged, {
          faction: casterFaction, phase: 'started', ultimateId: auraAfter.ultimateId, turns: auraAfter.remainingTurns,
        });
      }
      // 敵方全體減益家族（SYS-SKILL-ULT-0004）：對敵方陣營掛持續層、附加狀態、驅散增益
      this.applyEnemyMassDebuff(casterFaction, options.ultimateId);
      // USPECIAL 白名單特殊規則（ULT-10，PROG-2-1978）：奧義定義有 specialRule 才生效
      this.applyUltimateSpecialRule(casterFaction, options.ultimateId, options.targetUnitUid ?? null);
    }
    return result;
  }

  /** 依奧義定義套用 USPECIAL 規則；白名單外或沒填 specialRule 不生效 */
  public applyUltimateSpecialRule(casterFaction: Faction, ultimateId: string, targetUnitUid: string | null = null): SpecialRuleDispatchResult {
    const casterUnitId = casterFaction === Faction.Player ? this.context.getPlayerGeneralUnitId() : this.context.getEnemyGeneralUnitId();
    return dispatchSpecialRule(this.context.getUltimateSpecialRule?.(ultimateId), {
      state: this.context.state, casterFaction, casterUnitId, targetUnitUid, ultimateId,
    });
  }

  private applyEnemyMassDebuff(casterFaction: Faction, ultimateId: string): void {
    const params = enemyMassDebuffParamsOf(ultimateId);
    if (!params) return;
    const state = this.context.state;
    const svc = services();
    const opponent = casterFaction === Faction.Player ? Faction.Enemy : Faction.Player;
    const foes = Array.from(state.units.values())
      .filter((u) => u.faction === opponent)
      .map((u) => ({ id: u.id, unit: u, isDead: () => u.isDead(), effects: svc.buff.getBuffs(u.id).map((b) => b.effect) }));
    const targets = massDebuffTargets(foes, params, params.targetCount !== undefined ? svc.session.randomSource() : 0);
    let dispelled = 0;
    targets.forEach((t, i) => {
      if (params.dispel) {
        const cleared: StatusEffect[] = [];
        for (const effect of dispelPick(t.effects)) {
          if (svc.buff.removeBuff(t.id, effect)) cleared.push(effect);
        }
        dispelled += cleared.length;
        if (cleared.length > 0) svc.event.emit(EVENT_NAMES.BuffCleansed, { unitId: t.id, effects: cleared, source: 'dispel' });
      }
      for (const effect of massDebuffStatusesFor(params, i)) {
        // 與單體 debuff 同規則：爆發免控、全隊抗性先判
        if (selfBurstBlocksEffect(state.getSelfBurst(opponent), effect)) continue;
        if (state.ougi.isControlImmune(t.id) && isControlEffect(effect)) continue;
        if (teamAuraResistsDebuff(state.getTeamAura(opponent), effect, svc.session.randomSource())) continue;
        svc.buff.applyBuff(t.id, effect, params.statusTurns);
        svc.event.emit(EVENT_NAMES.BuffApplied, { unitId: t.id, effect, turns: params.statusTurns });
      }
    });
    // 司馬懿高平陵變：驅散數轉為我方全體護盾，護盾不疊加取較大者
    const shieldPct = dispelShieldPct(params, dispelled);
    if (shieldPct > 0) {
      for (const ally of Array.from(state.units.values())) {
        if (ally.faction !== casterFaction || ally.isDead()) continue;
        const before = ally.shield;
        ally.shield = Math.max(ally.shield, Math.floor(ally.getEffectiveMaxHp() * shieldPct));
        this.emitShieldGranted(ally, ally.shield - before);
      }
    }
    const before = state.getMassDebuff(opponent);
    const after = startEnemyMassDebuff(before, ultimateId);
    state.setMassDebuff(opponent, after);
    if (after && after !== before) {
      svc.event.emit(EVENT_NAMES.MassDebuffChanged, { faction: opponent, phase: 'started', debuff: after });
    }
  }

  /** 護盾實際增加才發 ShieldGranted（PROG-2-10760）；沒增加（已有更大護盾）不發 */
  private emitShieldGranted(unit: TroopUnit, amount: number): void {
    if (!(amount > 0)) return;
    services().event.emit(EVENT_NAMES.ShieldGranted, { unitId: unit.id, amount, lane: unit.lane, depth: unit.depth });
  }

  private applyTeamRecover(casterFaction: Faction, ultimateId: string): void {
    const buff = services().buff;
    const allies = Array.from(this.context.state.units.values()).filter((u) => u.faction === casterFaction && !u.isDead());
    const byId = new Map(allies.map((u) => [u.id, u]));
    const outcomes = resolveTeamRecover(ultimateId, allies.map((u) => ({
      id: u.id,
      currentHp: u.currentHp,
      maxHp: u.getEffectiveMaxHp(),
      morale: u.morale,
      effects: buff.getBuffs(u.id).map((b) => b.effect),
    })), this.context.getUltimateTeamHealMissingRatio?.(ultimateId) ?? 0);
    for (const o of outcomes) {
      const unit = byId.get(o.id)!;
      // 實際回復量（溢出不計）：治療飄字與 UnitHealed 都用這個數字（PROG-2-10760）
      const hpBefore = unit.currentHp;
      if (o.healed > 0) unit.heal(o.healed);
      const gained = unit.currentHp - hpBefore;
      if (gained > 0) {
        services().event.emit(EVENT_NAMES.UnitHealed, {
          unitId: unit.id,
          amount: gained,
          hp: unit.currentHp,
          sourceId: this.casterGeneralOf(casterFaction)?.id ?? 'unknown',
          lane: unit.lane,
          depth: unit.depth,
          teamRecover: true,
        });
      }
      if (o.moraleGained > 0) {
        unit.morale += o.moraleGained;
        unit.moraleTurns = MORALE_DURATION_TURNS;
      }
      // 護盾不疊加：取較大者
      const shieldBefore = unit.shield;
      unit.shield = Math.max(unit.shield, o.shield);
      this.emitShieldGranted(unit, unit.shield - shieldBefore);
      const cleared = o.cleansed.filter((effect) => buff.removeBuff(unit.id, effect));
      if (cleared.length > 0) services().event.emit(EVENT_NAMES.BuffCleansed, { unitId: unit.id, effects: cleared, source: 'team-recover' });
    }
    if (outcomes.length) {
      services().event.emit(EVENT_NAMES.TeamRecovered, { faction: casterFaction, ultimateId, outcomes });
    }
  }

  public dispatchSeedTactic(
    casterFaction: Faction,
    options: GeneralSkillCastOptions = {},
  ): SkillExecutionResult {
    const general = this.context.state.getGeneral(casterFaction);
    if (!general) {
      return {
        requestId: `${casterFaction}:missing-seed-general`,
        battleSkillId: options.battleSkillId ?? 'missing-seed-skill',
        applied: false,
        blockedReason: 'missing-caster-general',
        deltas: [],
        battleLogLines: ['Missing caster general for seed tactic'],
      };
    }

    const request = this.buildSeedRequest(general, casterFaction, options);

    if (request) {
      return this.executeBattleSkillRequest(request);
    }

    return this.dispatchDirectBattleSkill(
      options.battleSkillId ?? general.skillId ?? general.battlePrimarySkillId ?? null,
      SkillSourceType.SeedTactic,
      casterFaction,
      options,
    );
  }

  private buildDirectRequest(
    generalTemplateId: string,
    skillId: string,
    sourceType: SkillSourceType,
    casterFaction: Faction,
    options: GeneralSkillCastOptions,
  ): BattleSkillRequest {
    return {
      sourceType,
      ownerUid: casterFaction,
      generalTemplateId,
      battleSkillId: skillId,
      ultimateId: options.ultimateId ?? null,
      targetMode: options.targetMode ?? resolveBattleSkillTargetMode(skillId, BattleSkillTargetMode.EnemyAll),
      timing: BattleSkillTiming.ActiveCast,
      targetUnitUid: options.targetUnitUid ?? null,
      targetTileId: options.targetTileId ?? null,
    };
  }

  private buildSeedRequest(general: GeneralUnit, casterFaction: Faction, options: GeneralSkillCastOptions): BattleSkillRequest | null {
    return this.skillSourceTranslator.buildSeedTacticRequest(general, casterFaction, {
      tacticId: options.tacticId ?? null,
      battleSkillId: options.battleSkillId ?? general.skillId ?? general.battlePrimarySkillId ?? null,
      targetMode: options.targetMode,
      targetUnitUid: options.targetUnitUid ?? null,
      targetTileId: options.targetTileId ?? null,
    });
  }

  /**
   * 放招前預覽用（唯讀）：回傳「現在按下去」會送進執行器的請求，含奧義攻擊基準與組合奧義倍率。
   * 天氣、戰法條件或殼戰法擋下時回 null；不扣資源、不發事件、不記已使用。
   */
  public planPreviewRequest(
    casterFaction: Faction,
    sourceType: SkillSourceType,
    skillId: string,
    options: GeneralSkillCastOptions = {},
  ): BattleSkillRequest | null {
    const general = this.context.state.getGeneral(casterFaction);
    if (!general) return null;
    const request = (sourceType === SkillSourceType.SeedTactic ? this.buildSeedRequest(general, casterFaction, options) : null)
      ?? this.buildDirectRequest(general.id, skillId, sourceType, casterFaction, options);
    if (!isBattleSkillImplemented(request.battleSkillId)) return null;
    if (!checkTacticWeather(resolveBattleSkillProfile(request.battleSkillId)?.tags ?? [], this.context.state.weather).allowed) return null;
    // 文字效果奧義不走共用戰法結算，用共用戰法算出來的預覽會是錯的
    if (ougiTextEffectOf(request.ultimateId)) return null;
    if (!this.checkTacticConditions(request).ok) return null;
    const usedKey = this.usedUltimateKey(request);
    if (usedKey && this.usedUltimates.has(usedKey)) return null;
    return this.withUltimateModifiers(request).request;
  }

  /** 奧義攻擊基準＋組合奧義倍率；combo 只有真的加乘時才有值（戰報用它組四語文案） */
  private withUltimateModifiers(request: BattleSkillRequest): { request: BattleSkillRequest; combo: ReturnType<typeof findComboUltimate> } {
    const combo = this.findCombo(request);
    const base = this.withUltimateAttack(request);
    if (!combo || base.ultimateAttack == null) return { request: base, combo: null };
    return { request: { ...base, ultimateAttack: Math.floor(base.ultimateAttack * COMBO_ULTIMATE_MULTIPLIER) }, combo };
  }

  /** 英靈附體的虛影請求（不判斷本場用過沒有以外的任何副作用）；不觸發回 null。units 為施放後的場上單位 */
  public planAncestralEcho(request: BattleSkillRequest, units: Iterable<TroopUnit>): BattleSkillRequest | null {
    if (request.sourceType !== SkillSourceType.Ultimate) return null;
    const general = this.resolveCasterGeneral(request);
    if (!general || this.ancestralSpiritUsed.has(general.faction)) return null;
    if (!isOutnumbered(units, general.faction)) return null;
    const spiritAttack = ancestralSpiritAttackOf(request.ultimateAttack);
    if (spiritAttack === null) return null;
    const ancestorSkillId = this.context.getAncestorSignatureSkillId?.(general.ancestorTemplateId ?? null) ?? null;
    return { ...request, ultimateAttack: spiritAttack, battleSkillId: ancestorSkillId ?? request.battleSkillId };
  }

  public executeBattleSkillRequest(request: BattleSkillRequest): SkillExecutionResult {
    // 殼戰法（TRP-15 殼 profile，效果未實作）：不進執行器、不扣任何資源
    if (!isBattleSkillImplemented(request.battleSkillId)) {
      return {
        requestId: `${request.ownerUid}:${request.battleSkillId}`,
        battleSkillId: request.battleSkillId,
        applied: false,
        blockedReason: 'not-implemented',
        deltas: [],
        battleLogLines: [],
      };
    }
    // 天氣強約束（PROG-2-0406）：火計在雨／霧／雷暴禁用，不扣任何資源、不進入執行器
    const weatherCheck = checkTacticWeather(resolveBattleSkillProfile(request.battleSkillId)?.tags ?? [], this.context.state.weather);
    if (!weatherCheck.allowed) {
      return {
        requestId: `${request.ownerUid}:${request.battleSkillId}`,
        battleSkillId: request.battleSkillId,
        applied: false,
        blockedReason: 'weather-restricted',
        deltas: [],
        battleLogLines: [weatherCheck.reason ?? WEATHER_RESTRICTION_TOAST],
      };
    }
    // 戰法條件（TCOND，PROG-2-0573）：兵種／天氣／鄰格全部成立才發動，不成立同樣不扣資源
    const conditionCheck = this.checkTacticConditions(request);
    if (!conditionCheck.ok) {
      this.noticeBlockedForPlayer(request, TACTIC_CONDITION_BLOCKED_LINE);
      return {
        requestId: `${request.ownerUid}:${request.battleSkillId}`,
        battleSkillId: request.battleSkillId,
        applied: false,
        blockedReason: 'condition-restricted',
        deltas: [],
        battleLogLines: [TACTIC_CONDITION_BLOCKED_LINE],
      };
    }
    // 每場戰鬥每個奧義限用 1 次（E-9，PROG-2-1451）：已生效過的奧義擋下，不扣資源
    const usedKey = this.usedUltimateKey(request);
    if (usedKey && this.usedUltimates.has(usedKey)) {
      this.noticeBlockedForPlayer(request, ULTIMATE_USED_LINE);
      return {
        requestId: `${request.ownerUid}:${request.battleSkillId}`,
        battleSkillId: request.battleSkillId,
        applied: false,
        blockedReason: 'ultimate-used',
        deltas: [],
        battleLogLines: [ULTIMATE_USED_LINE],
      };
    }
    // 撤退失敗鎖回合（PROG-2-0441）：本回合撤退失敗的部隊不能發動戰法或奧義，不扣資源
    if (this.context.isUnitActionBlocked?.(request.ownerUid)) {
      this.noticeBlockedForPlayer(request, RETREAT_BLOCKED_LINE);
      return {
        requestId: `${request.ownerUid}:${request.battleSkillId}`,
        battleSkillId: request.battleSkillId,
        applied: false,
        blockedReason: 'action-blocked',
        deltas: [],
        battleLogLines: [RETREAT_BLOCKED_LINE],
      };
    }
    // 精力軟懲罰（LIFE-10，PROG-2-0426）：依施放者武將的精力區間擋下奧義或種子戰法，不扣資源
    const vitalityCheck = this.checkVitalityGate(request);
    if (!vitalityCheck.allowed) {
      this.noticeBlockedForPlayer(request, vitalityCheck.reason);
      return {
        requestId: `${request.ownerUid}:${request.battleSkillId}`,
        battleSkillId: request.battleSkillId,
        applied: false,
        blockedReason: 'vitality-restricted',
        deltas: [],
        battleLogLines: [vitalityCheck.reason],
      };
    }
    const { request: ultimateRequest, combo } = this.withUltimateModifiers(request);
    const executed = this.executeEffect(ultimateRequest);
    const comboLine = combo && executed.applied
      ? comboUltimateLogLine(combo, (key, ...args) => services().i18n.t(key, ...args))
      : null;
    const result = comboLine ? { ...executed, battleLogLines: [comboLine, ...executed.battleLogLines] } : executed;
    if (result.applied && request.sourceType === SkillSourceType.Ultimate) {
      this.spendUltimateCost(request);
      if (usedKey) this.usedUltimates.add(usedKey);
      const announced = this.withUltimateCastLine(request, result);
      const hint = this.lastCastNullified ? null : ougiHintLine(request.ultimateId);
      if (hint) services().event.emit(EVENT_NAMES.BattleSkillNotice, hint);
      if (comboLine) {
        services().event.emit(EVENT_NAMES.BattleSkillNotice, comboLine);
        markPendingComboUltimate(); // 只給畫面層限制 cut-in 時長，不影響結算
      }
      return this.lastCastNullified ? announced : this.tryAncestralSpirit(ultimateRequest, announced);
    }
    return result;
  }

  /** 看破 → 文字效果奧義（依 ultimateId）→ 共用戰法執行器 */
  private executeEffect(request: BattleSkillRequest): SkillExecutionResult {
    const context = this.buildBattleSkillExecutionContext();
    const { state } = this.context;
    const faction = this.resolveCasterGeneral(request)?.faction ?? (request.ownerUid as Faction);
    const nullified = consumeOugiNullify(state, faction, request);
    this.lastCastNullified = !!nullified;
    if (nullified) return nullified;
    const effect = request.sourceType === SkillSourceType.Ultimate ? ougiTextEffectOf(request.ultimateId) : null;
    const added = !effect && request.sourceType === SkillSourceType.Ultimate ? ougiAddedEffectOf(request.ultimateId) : null;
    if (!effect && !added) return this.skillExecutor.execute(request, context);
    const playerUnitId = this.context.getPlayerGeneralUnitId();
    const enemyUnitId = this.context.getEnemyGeneralUnitId();
    const input: OugiEffectInput = {
      request, context, state, faction,
      generalUnitId: faction === Faction.Player ? playerUnitId : enemyUnitId,
      enemyGeneralUnitId: faction === Faction.Player ? enemyUnitId : playerUnitId,
    };
    if (effect) return effect(input);
    const result = this.skillExecutor.execute(request, context);
    if (result.applied) added?.(input);
    return result;
  }

  /**
   * 奧義攻擊基準（PROG-2-0927）：依奧義槽位的 base_power 與施放者主屬性算出 ultimateAttack。
   * 查不到定義、表未載入或主屬性規格未定時不設定，沿用一般傷害路徑。
   */
  private withUltimateAttack(request: BattleSkillRequest): BattleSkillRequest {
    if (request.sourceType !== SkillSourceType.Ultimate || !request.ultimateId) return request;
    const def = this.context.getUltimateDamageDef?.(request.ultimateId);
    const table = this.context.getUltBasePowerTable?.();
    const caster = this.resolveCasterGeneral(request);
    if (!def || def.slot === undefined || !table || !caster) return request;
    // 奧義升級等級（PROG-2-1251）進傷害公式的 ult_level（PROG-2-1451）
    const ultLevel = caster.ultimateSlots.find((slot) => slot.ultimateId === request.ultimateId)?.ultLevel;
    const attack = ultimateAttackOf(def.slot, table, def.scalingStat, { str: caster.str, int: caster.int }, ultLevel);
    return attack === null ? request : { ...request, ultimateAttack: attack };
  }

  /** 被擋下的原因只給玩家看；AI 被擋下時會改選別招，不寫戰報（PROG-2-1781） */
  private noticeBlockedForPlayer(request: BattleSkillRequest, line: string): void {
    if (this.quietBlock || this.resolveCasterGeneral(request)?.faction !== Faction.Player) return;
    services().event.emit(EVENT_NAMES.BattleSkillNotice, line);
  }

  /** 奧義系統 §G 施放句（PROG-2-1780）：放在日誌最前面，接著才是傷害結算 */
  private withUltimateCastLine(request: BattleSkillRequest, result: SkillExecutionResult): SkillExecutionResult {
    const caster = this.resolveCasterGeneral(request);
    if (!request.ultimateId || !caster) return result;
    const def = this.context.getUltimateDamageDef?.(request.ultimateId);
    const line = ultimateCastLine({ ultimateId: request.ultimateId, slot: def?.slot, generalName: caster.name, ultimateName: def?.name ? ultimateDisplayName(request.ultimateId, def.name, battleTr) : undefined }, battleTr);
    if (!line) return result;
    services().event.emit(EVENT_NAMES.BattleSkillNotice, line);
    return { ...result, battleLogLines: [line, ...result.battleLogLines] };
  }

  /** 組合奧義（PROG-2-1588 暫定）：施放者是主將，且己方存活部隊的來源武將是組合搭檔 */
  private findCombo(request: BattleSkillRequest) {
    // 組合奧義限主將施放，副將放招不套用
    if (this.deputyCaster || request.sourceType !== SkillSourceType.Ultimate || !this.context.getUnitSourceGeneralId) return null;
    const general = this.resolveCasterGeneral(request);
    if (!general) return null;
    const allies: Array<string | null> = [];
    for (const unit of this.context.state.units.values()) {
      if (unit.faction !== general.faction || unit.isDead()) continue;
      allies.push(this.context.getUnitSourceGeneralId(unit.id));
    }
    return findComboUltimate(general.id, allies);
  }

  /**
   * 英靈附體（PROG-2-1587 暫定）：奧義生效後，若施放方兵力劣勢（存活部隊 < 敵方 70%）且本場未發動，
   * 祖先虛影以 50% 奧義攻擊基準同步再施放一次；不再扣精力。
   */
  private tryAncestralSpirit(request: BattleSkillRequest, result: SkillExecutionResult): SkillExecutionResult {
    const echoRequest = this.planAncestralEcho(request, this.context.state.units.values());
    const general = this.resolveCasterGeneral(request);
    if (!echoRequest || !general) return result;
    this.ancestralSpiritUsed.add(general.faction);
    services().event.emit(EVENT_NAMES.BattleSkillNotice, ANCESTRAL_SPIRIT_LOG);
    const echo = this.skillExecutor.execute(echoRequest, this.buildBattleSkillExecutionContext());
    return {
      ...result,
      deltas: [...result.deltas, ...echo.deltas],
      battleLogLines: [...result.battleLogLines, ANCESTRAL_SPIRIT_LOG, ...echo.battleLogLines],
    };
  }

  /** 新一局戰鬥開始時清空已施放奧義紀錄（BattleController.initBattle 呼叫） */
  public resetUltimateUsage(): void {
    this.usedUltimates.clear();
    this.ancestralSpiritUsed.clear();
  }

  private usedUltimateKey(request: BattleSkillRequest): string | null {
    if (request.sourceType !== SkillSourceType.Ultimate || !request.ultimateId) return null;
    const general = this.resolveCasterGeneral(request);
    if (!general) return null;
    // 主將與副將各算各的：同一招不互相擋
    return this.deputyCaster ? `${general.faction}:${general.id}:${request.ultimateId}` : `${general.faction}:${request.ultimateId}`;
  }

  /** 奧義生效後扣精力（PROG-2-0429）：只在 applied 時扣，被擋或沒有目標不扣 */
  private spendUltimateCost(request: BattleSkillRequest): void {
    if (!request.ultimateId) return;
    const pct = this.context.getUltimateVitalityCostPct?.(request.ultimateId);
    if (pct === undefined) return;
    const general = this.resolveCasterGeneral(request);
    if (!general) return;
    const before = general.vitality;
    general.vitality = spendUltimateVitality(general.vitality, general.maxVitality, pct);
    // 這個事件只帶陣營，畫面會當成主將的精力；副將扣的是自己的，不發
    if (general.vitality !== before && general !== this.deputyCaster) {
      services().event.emit(EVENT_NAMES.GeneralVitalityChanged, { faction: general.faction, vitality: general.vitality, maxVitality: general.maxVitality, before });
    }
  }

  /** 解析施放者所屬武將：有施放者單位用單位陣營；否則 ownerUid 本身即陣營（直接派發） */
  private resolveCasterGeneral(request: BattleSkillRequest) {
    const caster = this.context.state.units.get(request.ownerUid) ?? null;
    const faction = caster?.faction ?? (request.ownerUid as Faction);
    if (faction !== Faction.Player && faction !== Faction.Enemy) return null;
    return this.casterGeneralOf(faction);
  }

  /**
   * 只擋武將發動的奧義與種子戰法；其他來源（虎符、師承、血統等）不在此閘門內。
   * 施放者找不到所屬武將或精力資料時放行，不猜測。
   */
  private checkVitalityGate(request: BattleSkillRequest): { allowed: boolean; reason: string } {
    const action: BattleActionKind | null =
      request.sourceType === SkillSourceType.Ultimate ? 'ultimate-tactic'
        : request.sourceType === SkillSourceType.SeedTactic ? 'active-tactic'
          : null;
    if (!action) return { allowed: true, reason: '' };
    const general = this.resolveCasterGeneral(request);
    if (!general) return { allowed: true, reason: '' };
    const band = vitalityBandOf(general.vitality, general.maxVitality);
    if (canPerformAction(band, action)) return { allowed: true, reason: '' };
    return {
      allowed: false,
      reason: action === 'ultimate-tactic' ? ultimateVitalityLowLine(general.name, battleTr) : VITALITY_EXHAUSTED_LINE,
    };
  }

  /** 施放者的兵種、天氣與鄰格數量組成 tcond 的評估輸入；施放者不在戰場上（武將）時兵種條件略過 */
  /** 給 HUD 用：武將直接施放這個戰法時，第一個沒達成的條件；都達成或沒有條件時回 null（PROG-2-9333） */
  public findUnmetGeneralTacticCondition(faction: Faction, tacticId: string | null): TacticCondition | null {
    if (!tacticId) return null;
    const result = this.checkTacticConditions({ ownerUid: faction, tacticId });
    return result.ok ? null : result.failed;
  }

  private checkTacticConditions(request: Pick<BattleSkillRequest, 'ownerUid' | 'tacticId'>): TacticConditionResult {
    const conditions = request.tacticId ? this.context.getTacticConditions?.(request.tacticId) : undefined;
    if (!conditions || conditions.length === 0) return { ok: true };
    const { state } = this.context;
    const caster = state.units.get(request.ownerUid) ?? null;
    let adjacentAllies = 0;
    let adjacentEnemies = 0;
    if (caster) {
      for (const unit of state.units.values()) {
        if (unit.id === caster.id || unit.currentHp <= 0) continue;
        if (Math.abs(unit.lane - caster.lane) > 1 || Math.abs(unit.depth - caster.depth) > 1) continue;
        if (unit.faction === caster.faction) adjacentAllies += 1;
        else adjacentEnemies += 1;
      }
    }
    return evaluateCasterTacticConditions(conditions, {
      casterTroopType: caster?.type ?? null,
      weather: state.weather,
      adjacentAllies,
      adjacentEnemies,
    });
  }

  /** 位移的落點是否可站：沒有人、且地格狀態不擋進入（實際位移與放招前預覽共用） */
  public isPushTargetFree(lane: number, depth: number, occupied: boolean): boolean {
    return !occupied && !tileStateRuleOf(this.context.state.getTileEffect(lane, depth)).blocksOnEnter;
  }

  public buildBattleSkillExecutionContext(): BattleSkillExecutionContext {
    const { state, combatResolver } = this.context;
    return {
      getFactionUnits: (faction: Faction) => combatResolver.getFactionUnits(faction),
      getOpposingUnits: (casterFaction: Faction) => {
        const targetFaction = casterFaction === Faction.Player ? Faction.Enemy : Faction.Player;
        return combatResolver.getFactionUnits(targetFaction);
      },
      getBoardCells: () => {
        const cells = [] as Array<{ lane: number; depth: number }>;
        for (let lane = 0; lane < GAME_CONFIG.GRID_LANES; lane++) {
          for (let depth = 0; depth < GAME_CONFIG.GRID_DEPTH; depth++) {
            cells.push({ lane, depth });
          }
        }
        return cells;
      },
      getUnit: (unitId: string) => state.units.get(unitId) ?? null,
      getCasterGeneral: (casterFaction: Faction) => this.casterGeneralOf(casterFaction),
      restoreFactionVitality: (faction: Faction, ratio: number) => {
        // 對酒當歌（ULT-08 補缺）：精力回復取整數，封頂精力上限
        const general = state.getGeneral(faction);
        if (!general) return false;
        const before = general.vitality;
        general.vitality = Math.min(general.maxVitality, general.vitality + Math.round(general.maxVitality * ratio));
        if (general.vitality !== before) {
          services().event.emit(EVENT_NAMES.GeneralVitalityChanged, { faction, vitality: general.vitality, maxVitality: general.maxVitality, before });
        }
        return true;
      },
      resolveBasicAttack: (attacker: TroopUnit, defender: TroopUnit) => combatResolver.resolveExtraAttack(attacker, defender, services()),
      damageGeneral: (faction: Faction, damage: number) => {
        const general = state.getGeneral(faction);
        const amount = Math.floor(damage);
        if (!general || general.isDead() || amount <= 0) return;
        general.takeDamage(amount);
        services().event.emit(EVENT_NAMES.GeneralDamaged, { faction, hp: general.currentHp, damage: amount, attackerId: null, wasDodged: false, isCrit: false });
      },
      castFreeTactic: (faction: Faction, targetUnitUid: string) => {
        const general = state.getGeneral(faction);
        const main = general ? this.skillSourceTranslator.resolvePrimarySeedTacticDescriptor(general) : null;
        const battleSkillId = main?.battleSkillId ?? general?.skillId ?? general?.battlePrimarySkillId ?? null;
        if (!battleSkillId) return false;
        const targetMode = main?.targetMode ?? resolveBattleSkillTargetMode(battleSkillId, BattleSkillTargetMode.EnemyAll);
        return this.dispatchSeedTactic(faction, { battleSkillId, targetMode, targetUnitUid, quietBlock: true }).applied;
      },
      getTerrain: (lane: number, depth: number) => state.getCell(lane, depth)?.terrain ?? TerrainType.Plain,
      isLastSpurt: () => state.lastSpurtMode,
      isStaminaExhausted: (faction) => state.isStaminaExhausted(faction),
      getCasterCell: (casterFaction: Faction) => {
        // 武將資料沒有格子座標，改由武將的戰場單位取位置（同 PROG-2-0755 的做法）
        const generalId = casterFaction === Faction.Player
          ? this.context.getPlayerGeneralUnitId()
          : this.context.getEnemyGeneralUnitId();
        const general = generalId ? state.units.get(generalId) : undefined;
        return general ? { lane: general.lane, depth: general.depth } : null;
      },
      getCasterRangeCap: (casterFaction: Faction) => {
        // 林地 D 視野受限（PROG-2-0789）：施放者武將的單位在林地且地形適性 D 時，射程上限 1
        const generalId = casterFaction === Faction.Player
          ? this.context.getPlayerGeneralUnitId()
          : this.context.getEnemyGeneralUnitId();
        const general = generalId ? state.units.get(generalId) : undefined;
        if (!general) return null;
        const terrain = state.getCell(general.lane, general.depth)?.terrain ?? TerrainType.Plain;
        return terrainAttackRangeCapOf(terrain, combatResolver.getUnitAptitude(general).terrain);
      },
      getWeather: () => state.weather,
      getTurnNumber: () => services().battle.getSnapshot().turn,
      randomSource: () => services().session.randomSource(),
      isCellFreeForPush: (lane: number, depth: number) => {
        if (lane < 0 || lane >= GAME_CONFIG.GRID_LANES || depth < 0 || depth >= GAME_CONFIG.GRID_DEPTH) return false;
        const cell = state.getCell(lane, depth);
        return !!cell && this.isPushTargetFree(lane, depth, !!cell.occupantId);
      },
      isHazardCell: (lane: number, depth: number) => {
        const effect = state.getTileEffect(lane, depth);
        return !!effect?.damagePerTurn && tileStateRuleOf(effect).damagesOnTurnEnd;
      },
      pushUnitTo: (unit: TroopUnit, lane: number, depth: number) => {
        const fromLane = unit.lane;
        const fromDepth = unit.depth;
        state.getCell(fromLane, fromDepth)!.occupantId = null;
        unit.moveTo(lane, depth);
        state.getCell(lane, depth)!.occupantId = unit.id;
        services().event.emit(EVENT_NAMES.UnitMoved, {
          unitId: unit.id,
          lane,
          depth,
          fromLane,
          fromDepth,
          forcedMove: true,
          forcedMoveReason: SKILL_PUSH_REASON,
        });
      },
      getCasterUnitId: (casterFaction: Faction) => (casterFaction === Faction.Player
        ? this.context.getPlayerGeneralUnitId()
        : this.context.getEnemyGeneralUnitId()),
      getDefenseZoneMultiplier: (unit: TroopUnit) => zoneDefenseMultiplier(state.getFormationZone(unit.lane, unit.depth), unit.faction),
      getSceneFireDamageTakenMultiplier: (unit: TroopUnit) => sceneFireDamageTakenOf(unit, state),
      addFormationZone: (zone: FormationZone) => state.setFormationZone(zone),
      controlUnit: (unit: TroopUnit, casterFaction: Faction, turns: number) => state.controlUnit(unit, casterFaction, turns),
      reviveFallenFriendly: (casterFaction: Faction, hpRatio: number) => state.reviveFallenUnit(casterFaction, hpRatio),
      spawnSummon: this.context.spawnSummon ? (casterFaction, spec, lane, depth, casterUnitId) => this.context.spawnSummon!(casterFaction, spec, lane, depth, casterUnitId) : undefined,
      addUnitDot: (unit: TroopUnit, ratio: number, turns: number, kind: 'poison' | 'burn' = 'poison') => {
        // 燃燒（都督符，PROG-2-10886）：已在燃燒中就只刷新回合，不再疊一層
        if (kind === 'burn') {
          const burning = state.unitBurns.get(unit.id);
          if (burning) {
            burning.remainingTurns = Math.max(burning.remainingTurns, turns);
            services().event.emit(EVENT_NAMES.BuffApplied, { unitId: unit.id, effect: BURN_STATUS_ID, turns: burning.remainingTurns, stacks: burning.stacks });
            return;
          }
        }
        // 每單位只有一個 DOT 槽：合併而非覆寫，較強的毒不會被較弱的燃燒降級（PROG-2-10886）
        state.unitDots.set(unit.id, mergeUnitDot(state.unitDots.get(unit.id), { unitId: unit.id, ratio, remainingTurns: turns, kind }));
        // PROG-2-9731：毒箭上身也送 BuffApplied（以前只寫狀態表，玩家看不到命中回饋）；由 BattleUIBridge 排進戰鬥動畫佇列
        services().event.emit(EVENT_NAMES.BuffApplied, { unitId: unit.id, effect: kind === 'burn' ? BURN_STATUS_ID : POISON_STATUS_ID, turns });
      },
      setTileHazard: (cell: { lane: number; depth: number }, damagePerTurn: number) => {
        // 固定地形格（掩體、營帳）不被火場覆蓋；暫時性格子狀態則以新的覆蓋舊的
        // 戰法留下的火格有存在回合（PROG-2-9726，battle-burn.json fireTile.durationTurns）
        state.placeFireTile(cell.lane, cell.depth, damagePerTurn, BURN_CONFIG.fireTile.durationTurns, `skill-fire-${cell.lane}-${cell.depth}`, 'skill:hazard-cross');
      },
      addUnitBurn: (unit: TroopUnit) => igniteUnit(state, unit),
      // 火計／水計的格子 hook（PROG-2-9960）：由 View 播 vfx-block 組合；純邏輯層只送事件
      emitGridVfx: (kind, cell) => services().event.emit(EVENT_NAMES.TacticGridVfx, { kind, lane: cell.lane, depth: cell.depth }),
      emitTacticHit: (skillId, group, cells) => services().event.emit(EVENT_NAMES.TacticHitVfx, { skillId, group, cells }),
      applyDamage: (unit: TroopUnit, damage: number, casterFaction: Faction) => {
        const svc = services();
        combatResolver.applyUnitDamage(unit, damage, casterFaction, {
          attackerId: null,
          attackerLane: null,
          attackerDepth: null,
          allowDamageLink: true,
        });
        if (unit.isDead()) {
          if (unit.id === this.context.getPlayerGeneralUnitId()) {
            combatResolver.onGeneralUnitKilled(Faction.Player, svc);
          } else if (unit.id === this.context.getEnemyGeneralUnitId()) {
            combatResolver.onGeneralUnitKilled(Faction.Enemy, svc);
          }
          combatResolver.onUnitKilled(unit, null, svc);
        }
      },
      healUnit: (unit: TroopUnit, amount: number, casterFaction: Faction) => {
        const svc = services();
        unit.heal(amount);
        svc.event.emit(EVENT_NAMES.UnitHealed, {
          unitId: unit.id,
          amount,
          hp: unit.currentHp,
          sourceId: state.getGeneral(casterFaction)?.id ?? 'unknown',
          lane: unit.lane,
          depth: unit.depth,
        });
      },
      applyBuff: (unit: TroopUnit, effect: StatusEffect, turns: number) => {
        // 自身爆發免控（SYS-SKILL-ULT-0001）：窗口期間擋下控制類狀態
        if (selfBurstBlocksEffect(state.getSelfBurst(unit.faction), effect)) return;
        if (state.ougi.isControlImmune(unit.id) && isControlEffect(effect)) return;
        const svc = services();
        // 全隊抗性（曹植建安風骨，SYS-SKILL-ULT-0003）：負面狀態依機率抵抗，擲骰走戰場亂數源
        if (teamAuraResistsDebuff(state.getTeamAura(unit.faction), effect, svc.session.randomSource())) return;
        svc.buff.applyBuff(unit.id, effect, turns);
        svc.event.emit(EVENT_NAMES.BuffApplied, {
          unitId: unit.id,
          effect,
          turns,
        });
      },
      registerDamageLink: (primaryUnit: TroopUnit, linkedUnits: TroopUnit[], shareRatio: number, battleSkillId: string) => {
        state.setDamageLink({
          primaryUnitUid: primaryUnit.id,
          linkedUnitUids: linkedUnits.map((unit) => unit.id),
          shareRatio,
          battleSkillId,
        });
      },
      registerCounterReaction: (targetUnit: TroopUnit, battleSkillId: string, counterRatio: number, statusTurns: number, triggers: number, meleeOnly: boolean) => {
        state.setCounterReaction({
          unitUid: targetUnit.id,
          battleSkillId,
          counterRatio,
          statusTurns,
          remainingTriggers: triggers,
          meleeOnly,
        });
      },
      registerActionReset: (targetUnit: TroopUnit, battleSkillId: string, firstHitMultiplier: number, extraActions: number) => {
        state.setActionReset({
          unitUid: targetUnit.id,
          battleSkillId,
          firstHitMultiplier,
          firstHitPending: true,
          remainingExtraActions: extraActions,
        });
      },
      emitSkillEffect: (resolvedSkillId: string, casterFaction: Faction) => {
        services().event.emit(EVENT_NAMES.GeneralSkillEffect, {
          skillId: resolvedSkillId,
          faction: casterFaction,
        });
      },
    };
  }
}
