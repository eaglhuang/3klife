// @spec-source → 見 docs/cross-reference-index.md
import type { StageProtection } from '../../shared/BattleEntryParams';
import { leadMoraleFloor, scaleByLead } from '../../core/systems/BasicTroopRules';
import { BASIC_COST, BASIC_DEPLOY_PER_TURN, BASIC_TROOP_FLAGS, setMatchDeployCost, type BasicTroopRuleFlags } from '../../core/systems/BasicTroopRules';
import { ascensionOf, awardBattleFame, type BattleAscendedEvent } from "../runtime/BattleAscensionRuntime";
import { BattleFameSource } from "../shared/InBattleAscension";
import { GENERAL_RANK_MAX, generalRankForFame } from "../../core/systems/GeneralRankProgress";
import { troopCapturedLine } from "../../core/systems/NumericalScriptLines";
import type { GeneralCaptureRecord } from "../../shared/GeneralCaptureContract";
import { resolveAiDeployPreference, deployPreferenceForTroops } from '../../core/systems/AiDeployTroopPick';
import {
  EVENT_NAMES,
  Faction,
  StatusEffect,
  GAME_CONFIG,
  TerrainType,
  TroopType,
  Weather,
  BattleTactic,
} from "../../core/config/Constants";
import { GeneralUnit, type GeneralConfig } from "../../core/models/GeneralUnit";
import type { AiDifficulty } from "../../core/systems/AiSpCharge";
import type { AiDifficultyEntry, AiIqLevel } from "../../core/systems/AiDifficultyTable";
import { aiShouldUseUltimate, raiseIqToFloor, type AiUltimateRules } from '../../core/systems/AiUltimateDecision';
import { aiUltimateFamilyPermits } from '../../core/systems/AiUltimateFamilyRule';
import { isUltimateSlotUnlocked } from '../../core/systems/UltimateSlotUnlock';
import { TroopUnit, type TroopStats } from "../../core/models/TroopUnit";
import { BattleUnitSpawner, type TroopDataTable } from '../runtime/BattleUnitSpawner';
import { applySoloBreachAtTurnStart } from '../runtime/BattleSoloBreach';
import { BattleState, TerrainGrid } from "../models/BattleState";
import type { BattleResult } from "../BattleTypes";
import { detectWeatherTransition, validateWeatherSchedule, weatherForTurn, type WeatherScheduleEntry } from "../../core/systems/WeatherSchedule";
import { WEATHER_ITEM_DURATION_TURNS, WEATHER_ITEM_TARGET, weatherItemActiveAt, type WeatherItemId, type WeatherItemOverride } from "../../core/systems/WeatherItem";
import { EnemyAI, AI_USABLE_TYPES } from "./EnemyAI";
import { getAIDeployCount } from '../../core/systems/AiDeployCount';
import { type BattleSkillProfile, isBattleSkillImplemented, resolveBattleSkillProfile, resolveBattleSkillTargetMode } from '../skills/BattleSkillProfiles';
import { BattleSkillSourceTranslator } from '../skills/adapters/BattleSkillSourceTranslator';
import { tickOugiEffects } from '../runtime/OugiTextEffects';
import { BattleSkillDispatcher, type GeneralSkillCastOptions } from '../runtime/BattleSkillDispatcher';
import { battleSkillDisplayName } from '../../shared/BattleSkillPresentation';
import { holdDeputyUltimate, stepDeputyAutoCast, type DeputyPersonality } from '../shared/DeputyAutoCast';
import { nextCastBatchId } from '../shared/CastBatchOrder';
import { offlinePersonalityOf } from '../../core/systems/OfflinePersonalityBehavior';
import { buildUltimateSkills, findAncestorSignatureSkillId, findUltBasePowerTable, findUltimateBattleSkillId, findUltimateDamageDef, findUltimateSpecialRule, findUltimateTeamHealMissingRatio, findUltimateFamily, findUltimateVitalityCostPct } from '../views/BattleSceneLoader';
import { BattleFlowStateMachine } from './BattleFlowStateMachine';
import { BattleRuntimeOrchestrator } from '../orchestrators/BattleRuntimeOrchestrator';
import { executeBattleCombatPhase } from '../runtime/phases/BattleCombatPhase';
import { executeBattleAutoMovePhase } from '../runtime/phases/BattleAutoMovePhase';
import { executeBattleEnemyDeployPhase } from '../runtime/phases/BattleEnemyDeployPhase';
import { battleTr } from '../../core/managers/BattleTr';
import { executeBattleSpecialResolvePhase } from '../runtime/phases/BattleSpecialResolvePhase';
import { executeBattleTileEffectPhase } from '../runtime/phases/BattleTileEffectPhase';
import { desertVitalityDrain } from '../../core/systems/DesertVitality';
import { type HistoricalPairTable } from '../../core/systems/HistoricalPairs';
import { siegeMoralePenalty } from '../shared/SiegeMorale';
import { hasSwornBrotherInLineup, kinAuraUnitIds, kinLevelBetween, SWORN_DEPLOY_MORALE, type KinLevel, type KinPairLike } from '../../core/systems/KinBattleEffects';
import { calculateTroopCommandMultiplier } from '../../core/systems/TroopCommandBonus';
import { troopCommandConfig, troopCommandOn } from '../../core/config/TroopCommandSwitch';
import { troopCommandInputOfGeneral } from '../shared/TroopCommandInputs';
import { applyMoraleFloor } from '../shared/Morale';
import { buildBondMoraleInput, type BondMoraleInput } from '../../core/systems/BondMoraleBonus';
import { isSummonExpired, pickSummonCell, summonAiValue, summonExpireTurn, type SummonSpec } from '../shared/SummonRule';
import { detectRelationEvents, RelationEventLedger, type RelationEventHit } from '../../core/systems/RelationEvents';
import { BattleCombatResolver } from '../runtime/BattleCombatResolver';
import { BattleGeneralDuelFlow } from '../runtime/BattleGeneralDuelFlow';
import type { DuelChoiceReply, DuelChoiceRequest, DuelInitiator, DuelResolution } from '../../core/systems/DuelChoice';
import { BattleTileBuffLifecycleManager, DEFAULT_BATTLE_TILE_BUFF_CONFIG, type BattleTileBuffConfig } from '../runtime/BattleTileBuffLifecycleManager';
import { announceBattleEnd, resolveBattleVictory, resolveCampCapture } from '../runtime/BattleVictoryResolver';
import { refreshFloodAttackTerrain, resolveBattleTacticBehavior } from '../shared/BattleTacticBehavior';
import { services } from "../../core/managers/ServiceLoader";
import { UCUFLogger, LogCategory } from "../../core/utils/UCUFLogger";
import type { BattleRuntimeContext } from '../runtime/BattleRuntimeContext';
import type { BattleRuntimePhaseName, BattleRuntimePhaseOutcome } from '../runtime/BattleRuntimeContract';
import { createBattlePhaseExecutor, type BattlePhaseExecutor } from '../runtime/phases/BattlePhaseExecutor';
import { TurnBasedTempoController } from '../runtime/tempo/TurnBasedTempoController';
import { BattleTurnManager } from '../runtime/BattleTurnManager';
import { RETREAT_BASE_RISK, resolveRetreat, retreatNextStep, type RetreatResolution } from '../../core/systems/BattleRetreat';
import { retreatRiskOf } from '../../core/systems/RetreatRisk';
import { aptitudeDialogueLine } from '../../core/systems/AptitudeDialogue';
import { battleAptitudeProfileOf, terrainGradeOf, weatherGradeOf } from '../../core/systems/BattleAptitude';
import { qaVitalityAfterSet } from '../../core/systems/VitalityBattleGate';
import type { VitalityBand } from '../../core/systems/VitalityBattleGate';
import type { TigerTallySkillCarrier, TigerTallyTacticRequestOptions } from '../skills/adapters/TigerTallyTacticAdapter';
import { rollLoyaltyRefusal } from '../../core/systems/TigerTallyLoyalty';
import { factorBattleEffectsOf, type FactorBattleEffectMap } from '../../core/systems/FactorTacticLinkage';
import { resolveTallyDeployMod, toTallyCommander, TallyCommanderInfo } from '../../core/systems/TallyDeployAffinity';
import { resolveTallyTemplateId } from '../../core/config/TigerTallySpecTactics';
import { buildTallyCardCatalog, type TallyDeployRef } from '../../core/config/TallyCardCatalog';
import { buildAiTallyPool, allocateAiTallies } from '../../core/systems/AiTallyPool';
import { nativeTallyTacticOf } from '../../core/systems/EnemyNativeTally';
import { starStatMultiplier, tallyBattleOutcome } from '../../core/systems/TigerTallyStar';
import { tallyInfusionStatMultiplier } from '../../core/systems/TallyInfusionBonus';
import { applyTallyPassive, applyTallyRarityBonus } from '../shared/TallyPassive';
import { describeActiveTallySets, getActiveTallySets } from '../../core/systems/TigerTallySetBonus';
import type { TacticCondition } from '../../core/systems/TacticCondition';
import { SupportCooldownTracker, resolveSupportActiveSkill, pickMostInjuredAllyId, type SupportActiveSkillDef, type ActiveTacticDef } from '../../core/systems/SupportActiveSkill';
import { DEFAULT_BATTLE_SUPPORT_ROW, SUPPORT_ROLES, type SupportCooldown, type SupportRole } from '../../core/systems/BattleSupportRow';
import {
  BattleSkillTargetMode,
  SkillSourceType,
  buildIdMap,
  type CanonicalTacticDefinition,
  type BattleSkillRequest,
  type JsonListEnvelope,
  type SkillExecutionResult,
} from '../../shared/SkillRuntimeContract';
import type { BattleSkillExecutionContext } from '../skills/BattleSkillResolver';
import {
  applyDeploy,
  checkDeploy,
  DEPLOY_SUGGESTION_CANDIDATES,
  suggestLowCostDeploy,
  createSortieState,
  finishSortie,
  getTacticTpCost,
  regenTactic,
  BASE_TACTIC_CAP,
  TACTIC_REGEN_PER_TURN,
  ensureTacticCapCovers,
  spendTactic,
  retireUnit,
  troopsFromHp,
  updateUnitTroops,
  type CreateSortieInput,
  type SortieDeployBlockReason,
  type SortieState,
  type SortieSummary,
  applyFreeDeploy,
} from '../../core/systems/SortieDeploy';
import { tallyTierOfQuality } from '../../core/systems/TallyCardStyle';
import { delegateTallyRelease } from '../../core/systems/DelegateTallyRelease';
import {
  delegateAiIqOf,
  delegatePickDeploy,
  delegateQualityOf,
  sortDelegateCandidates,
  type DelegateQuality,
  type DelegateSituation,
} from '../../core/systems/DelegateAi';
import {
  DEFAULT_DELEGATE_SORTIE, DELEGATE_SORTIE_CONFIG_PATH, parseDelegateSortieConfig, pickDelegateLaneSmart, pickDelegateSkillTarget,
  shouldDelegateGeneralSortie, shouldDelegateSortieNow, type DelegateSortieConfig, type DelegateTroopHp,
} from '../../core/systems/DelegateTactics';
import { FormulaSystem } from '../../core/systems/FormulaSystem';
import { buildEnemyTacticCandidates } from '../shared/EnemyTacticCandidates';
import { fillTacticNumbers, type TacticMetrics } from '../shared/EnemyTacticNumbers';
import { aiHoldsTactic, pickTacticByIq } from '../shared/AiTacticDecision';
import { aiShouldInitiateDuel } from '../../core/systems/AiDuelDecision';
import { lastSpurtReasonOf } from '../../core/systems/LastSpurtJudge';
import { burnStamina, staminaPool, willOf } from '../../core/systems/StaminaBurn';
import { advanceWisdomMeter, applyWisdomSurge } from '../shared/WisdomMeter';
import { pickLowestHpEnemy, pickSupportLowAlly, pickEnemyCluster, type AimUnit } from '../shared/AiCadenceTargeting';
import { estimateTacticDamage, estimateTacticHitCount } from '../shared/TacticDamageEstimate';
import { previewSkillDamage, type SkillPreviewEntry } from '../runtime/BattleSkillPreview';
import type { TacticAiSituation } from '../shared/TacticAiRules';
import { estimateHealValue, hasChokePointLane, hasDenseArea } from '../shared/EnemyTacticBoard';
import { hasPendingPlayerActions } from './PendingPlayerActions';
import { resolveEnemyInitialDeployment, type EnemyInitialDeploymentEntry } from '../shared/EnemyInitialDeployment';
import { DEFAULT_TIME_UP_JUDGEMENT, isTimeUpRule, parseTimeUpJudgementConfig, type TimeUpJudgementConfig, type TimeUpRule } from "../../core/systems/TimeUpJudgement";
import { allyAidStatusFromUnits, isAllyArrivalDue, loadAllyAidBattleTuning, pickAllyArrivalLanes, pickLaneByScore, type AllyLaneFacts, type AllyPersona, type AllyAidRef } from "../../core/systems/diplomacy/AllyAidArrival";
import type { AidAllyStatus } from "../../core/systems/diplomacy/AllyAidFlow";
import { DEFAULT_DEFENSE_BATTLE, defenseReinforceAllowance, parseDefenseBattleConfig, type DefenseBattleConfig } from "../../core/systems/DefenseBattle";

/**
 * [P2-N3] 部署失敗原因：food = 糧草不足（原 dp）。
 * 有出征帳本時（PROG-2-0070）另有 troops-short 軍勢不足 / food-short 糧草不足 / field-limit 場上部隊已滿。
 */
export type DeployFailReason = "food" | "occupied" | "limit" | "battle-locked" | "troops-short" | "food-short" | "field-limit" | "order-refused";

const SORTIE_BLOCK_TO_FAIL_REASON: Record<SortieDeployBlockReason, DeployFailReason> = {
  TROOPS_SHORT: "troops-short",
  FOOD_SHORT: "food-short",
  FIELD_UNIT_LIMIT: "field-limit",
};

export interface DeployOutcome {
  ok: boolean;
  unit: TroopUnit | null;
  reason?: DeployFailReason;
  /** 有出征帳本時列出全部不可部署原因（UI 可各自顯示） */
  reasons?: DeployFailReason[];
  /** 改派建議（DEP-10）：可派出的低耗兵種，只供玩家確認，不自動改派 */
  suggestion?: string | null;
}

export type { GeneralSkillCastOptions };



async function loadJsonWithFileFallback<T>(resourcePath: string, _relativeFilePath: string): Promise<T | null> {
  try {
    return await services().resource.loadJson<T>(resourcePath);
  } catch {
    return null;
  }
}

export class BattleController {
  private readonly runtimeOrchestrator = new BattleRuntimeOrchestrator(new TurnBasedTempoController());
  private readonly turnManager = new BattleTurnManager();
  /** 主將忠誠（TRP-09）；null 表示沒有紀錄，不拒令 */
  private orderLoyalty: number | null = null;
  private orderRand: () => number = () => services().session.randomSource();
  /** 本回合是否拒絕部署命令（每回合擲一次） */
  private orderRefusedThisTurn = false;
  private readonly flowStateMachine = new BattleFlowStateMachine();
  private readonly skillSourceTranslator = new BattleSkillSourceTranslator(() => this.tacticDefinitionMap);
  /** 因子 → 戰場效果對應表（PROG-2-0584）；讀不到時為空表，部隊不會取得任何因子效果 */
  private factorEffectMap: FactorBattleEffectMap = { effects: {} };
  public readonly state = new BattleState();
  private readonly enemyAi = new EnemyAI(() => services().session.randomSource());
  private pendingAdvanceTurnResult: BattleResult | null = null;
  private pendingEnemyTurnResult: BattleResult | null = null;
  private tileBuffConfig: BattleTileBuffConfig = DEFAULT_BATTLE_TILE_BUFF_CONFIG;
  private readonly tileBuffLifecycleManager = new BattleTileBuffLifecycleManager({
    state: this.state,
    getTileBuffConfig: () => this.tileBuffConfig,
    getBuffConsumedSinceLastSpawn: () => this.turnManager.buffConsumedSinceLastSpawn,
    setBuffConsumedSinceLastSpawn: (value) => {
      this.turnManager.buffConsumedSinceLastSpawn = value;
    },
    getBlockedBuffSpawnCells: () => this.turnManager.blockedBuffSpawnCells,
    randomInt: (min, max) => this.randomInt(min, max),
  });
  private readonly unitSpawner = new BattleUnitSpawner({
    getLeadGeneral: (faction) => (this.basicTroopRules.leadStats ? this.state.getGeneral(faction) : null),
    getTroopCommandMultiplier: (faction) => this.troopCommandMultiplierOf(faction),
    state: this.state,
    getPlayerGeneralUnitId: () => this.playerGeneralUnitId,
    consumeTileBuff: (unit) => this.tileBuffLifecycleManager.consumeTileBuff(unit),
  });
  private tacticDefinitionMap = new Map<string, CanonicalTacticDefinition>();
  /** 虎符卡片實例的星級與模板 id 查詢（由場景注入玩家卡組；沒注入時一律 1★、無模板） */
  public tallyInfoOf: (tallyId: string) => { star: number; templateId: string; sourceTemplateId?: string | null; infusionLevel?: number } | null = () => null;
  /** 史實配對表（KIN-02）；合攻判定讀它，未設定時不觸發史實合攻（PROG-2-1065） */
  public historicalPairs: HistoricalPairTable | null = null;
  /** 動態人際關係快照（結義＝DYNAMIC_SWORN、共鬥＝COMRADE）；由場景載入時注入 session.dynamicRelations.snapshot()，預設空（PROG-2-10204） */
  public dynamicRelations: ReadonlyArray<KinPairLike> = [];
  /** 本場出戰名單的武將 id（義兄弟同陣士氣用）；場景注入，預設空，部署時另會併入主將與場上已有部隊的來源武將 */
  public sortieLineupIds: ReadonlyArray<string> = [];
  /** 感情加成（甲案）：兩位武將的配對好感查詢；場景注入 FriendshipService，預設全 0（缺資料＝無加成） */
  public bondPairValue: (a: string, b: string) => number = () => 0;
  /**
   * 感情加成：開戰前由場景呼叫 configureBondMorale 算一次、整場固定（主將＋副將＋軍師，不含手牌虎符來源武將）。
   * 戰場類型不是一般單機關卡（正面表列）或沒標時為 0。紀錄同時是寫進戰鬥輸入、供重演與伺服器重算的內容。
   */
  private bondMoraleInput: BondMoraleInput = { kind: null, roster: [], bonus: 0 };
  /** 本場出陣過的虎符 id（PROG-2-0573：戰後依此結算戰鬥經驗） */
  private readonly _deployedTallyIds = new Set<string>();
  /** 敵將天生虎符（兵種（虎符）系統規則 7）：本場只帶一張，綁在該兵種第一次出兵的部隊上 */
  private enemyNativeTally: { tacticId: string; troopType: TroopType; unitName: string; bound: boolean } | null = null;
  /** 出征軍勢 / 糧草帳本；null = 舊版 demo 戰鬥（不扣軍勢） */
  private sortie: SortieState | null = null;
  private previewSortie = false;
  /** 守城保底步兵券（PROG-2-10023）：本場剩餘張數；已發過就不再發（每場一次） */
  private defenseGuardCharge = 0;
  private defenseGuardGranted = false;
  /** 委任 AI 品質（PROG-2-0908）；null 為未開委任 */
  private delegateQuality: DelegateQuality | null = null;
  /** 委任代打放虎符開關（PROG-2-1982）：預設關；開時依 DelegateTallyRelease 規則決定是否放虎符，關時行為與原本相同 */
  public delegateTallyEnabled = false;
  /** 委任可用的虎符手牌（兵種＋卡片 ref＋名稱）；由場景開戰時注入，放出後移除 */
  public delegateTallyHand: Array<{ troopType: TroopType; ref: TallyDeployRef; name: string }> = [];

  // ─── 武將單挑系統狀態 ──────────────────────────────────────────────────
  private readonly combatResolver = new BattleCombatResolver({
    state: this.state,
    turnManager: this.turnManager,
    kinLevelBetween: (unitIdA, unitIdB) => this.kinLevelBetweenUnits(unitIdA, unitIdB),
    refreshKinAura: () => this.refreshKinAura(),
    getUltimateSpecialRule: (ultimateId) => findUltimateSpecialRule(ultimateId),
    isTroopCounterTacticsEnabled: () => GAME_CONFIG.troopCounterTacticsEnabled && !this.protectedRules,
    onTroopDefeated: (defeated) => this.awardTroopDefeatFame(defeated.unitId, defeated.faction),
    getPlayerGeneralUnitId: () => this.playerGeneralUnitId,
    getEnemyGeneralUnitId: () => this.enemyGeneralUnitId,
    setPlayerGeneralUnitId: (unitId) => {
      this.playerGeneralUnitId = unitId;
    },
    setEnemyGeneralUnitId: (unitId) => {
      this.enemyGeneralUnitId = unitId;
    },
  });
  private readonly duelFlow = new BattleGeneralDuelFlow({
    state: this.state,
    onUnitKilled: (unit, killer, svc) => this.combatResolver.onUnitKilled(unit, killer, svc),
    isEnemyForcedToAcceptDuel: () => this.protectedRules && GAME_CONFIG.tutorialEnemyAlwaysAcceptsDuel,
    getDuelHpFloorRatio: () => this.protectedRules ? GAME_CONFIG.tutorialDuelHpFloorRatio : 0,
    // 只有保護、不是教學戰：單挑照血量下限打，但戰果事件不標成教學（戰後結算照常）
    isProtectionOnly: () => !this._tutorialBattle && this.stageProtection !== null,
    isCaptureExempt: (faction) => this.captureExemptFactions.has(faction),
    onDuelWon: (winner) => { this.awardBattleFame(winner, [BattleFameSource.DUEL_VICTORY]); },
  });
  private readonly skillDispatcher = new BattleSkillDispatcher(
    {
      state: this.state,
      combatResolver: this.combatResolver,
      getPlayerGeneralUnitId: () => this.playerGeneralUnitId,
      getEnemyGeneralUnitId: () => this.enemyGeneralUnitId,
      getTacticConditions: (tacticId) => (this.protectedRules && GAME_CONFIG.tutorialIgnoreTacticConditions)
        ? undefined
        : this.tacticDefinitionMap.get(tacticId)?.tcond as TacticCondition[] | undefined,
      getUltimateVitalityCostPct: (ultimateId) => findUltimateVitalityCostPct(ultimateId),
      getUltimateDamageDef: (ultimateId) => findUltimateDamageDef(ultimateId),
      getUltimateSpecialRule: (ultimateId) => findUltimateSpecialRule(ultimateId),
      getUltimateTeamHealMissingRatio: (ultimateId) => findUltimateTeamHealMissingRatio(ultimateId),
      getUltBasePowerTable: () => findUltBasePowerTable(),
      getAncestorSignatureSkillId: (ancestorTemplateId) => findAncestorSignatureSkillId(ancestorTemplateId),
      isUnitActionBlocked: (unitId) => this.turnManager.isUnitActionBlockedThisTurn(unitId),
      getUnitSourceGeneralId: (unitId) => this.sourceTemplateOfUnit(unitId),
      spawnSummon: (faction, spec, lane, depth, casterUnitId) => this.spawnSummonUnit(faction, spec, lane, depth, casterUnitId),
    },
    this.skillSourceTranslator,
  );

  /**
   * 生成召喚物（PROG-2-10253，doc_spec_1359）：以民兵規格（攻防 40%）建立一隊小兵，標記施放者與到期回合，
   * 生成當回合不可行動；固定出生路，之後走既有「同路正面交戰」流程，不換路。
   */
  private spawnSummonUnit(faction: Faction, spec: SummonSpec, lane: number, depth: number, casterUnitId: string | null): TroopUnit | null {
    const unit = this.unitSpawner.spawnUnit(spec.troop as TroopType, faction, lane, depth, undefined, { militia: true });
    const turn = services().battle.getSnapshot().turn;
    unit.summonedBy = casterUnitId ?? faction;
    unit.summonExpireTurn = summonExpireTurn(turn, spec.durationTurns);
    this.turnManager.markUnitActionBlocked(unit.id);
    return unit;
  }

  /** 到期的召喚物離場（回合開始時呼叫）：不算陣亡、不給 SP、不計擊殺；走 UnitDied 讓畫面淡出 */
  private expireSummons(turn: number): void {
    const svc = services();
    for (const unit of Array.from(this.state.units.values())) {
      if (unit.summonedBy === null || !isSummonExpired(unit.summonExpireTurn, turn)) continue;
      unit.currentHp = 0;
      this.combatResolver.onUnitKilled(unit, null, svc);
    }
  }

  /** 我方每回合可部署幾隊（教學戰較少；戰敗敗因診斷用，PROG-2-9712） */
  public get playerDeployLimitPerTurn(): number {
    return this.turnManager.playerDeployLimit;
  }

  /** 玩家武將化身的小兵單位 ID（null = 武將尚未出陣） */
  public get playerGeneralUnitId(): string | null {
    return this.duelFlow.playerGeneralUnitId;
  }
  public set playerGeneralUnitId(unitId: string | null) {
    this.duelFlow.playerGeneralUnitId = unitId;
  }
  /** 敵方武將化身的小兵單位 ID */
  public get enemyGeneralUnitId(): string | null {
    return this.duelFlow.enemyGeneralUnitId;
  }
  public set enemyGeneralUnitId(unitId: string | null) {
    this.duelFlow.enemyGeneralUnitId = unitId;
  }
  /** 是否正在等待玩家選擇出陣格子 */
  public get isWaitingDuelPlacement(): boolean {
    return this.duelFlow.isWaitingDuelPlacement;
  }
  public set isWaitingDuelPlacement(value: boolean) {
    this.duelFlow.isWaitingDuelPlacement = value;
  }
  /** 拒絕單挑的一方（施加懲罰用） */
  private get duelChallengeResolved(): boolean {
    return this.duelFlow.duelChallengeResolved;
  }
  private set duelChallengeResolved(value: boolean) {
    this.duelFlow.duelChallengeResolved = value;
  }

  // ─── 初始化 ────────────────────────────────────────────────────────────────

  /**
   * 開始新一局戰鬥。
   * 應在呼叫此方法之前完成 loadData()。
   */
  /** 本場要套的基本兵種規則；initBattle 一律清成全關，正式開戰才由 applyBasicTroopRules 打開 */
  private basicTroopFlags: BasicTroopRuleFlags = { deployCost: false, leadStats: false };
  private basicTroopApplied = false;
  private get basicTroopRules(): BasicTroopRuleFlags {
    return this.protectedRules ? { deployCost: false, leadStats: false } : this.basicTroopFlags;
  }

  /** 正式對局開始時呼叫：要在 initBattle 之後、敵軍開場布陣與 configureSortie 之前 */
  public applyBasicTroopRules(flags: BasicTroopRuleFlags = BASIC_TROOP_FLAGS): void {
    this.basicTroopFlags = { ...flags };
    this.basicTroopApplied = true;
    this.applyTutorialRules();
  }

  /** 手牌要不要多一張鄉勇卡：本場用新成本、且有出征帳本 */
  public get hasMilitiaCard(): boolean {
    return this.sortie !== null && this.basicTroopRules.deployCost;
  }

  /** 主將給小兵的統率加成（百分比）與士氣下限；本場沒開回 null */
  public get playerLeadBonus(): { percent: number; morale: number } | null {
    const g = this.basicTroopRules.leadStats ? this.state.getGeneral(Faction.Player) : null;
    return g ? { percent: (scaleByLead(1000, g.lea) - 1000) / 10, morale: leadMoraleFloor(g.str, g.int) } : null;
  }

  public initBattle(
    playerGeneral: GeneralUnit,
    enemyGeneral: GeneralUnit,
    terrainGrid?: TerrainGrid,
    weather?: Weather,
    battleTactic?: BattleTactic,
    aiDifficulty: AiDifficulty = 'normal',
    aiDifficultyBonus = 0,
  ): void {
    this.state.reset(playerGeneral, enemyGeneral, terrainGrid, weather, battleTactic);
    this.leakHintedLanes.clear();
    // 「再戰」沿用同一個 controller：上一場的小兵血量高點不可帶進來
    this.delegateTroopPeak = {};
    // 盟軍援軍：開戰清空，需要時在 initBattle 之後呼叫 configureAllyAid
    this.allyAid = null;
    this.allyAidArrived = false;
    this.allyAidUnits = [];
    this.allyAidLanes = [];
    this.state.aiDifficulty = aiDifficulty;
    this.state.aiDuelAcceptThreshold = null;
    this.state.aiSpGainModifier = 1;
    this.state.aiDifficultyBonus = aiDifficultyBonus;
    this.state.aiIq = 'LOW';
    this.state.aiCanUseUltimate = false;
    this.state.aiTacticIq = null;
    this.state.aiCanUseTactics = true;
    this.duelFlow.resetForBattle();
    this.skillDispatcher.resetUltimateUsage();
    // 敵將 Profile 路線策略（PROG-2-1463）：沒有時 EnemyAI 隨機選路
    this.enemyAi.laneStrategy = enemyGeneral.aiLaneStrategy ?? null;
    // 敵將 Profile 部署兵種偏好與 IQ（PROG-2-1468）：IQ 由 configureAiDifficulty 寫入
    // 沒有 Profile 偏好時依場景偏好出兵（PROG-2-1605）
    this.enemyAi.deployPreference = resolveAiDeployPreference(enemyGeneral.aiDeployPreference, battleTactic);
    this.enemyAi.iq = null;
    this.enemyAi.tallyTroopTypes = [];
    this.enemyNativeTally = null;
    this.flowStateMachine.reset();
    this.flowStateMachine.startBattle();
    this.turnManager.resetForBattle();
    this.supportCooldowns.reset();
    this.supportActiveDefs.clear();
    this.deputyAuto.clear();
    this.tileBuffLifecycleManager.resetForBattle();
    this.unitSpawner.resetForBattle();
    this.pendingAdvanceTurnResult = null;
    this.pendingEnemyTurnResult = null;
    services().event.emit(EVENT_NAMES.EnemyIntentChanged, null);
    this.sortie = null;
    this.basicTroopFlags = { deployCost: false, leadStats: false };
    this.basicTroopApplied = false;
    this.previewSortie = false;
    this.defenseGuardCharge = 0;
    this.defenseGuardGranted = false;
    services().buff.clearAll(); // 清除上一場的狀態效果
    services().battle.beginBattle();
    this.applyTutorialRules();
    this.applyStartOfBattleSceneGambit();
    this.tileBuffLifecycleManager.spawnTileBuffsForTurn();
  }

  /** 從 resources/data/troops.json 載入兵種數值表 */
  public async loadData(): Promise<void> {
    const troopData = await loadJsonWithFileFallback<TroopDataTable>('data/troops', 'assets/resources/data/troops.json');
    if (troopData) {
      this.unitSpawner.setTroopData(troopData);
    } else {
      this.unitSpawner.setTroopData({});
    }

    const tileBuffConfig = await loadJsonWithFileFallback<BattleTileBuffConfig>('data/tile-buffs', 'assets/resources/data/tile-buffs.json');
    if (tileBuffConfig) {
      this.tileBuffConfig = tileBuffConfig;
    }

    const factorEffectMap = await loadJsonWithFileFallback<FactorBattleEffectMap>(
      'data/master/factor-battle-effect-map',
      'assets/resources/data/master/factor-battle-effect-map.json',
    );
    this.factorEffectMap = factorEffectMap ?? { effects: {} };

    const tacticLibrary = await loadJsonWithFileFallback<JsonListEnvelope<CanonicalTacticDefinition>>(
      'data/master/tactic-library',
      'assets/resources/data/master/tactic-library.json',
    );
    if (tacticLibrary) {
      this.tacticDefinitionMap = buildIdMap(tacticLibrary.data);
    } else {
      this.tacticDefinitionMap = new Map();
    }
  }

  /**
   * 虎符部隊（TRP-13）：部隊記下虎符與主將，適性乘數每次結算時依當下格子的地形算。
   * 虎符目錄查不到或沒有適性資料時，乘數恆為 1。
   */
  /** 兩個部隊背後武將的羈絆等級（doc_spec_1358）：史實與動態並存取最高；敵軍與無虎符部隊沒有來源武將，回傳 NONE */
  public kinLevelBetweenUnits(unitIdA: string, unitIdB: string): KinLevel {
    // 羈絆（尤其動態關係）屬於玩家的武將；敵軍部隊不吃這張表
    if (this.state.units.get(unitIdA)?.faction !== Faction.Player) return 'NONE';
    return kinLevelBetween(this.historicalPairs, this.dynamicRelations, this.sourceTemplateOfUnit(unitIdA), this.sourceTemplateOfUnit(unitIdB));
  }

  /**
   * 統軍乘數（1231b）：開關關、沒有該方主將時為 1。只讀主將資料，不改狀態，不用亂數。
   * 手動部署、代打、自動代打都經 tryDeployTroop → spawnUnit，所以共用這一個乘數。
   * 勢力戰接口：目前沒有勢力戰的主將來源，之後由 getGeneral 的對應來源提供。
   */
  public troopCommandMultiplierOf(faction: Faction): number {
    if (!troopCommandOn()) return 1;
    const general = this.state.getGeneral(faction);
    if (!general) return 1;
    return calculateTroopCommandMultiplier(troopCommandInputOfGeneral(general), troopCommandConfig()).multiplier;
  }

  /**
   * 重算「兄弟齊心」光環旗標（doc_spec_1358 §2.2 ②）：身邊切比雪夫距離 ≤ 3 格有我方義兄弟部隊者，攻防 +25%、暴擊 +15%。
   * 旗標是布林，同名只算一次；只寫旗標、不配置新物件，部署／回合開始／每次出手前才重算。
   */
  public refreshKinAura(): void {
    const units = Array.from(this.state.units.values());
    const carriers = kinAuraUnitIds(units.filter((u) => u.faction === Faction.Player), (a, b) => this.kinLevelBetweenUnits(a, b));
    for (const unit of units) unit.kinAura = carriers.has(unit.id);
  }

  /** 本場戰役已觸發的關係事件（KIN-08 戰場端，PROG-2-1420）；預設一場一份，場景可綁定 session 帳本以存檔（PROG-2-1415） */
  private _relationLedger = new RelationEventLedger();
  private _relationScopeKey = 'battle';
  private readonly _relationEventHits: RelationEventHit[] = [];

  /** 綁定關係事件帳本與戰役實例 key：同一場戰役的已播紀錄存進 session 後，讀檔再進同一關不重播；需在部署前呼叫 */
  public bindRelationEvents(scopeKey: string, ledger: RelationEventLedger): void {
    this._relationScopeKey = scopeKey;
    this._relationLedger = ledger;
  }

  public get relationEventHits(): readonly RelationEventHit[] {
    return [...this._relationEventHits];
  }

  /**
   * 我方主將與在場我方部隊的虎符來源武將兩兩比對史實配對表；新命中的事件送出 RelationEventTriggered。
   * 同一事件同一對本場只觸發一次。沒有配對表時不做事。
   */
  public checkBattleRelationEvents(): RelationEventHit[] {
    if (!this.historicalPairs) return [];
    const ids: string[] = [];
    const general = this.state.getGeneral(Faction.Player);
    if (general) ids.push(general.id);
    for (const unit of this.state.units.values()) {
      if (unit.faction !== Faction.Player || unit.currentHp <= 0) continue;
      const template = this.sourceTemplateOfUnit(unit.id);
      if (template) ids.push(template);
    }
    const hits = this._relationLedger.takeNew(this._relationScopeKey, detectRelationEvents(this.historicalPairs, { scene: 'battle', templateIds: ids }));
    if (hits.length === 0) return hits;
    this._relationEventHits.push(...hits);
    const turn = services().battle.getSnapshot().turn;
    for (const hit of hits) services().event.emit(EVENT_NAMES.RelationEventTriggered, { turn, hit });
    return hits;
  }

  /** 部隊的來源武將模板 id：由出陣虎符的 sourceTemplateId 取得 */
  private sourceTemplateOfUnit(unitId: string): string | null {
    const tallyId = this.state.units.get(unitId)?.tallyId;
    return tallyId ? (this.tallyInfoOf(tallyId)?.sourceTemplateId ?? null) : null;
  }

  /**
   * 義兄弟同陣士氣（動態關係規格 §3.1，PROG-2-10204）：部隊的來源武將與出戰名單內另一位武將互為義兄弟時，
   * 部署時士氣至少 +20（走 Morale 士氣下限：不疊加、整場常駐不衰減）。出戰名單 = 場景注入名單 ∪ 我方主將 ∪ 場上我方部隊的來源武將。
   */
  private applySwornDeployMorale(unit: TroopUnit): void {
    const source = this.sourceTemplateOfUnit(unit.id);
    if (!source) return;
    const lineup = this.deployLineupIds(unit.id);
    if (hasSwornBrotherInLineup(this.historicalPairs, this.dynamicRelations, source, lineup)) {
      applyMoraleFloor(unit, SWORN_DEPLOY_MORALE);
    }
  }

  /** 義兄弟同陣用的出戰名單 = 場景注入名單 ∪ 我方主將 ∪ 場上我方部隊（排除 excludeUnitId）的來源武將 */
  private deployLineupIds(excludeUnitId: string): Set<string> {
    const lineup = new Set<string>(this.sortieLineupIds);
    const commander = this.state.getGeneral(Faction.Player);
    if (commander) lineup.add(commander.id);
    for (const other of this.state.units.values()) {
      if (other.faction !== Faction.Player || other.id === excludeUnitId) continue;
      const otherSource = this.sourceTemplateOfUnit(other.id);
      if (otherSource) lineup.add(otherSource);
    }
    return lineup;
  }

  /** 開戰前算一次感情加成並固定（名單＝主將＋副將＋軍師）；回傳要寫進戰鬥輸入的紀錄 */
  public configureBondMorale(kind: string | null | undefined, roster: readonly string[]): BondMoraleInput {
    this.bondMoraleInput = buildBondMoraleInput(kind, roster, this.bondPairValue);
    return this.getBondMoraleInput();
  }

  /** 本場感情加成紀錄（kind／roster／bonus），寫進戰鬥輸入；伺服器只信 roster 與 kind，bonus 重算 */
  public getBondMoraleInput(): BondMoraleInput {
    return { ...this.bondMoraleInput, roster: [...this.bondMoraleInput.roster] };
  }

  /** 感情加成（甲案）：開戰前算好的固定值 +0／+1／+2 */
  public bondMoraleBonus(): number {
    return this.bondMoraleInput.bonus;
  }

  /**
   * 部署時士氣下限：義兄弟 +20（僅帶虎符）與感情加成 +1/+2 取較大者，走同一個非疊加下限（applyMoraleFloor）。
   * 感情加成對所有我方部隊生效；義兄弟維持原本只在帶虎符時判定。
   */
  private applyDeployMorale(unit: TroopUnit, tallied: boolean): void {
    const bond = this.bondMoraleBonus();
    if (bond > 0) applyMoraleFloor(unit, bond);
    if (tallied) this.applySwornDeployMorale(unit);
  }

  private bindTallyAffinity(unit: TroopUnit, ref: TallyDeployRef): void {
    const profile = buildTallyCardCatalog().get(resolveTallyTemplateId(ref.templateId))?.affinity ?? null;
    const general = this.state.getGeneral(Faction.Player);
    const commander: TallyCommanderInfo | null = general ? toTallyCommander(general.id, general.gender) : null;
    unit.tallyId = ref.cardUid;
    const info = this.tallyInfoOf(ref.cardUid);
    // 星級倍率 × 灌注層級倍率（PROG-2-1998，暫定：每層 +6%）
    unit.tallyStarMultiplier = starStatMultiplier(info?.star ?? 1) * tallyInfusionStatMultiplier(info?.infusionLevel);
    unit.tallyTemplateId = info?.templateId ?? null;
    applyTallyPassive(unit, unit.tallyTemplateId);
    if (info) applyTallyRarityBonus(unit, ref.quality); // 只給玩家實際持有的虎符，預設卡組不吃
    if (unit.tallyTemplateId) services().event.emit(EVENT_NAMES.TallyDeployed, unit.tallyTemplateId);
    this._deployedTallyIds.add(ref.cardUid);
    unit.commanderUid = commander?.uid ?? null;
    unit.tallyAffinity = (lane, depth) =>
      resolveTallyDeployMod(profile, commander, this.state.getCell(lane, depth)?.terrain ?? null);
  }

  /** 玩家在場存活的虎符部隊成立的 Set 顯示文字（戰場 UI 用，PROG-2-0575） */
  public get activePlayerTallySetLabels(): string[] {
    const ids: string[] = [];
    for (const unit of this.state.units.values()) {
      if (unit.faction === Faction.Player && unit.tallyTemplateId && unit.currentHp > 0) ids.push(unit.tallyTemplateId);
    }
    return describeActiveTallySets(ids);
  }

  /** 成立中的 Set 羈絆之成員 id（卡面「套裝羈絆」小標用，PROG-2-10583） */
  public get activePlayerTallySetMemberIds(): string[] {
    const ids: string[] = [];
    for (const unit of this.state.units.values()) {
      if (unit.faction === Faction.Player && unit.tallyTemplateId && unit.currentHp > 0) ids.push(unit.tallyTemplateId);
    }
    return getActiveTallySets(ids).flatMap((def) => [...def.memberTroopIds]);
  }

  /** 本場出陣過的虎符 id，戰後結算戰鬥經驗用 */
  public get deployedTallyIds(): readonly string[] {
    return Array.from(this._deployedTallyIds);
  }

  public deployTroop(type: TroopType, lane: number, unitName?: string): TroopUnit | null {
    return this.tryDeployTroop(type, lane, unitName).unit;
  }

  public tryDeployTroop(
    type: TroopType,
    lane: number,
    unitName?: string,
    options: { militia?: boolean; tally?: TallyDeployRef } = {},
  ): DeployOutcome {
    if (!this.flowStateMachine.canDeployTroop()) {
      return { ok: false, unit: null, reason: "battle-locked" };
    }
    if (!this.turnManager.canDeployPlayer()) {
      return { ok: false, unit: null, reason: "limit" };
    }
    if (this.orderRefusedThisTurn) {
      return { ok: false, unit: null, reason: "order-refused" };
    }

    const deployDepth = 0;
    if (this.state.getCell(lane, deployDepth)?.occupantId) {
      return { ok: false, unit: null, reason: "occupied" };
    }
    if (this.combatResolver.isCellMovementBlocked(lane, deployDepth)) {
      return { ok: false, unit: null, reason: "occupied" };
    }

    // 帶虎符照品階扣兵、糧與精銳照兵種；不夠扣時不自動降級，由 UI 改成不帶 tally 呼叫（裁決 2026-12-08）
    const request = { troopType: type, militia: options.militia, tallyTier: options.tally ? tallyTierOfQuality(options.tally.quality) ?? 'R' : null };
    if (this.sortie) {
      this.syncSortieWithField();
      const check = checkDeploy(this.sortie, request);
      if (!check.ok && this.canUseDefenseGuardDeploy(type, options.militia, check.reasons)) {
        return this.deployDefenseGuardInfantry(lane, unitName);
      }
      if (!check.ok) {
        const reasons = check.reasons.map((reason) => SORTIE_BLOCK_TO_FAIL_REASON[reason]);
        const suggestion = suggestLowCostDeploy(this.sortie, type, DEPLOY_SUGGESTION_CANDIDATES);
        return { ok: false, unit: null, reason: reasons[0], reasons, suggestion };
      }
    }

    const unit = this.unitSpawner.spawnUnit(type, Faction.Player, lane, deployDepth, unitName, { militia: options.militia, commanded: true });
    // 部隊帶上主將的因子資料（genes 已由 buildBattleConfig 展開進戰場武將），供因子戰法與地形規則讀取
    unit.factorGenes = this.state.getGeneral(Faction.Player)?.genes ?? [];
    unit.factorEffects = factorBattleEffectsOf(unit.factorGenes, this.factorEffectMap);
    if (options.tally) this.bindTallyAffinity(unit, options.tally);
    this.applyDeployMorale(unit, !!options.tally);
    if (options.tally) this.refreshKinAura();
    this.turnManager.notePlayerDeployment();
    this.turnManager.markUnitDeployed(unit.id);
    this.checkBattleRelationEvents();
    if (this.sortie) {
      // 帶虎符出陣時登記卡片與名稱，供戰後逐虎符回報（PROG-2-1751）
      const tallyTag = options.tally
        ? { cardUid: options.tally.cardUid, name: buildTallyCardCatalog().get(resolveTallyTemplateId(options.tally.templateId))?.unitName ?? options.tally.templateId }
        : undefined;
      const applied = applyDeploy(this.sortie, unit.id, request, tallyTag);
      this.sortie = applied.state;
      services().battle.spendFood(applied.check.cost.foodCost);
      // UnitDeployed 在扣兵糧之前就發出；扣完再通知一次，畫面數字才會當下變
      services().event.emit(EVENT_NAMES.DeployCostPaid, undefined);
    }
    return { ok: true, unit };
  }

  /** 守城保底步兵券還在嗎（測試與 UI 讀取） */
  public get hasDefenseGuardInfantry(): boolean { return this.defenseGuardCharge > 0; }

  /**
   * 守城保底兵（PROG-2-10023，使用者 11/25 裁決）：進入部署階段時呼叫一次。
   * 玩家守城、有出征帳本，而且五種兵種卡一張都部署不了（沒軍勢或糧草不足）才發一張保底步兵券；
   * 已有可部署的卡、非守城、已發過都不發。券只免這一隊的軍勢與糧草，其他規則照舊。回傳是否發了。
   */
  public grantDefenseGuardInfantry(): boolean {
    if (this.state.siegeDefender !== Faction.Player || this.defenseGuardGranted || !this.sortie) return false;
    this.syncSortieWithField();
    const sortie = this.sortie;
    const anyDeployable = DEPLOY_SUGGESTION_CANDIDATES.some((troopType) => checkDeploy(sortie, { troopType }).ok);
    if (anyDeployable) return false;
    this.defenseGuardGranted = true;
    this.defenseGuardCharge = 1;
    return true;
  }

  /** 正常檢查沒過、要部署的是步兵、持有保底券、且不是場上名額滿才走保底；militia 民兵不算 */
  private canUseDefenseGuardDeploy(type: TroopType, militia: boolean | undefined, reasons: readonly string[]): boolean {
    return this.defenseGuardCharge > 0 && type === TroopType.Infantry && !militia && !reasons.includes('FIELD_UNIT_LIMIT');
  }

  private deployDefenseGuardInfantry(lane: number, unitName?: string): DeployOutcome {
    const unit = this.unitSpawner.spawnUnit(TroopType.Infantry, Faction.Player, lane, 0, unitName, { commanded: true });
    unit.factorGenes = this.state.getGeneral(Faction.Player)?.genes ?? [];
    unit.factorEffects = factorBattleEffectsOf(unit.factorGenes, this.factorEffectMap);
    this.turnManager.notePlayerDeployment();
    this.turnManager.markUnitDeployed(unit.id);
    this.checkBattleRelationEvents();
    this.defenseGuardCharge = 0;
    if (this.sortie) this.sortie = applyFreeDeploy(this.sortie, unit.id, { troopType: TroopType.Infantry });
    return { ok: true, unit };
  }

  /** 依我方主將智力開啟委任（PROG-2-0908）；沒有主將時關閉 */
  public enableDelegateFromGeneral(): void {
    const general = this.state.getGeneral(Faction.Player);
    this.delegateQuality = general ? delegateQualityOf(general.int) : null;
    this.loadDelegateSortieConfig();
  }

  /** 自動主將出陣時機設定（PROG-2-10579）；讀到前用預設 */
  private delegateSortieConfig: DelegateSortieConfig = DEFAULT_DELEGATE_SORTIE;
  private delegateSortieConfigLoaded = false;
  private delegateTroopPeak: Record<string, number> = {};
  private loadDelegateSortieConfig(): void {
    if (this.delegateSortieConfigLoaded) return;
    this.delegateSortieConfigLoaded = true;
    void services().resource.loadJson<unknown>(DELEGATE_SORTIE_CONFIG_PATH, { tags: ['battle'] })
      .then(raw => { this.delegateSortieConfig = parseDelegateSortieConfig(raw); })
      .catch(() => { /* 讀不到用預設 */ });
  }

  /** 某方存活小兵（非主將）血量合計與開戰以來各次採樣的最高值（只在委任出陣判斷時採樣） */
  private sampleTroopHp(faction: Faction): DelegateTroopHp {
    let current = 0;
    for (const unit of this.state.units.values()) {
      if (unit.faction === faction && unit.currentHp > 0) current += unit.currentHp;
    }
    const peak = Math.max(this.delegateTroopPeak[faction] ?? 0, current);
    this.delegateTroopPeak[faction] = peak;
    return { current, peak };
  }

  public disableDelegate(): void {
    this.delegateQuality = null;
  }

  /**
   * 委任 AI 在指定路部署一隊（PROG-2-0908）：委任未開或沒有出征帳本時回 null。
   * 候選依糧耗低→兵力耗低排序，挑選規則由 DelegateAi 決定，實際部署仍走 tryDeployTroop。
   */
  public tryDelegateDeploy(lane: number, situation: DelegateSituation = { bossTargetVisible: false }): DeployOutcome | null {
    if (!this.delegateQuality || !this.sortie) return null;
    this.syncSortieWithField();
    const candidates = sortDelegateCandidates(this.sortie, DEPLOY_SUGGESTION_CANDIDATES);
    const pick = delegatePickDeploy(this.sortie, candidates, this.delegateQuality, situation);
    if (pick.troopType === null) return null;
    return this.tryDeployTroop(pick.troopType as TroopType, lane);
  }

  /** 本回合玩家已部署數與上限（部署面板 Toast 與戰況提示用） */
  public getPlayerDeployProgress(): { used: number; limit: number; reached: boolean } {
    const used = this.turnManager.playerDeployCountThisTurn;
    const limit = this.turnManager.playerDeployLimit;
    return { used, limit, reached: !this.turnManager.canDeployPlayer() };
  }

  /** 委任開關（PROG-2-0913）：true 依主將智力開啟，false 關閉 */
  public setDelegateEnabled(on: boolean): void {
    if (on) this.enableDelegateFromGeneral();
    else this.disableDelegate();
  }

  public isDelegateEnabled(): boolean {
    return this.delegateQuality !== null;
  }

  /** 委任只能部署出征軍勢；沒有出征帳本的戰鬥（內建 demo 武將）開了也不會出兵 */
  public canDelegate(): boolean {
    return this.sortie !== null;
  }

  /**
   * 玩家部署階段（PROG-2-0913）：敵方部署前呼叫一次；委任關閉時不做事。
   * 路由由 pickDelegateLane 決定。
   */
  public runPlayerDelegateDeployPhase(): void {
    if (!this.delegateQuality || !this.sortie) return;
    // 第一年連敗補強（PROG-2-9712）：先放招、再用滿部署額度、最後讓主將出陣。舊版每回合只出 1 隊、從不放招也不出陣
    this.runDelegateSkillPhase();
    this.runDelegateSupportSkills();
    const limit = this.turnManager.playerDeployLimit;
    for (let i = 0; i < limit && this.turnManager.canDeployPlayer(); i += 1) {
      if (this.mustKeepGeneralLane() || !this.tryDelegateDeployAuto()?.ok) break;
    }
    this.tryDelegateGeneralSortie();
  }

  /** 新出兵成本下一回合能塞滿出兵口：主將還沒出陣時，代打留最後一個空的出兵口給主將 */
  private mustKeepGeneralLane(): boolean {
    const general = this.state.playerGeneral;
    if (!this.basicTroopRules.deployCost || !general || general.isDead() || this.playerGeneralUnitId) return false;
    // 血量不到出陣門檻的主將上不了場，不必替他留口
    if (!shouldDelegateGeneralSortie({ canSortie: this.canPlayerGeneralDuel(), hp: general.currentHp, maxHp: general.maxHp })) return false;
    let open = 0;
    for (let lane = 0; lane < GAME_CONFIG.GRID_LANES; lane += 1) {
      if (!this.state.getCell(lane, 0)?.occupantId && !this.combatResolver.isCellMovementBlocked(lane, 0)) open += 1;
    }
    return open <= 1;
  }

  /** 委任自動部署一隊（PROG-2-9712）：兵種照委任保留策略挑（糧耗低優先），路線排除被堵住的出兵口 */
  public tryDelegateDeployAuto(situation: DelegateSituation = { bossTargetVisible: false }): DeployOutcome | null {
    if (!this.delegateQuality || !this.sortie) return null;
    this.syncSortieWithField();
    const candidates = sortDelegateCandidates(this.sortie, DEPLOY_SUGGESTION_CANDIDATES);
    const pick = delegatePickDeploy(this.sortie, candidates, this.delegateQuality, situation);
    // 守城保底券：一般兵種都部署不了時由 AI 用保底步兵（PROG-2-10023）
    const troopType = pick.troopType ?? (this.defenseGuardCharge > 0 ? TroopType.Infantry : null);
    if (troopType === null) return null;
    const lane = this.pickDelegateLane();
    if (lane < 0) return null;
    const tally = this.pickDelegateTallyRelease(troopType as TroopType);
    if (tally) {
      const tallied = this.tryDeployTroop(troopType as TroopType, lane, tally.name, { tally: tally.ref });
      if (tallied.ok) {
        this.delegateTallyHand = this.delegateTallyHand.filter(card => card.ref.cardUid !== tally.ref.cardUid);
        return tallied;
      }
    }
    return this.tryDeployTroop(troopType as TroopType, lane);
  }

  /** 委任代打是否放虎符（PROG-2-1982）：開關關、沒有同兵種手牌、扣不起、或規則說存，都回 null（改出普通部隊） */
  private pickDelegateTallyRelease(troopType: TroopType): { ref: TallyDeployRef; name: string } | null {
    if (!this.delegateTallyEnabled || !this.delegateQuality || !this.sortie) return null;
    const card = this.delegateTallyHand.find(entry => entry.troopType === troopType);
    if (!card) return null;
    const check = checkDeploy(this.sortie, { troopType, militia: undefined, tallyTier: tallyTierOfQuality(card.ref.quality) ?? 'R' });
    if (!check.ok) return null;
    const decision = delegateTallyRelease({
      int: this.state.getGeneral(Faction.Player)?.int ?? 0,
      food: this.sortie.food,
      // 暫定：戰場沒有「一季糧草用量」，以糧草上限的四分之一估算（待使用者裁決）
      seasonFoodUse: this.sortie.maxFood / 4,
      tallyFoodCost: check.cost.foodCost,
      // 暫定：敵方名將現身＝敵方主將已進入戰場（enemyGeneralUnitId 有值）
      enemyFamousVisible: this.enemyGeneralUnitId !== null,
    });
    return decision.release ? card : null;
  }

  // ── 底排武將主動技（規格 §8.1／§8.2，PROG-2-10495）──────────────────────────
  /** 冷卻表：冷卻的唯一來源，UI 只讀；進度由戰場回合數驅動 */
  private readonly supportCooldowns = new SupportCooldownTracker();
  private supportActiveDefs = new Map<SupportRole, SupportActiveSkillDef>();
  /** 各槽主動技的施放者（署名用）：戰法橫幅要寫出副將名字，不是主將 */
  private supportCasterOf = new Map<SupportRole, { id: string; name: string }>();

  /**
   * 登記各槽主動技：槽內武將戰法槽中，戰法庫標 activeSlot 的第一招（略過主戰法，避免同招重複列在計謀盤與底排）。
   * 沒標就沒有主動技（不補預設）。可重複呼叫：冷卻總回合沒變就不重置進度。
   */
  public configureSupportActiveSkills(
    slotsByRole: Partial<Record<SupportRole, ReadonlyArray<{ tacticId?: string | null }> | null | undefined>>,
    defaultCooldownTurns: number = DEFAULT_BATTLE_SUPPORT_ROW.defaultActiveCooldownTurns,
    castersByRole: Partial<Record<SupportRole, { id: string; name: string } | null | undefined>> = {},
  ): void {
    const primary = this.getPlayerSeedTacticDescriptor()?.tacticId ?? null;
    const library = this.tacticDefinitionMap as unknown as ReadonlyMap<string, ActiveTacticDef>;
    for (const role of SUPPORT_ROLES) {
      const caster = castersByRole[role];
      if (caster?.id && caster.name) this.supportCasterOf.set(role, { id: caster.id, name: caster.name });
      else this.supportCasterOf.delete(role);
      const def = resolveSupportActiveSkill(slotsByRole[role], library, defaultCooldownTurns, primary);
      if (!def) { this.supportActiveDefs.delete(role); this.supportCooldowns.unregister(role); continue; }
      const prev = this.supportActiveDefs.get(role);
      if (prev && prev.tacticId !== def.tacticId) this.supportCooldowns.unregister(role);
      this.supportActiveDefs.set(role, def);
      this.supportCooldowns.register(role, def.activeCooldown);
    }
  }

  /** 底排檢視用：該槽主動技名稱與冷卻；沒有主動技回 null。順便把冷卻同步到目前戰場回合 */
  public getSupportActiveInfo(role: SupportRole): { name: string; skillId: string; cooldown: SupportCooldown } | null {
    const def = this.supportActiveDefs.get(role);
    if (!def) return null;
    this.supportCooldowns.syncTurn(services().battle.getSnapshot().turn);
    const cooldown = this.supportCooldowns.cooldownOf(role);
    return cooldown ? { name: battleSkillDisplayName(def.battleSkillId, def.name), skillId: def.battleSkillId, cooldown } : null;
  }

  /**
   * 發動底排主動技（唯一入口，手動與委任共用；規格 §8.2）：檢查就緒 → 施放既有戰法效果 → 寫冷卻。
   * 不耗 SP、不耗計謀點；施放失敗（沒有目標等）不扣冷卻。
   */
  public activateSupportSkill(role: SupportRole, targetUnitUid: string | null = null, castBatchId?: number): 'ok' | 'none' | 'cooling' | 'failed' | 'locked' {
    const def = this.supportActiveDefs.get(role);
    if (!def) return 'none';
    this.supportCooldowns.syncTurn(services().battle.getSnapshot().turn);
    if (!this.supportCooldowns.isReady(role)) return 'cooling';
    if (!this.canUsePlayerSkills() || !isBattleSkillImplemented(def.battleSkillId)) return 'locked';
    // 同一回合內委任已用同一招就不重複發動（規格 §8.1.3，以技能 id 去重）
    const dup = Array.from(this.supportActiveDefs.entries()).some(([r, d]) => r !== role && d.battleSkillId === def.battleSkillId && this.supportCooldowns.stateOf(r) === 'activated');
    if (dup) return 'cooling';
    this.supportCooldowns.activate(role);
    // 單體治療自動挑受傷最重的部隊；其他單體招用戰法既有的自動瞄準
    const profile = resolveBattleSkillProfile(def.battleSkillId);
    const healOne = profile?.effectKind === 'heal' && profile.targetMode === BattleSkillTargetMode.AllySingle;
    const result = this.castBattleSkill(Faction.Player, {
      battleSkillId: def.battleSkillId,
      tacticId: def.tacticId,
      targetUnitUid: healOne ? pickMostInjuredAllyId(this.livingUnitsOf(Faction.Player)) : targetUnitUid,
    }, SkillSourceType.Mentor);
    if (!result.applied) {
      this.supportCooldowns.refund(role);
      return 'failed';
    }
    const caster = this.supportCasterOf.get(role);
    services().event.emit(EVENT_NAMES.GeneralSkillUsed, {
      faction: Faction.Player,
      skillName: result.battleSkillId,
      skillId: result.battleSkillId,
      sourceType: SkillSourceType.SeedTactic,
      ...(caster ? { generalName: caster.name, casterGeneralId: caster.id } : {}),
      ...(castBatchId != null ? { castBatchId } : {}),
    });
    return 'ok';
  }

  // ── 副將依個性自動施放（PROG-2-12597）──────────────────────────────────────
  private deputyAuto = new Map<'staff' | 'logistics', {
    id: string;
    name: string;
    personality: DeputyPersonality;
    seedKey: string;
    ultimate: { skillId: string; ultimateId: string } | null;
    ultimateDone: boolean;
    tacticDone: boolean;
    ultTriedTurn: number;
    tacticTriedTurn: number;
    /** 副將本人的戰場資料：放奧義扣他的精力、用他的能力值（使用者裁決 2026-12-22） */
    unit: GeneralUnit;
    startVitality: number;
    /** 「精力不足」已提示過；本場同一位副將只提示一次 */
    vitalityNoticed: boolean;
  }>();

  /**
   * 登記兩位副將（參謀官 staff、後勤官 logistics）的自動施放資料。可重複呼叫：同一位武將不重置「已放」旗標。
   * 威力用原值（不加成、不耗 SP）；奧義取第一個已解鎖奧義，戰法走底排主動技（activateSupportSkill）。
   */
  public configureDeputyAutoCast(
    deputies: Partial<Record<'staff' | 'logistics', { id: string } | null | undefined>>,
  ): void {
    const commanderId = this.state.playerGeneral?.id ?? '';
    for (const role of ['staff', 'logistics'] as const) {
      const g = deputies[role] as (Record<string, unknown> & { id: string }) | null | undefined;
      if (!g) { this.deputyAuto.delete(role); continue; }
      const prev = this.deputyAuto.get(role);
      if (prev && prev.id === g.id) continue;
      const ultimate = buildUltimateSkills(g as unknown as GeneralUnit)[0];
      // 戰場上用他自己的一份資料，扣精力不動名冊，戰後才寫回
      const unit = new GeneralUnit({ ...(g as unknown as GeneralConfig), faction: Faction.Player });
      this.deputyAuto.set(role, {
        id: g.id,
        name: String((g as { name?: unknown }).name ?? ''),
        personality: offlinePersonalityOf(g as unknown as Parameters<typeof offlinePersonalityOf>[0]),
        seedKey: `${commanderId}:${g.id}:${role}`,
        ultimate: ultimate ? { skillId: ultimate.skillId, ultimateId: ultimate.ultimateId ?? '' } : null,
        ultimateDone: !ultimate,
        tacticDone: false,
        ultTriedTurn: -1,
        tacticTriedTurn: -1,
        unit,
        startVitality: unit.vitality,
        vitalityNoticed: false,
      });
    }
  }

  /** 本場扣過精力的副將與剩餘精力，戰後寫回名冊；沒放過奧義的副將不列 */
  public getDeputyVitalityAfterBattle(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const entry of this.deputyAuto.values()) {
      if (entry.unit.vitality < entry.startVitality) out[entry.id] = entry.unit.vitality;
    }
    return out;
  }

  /** 檢查兩位副將是否到了施放時機；回傳這次實際放出的招數。每回合開頭與登記後各呼叫一次 */
  public runDeputyAutoCast(): number {
    const commander = this.state.playerGeneral;
    if (this.deputyAuto.size === 0 || !commander || commander.isDead() || !this.canUsePlayerSkills()) return 0;
    const ctx = {
      turn: services().battle.getSnapshot().turn,
      commanderHpRatio: commander.maxHp > 0 ? commander.currentHp / commander.maxHp : 1,
    };
    let used = 0;
    const castBatchId = nextCastBatchId(); // 同一次自動放招的招式共用批次，演出依施放順序排
    for (const [role, entry] of this.deputyAuto) {
      const target = pickDelegateSkillTarget(this.livingUnitsOf(Faction.Enemy));
      used += stepDeputyAutoCast(entry, entry.personality, ctx, entry.seedKey, {
        castUltimate: () => {
          if (!entry.ultimate) return 'unavailable';
          const { skillId, ultimateId } = entry.ultimate;
          if (!isBattleSkillImplemented(skillId)) return 'unavailable';
          if (!target) return 'no-target'; // 沒目標不算嘗試（開場登記時敵人可能還沒出現）
          if (holdDeputyUltimate(skillId, this.livingUnitsOf(Faction.Enemy).map((u) => u.depth))) return 'no-target';
          const result = this.castBattleSkill(Faction.Player, {
            battleSkillId: skillId,
            ultimateId,
            targetMode: resolveBattleSkillTargetMode(skillId, BattleSkillTargetMode.EnemyAll),
            targetUnitUid: target,
            casterGeneral: entry.unit,
            quietBlock: entry.vitalityNoticed,
          }, SkillSourceType.Ultimate);
          if (!result.applied) {
            if (result.blockedReason === 'vitality-restricted') entry.vitalityNoticed = true;
            return 'retry';
          }
          services().event.emit(EVENT_NAMES.GeneralSkillUsed, {
            faction: Faction.Player, skillName: skillId, skillId, sourceType: SkillSourceType.Ultimate,
            casterGeneralId: entry.id, generalName: entry.name, castBatchId,
            ...(ultimateId ? { ultimateId } : {}),
          });
          return 'applied';
        },
        castTactic: () => {
          const r = this.activateSupportSkill(role, target, castBatchId);
          // 沒目標（且不是自動就能放的 ok／none）不算嘗試
          return !target && r !== 'ok' && r !== 'none' ? 'no-target' : r;
        },
      });
    }
    return used;
  }

  /** 委任：就緒的主動技由自動流程代按，條件與手動相同（就緒才放，不無視冷卻；規格 §8.1.3） */
  public runDelegateSupportSkills(): number {
    if (!this.delegateQuality || this.state.playerGeneral?.isDead()) return 0;
    let used = 0;
    for (const role of SUPPORT_ROLES) {
      if (this.activateSupportSkill(role, pickDelegateSkillTarget(this.livingUnitsOf(Faction.Enemy))) === 'ok') used += 1;
    }
    return used;
  }

  /**
   * 委任放招（PROG-2-9712）：精力滿就放第一個奧義，計謀點夠就放天賦戰法；目標是最逼近我方的敵軍。
   * 演出走既有 GeneralSkillUsed 事件（奧義分鏡、蓄力），與玩家手動施放相同。放不出去（條件不符、需要選格）就略過。
   */
  public runDelegateSkillPhase(): { ultimate: boolean; tactic: boolean } {
    const done = { ultimate: false, tactic: false };
    const general = this.state.playerGeneral;
    if (!this.delegateQuality || !general || general.isDead() || !this.canUsePlayerSkills()) return done;
    const targetUnitUid = pickDelegateSkillTarget(this.livingUnitsOf(Faction.Enemy));
    if (!targetUnitUid) return done;
    if (general.canUseSkill()) {
      const ultimate = buildUltimateSkills(general)[0];
      // 委任代打同敵方：SP 滿還要過奧義判斷（IQ 比例門檻＋家族審批），不符合就留著 SP 不放（PROG-2-9723）
      // 教學戰旁路（PROG-2-10074）：首戰 SP 滿就放，不過 IQ／敵方隊數判斷，讓新手首戰一定看到放招
      const shouldCast = !!ultimate && (this.protectedRules || (!!this.delegateQuality && this.shouldFactionCastUltimate(
        Faction.Player,
        general,
        this.delegateUltimateIq(this.delegateQuality),
        this.state.aiUltimateRules,
        ultimate?.ultimateId ?? '',
        true,
      )));
      if (ultimate && shouldCast) {
        done.ultimate = this.triggerPlayerBattleSkill(ultimate.skillId, SkillSourceType.Ultimate, {
          targetMode: resolveBattleSkillTargetMode(ultimate.skillId, BattleSkillTargetMode.EnemyAll),
          ultimateId: ultimate.ultimateId ?? null,
          targetUnitUid,
        });
      }
    }
    const tactic = this.getPlayerSeedTacticDescriptor();
    if (tactic && this.getPlayerTacticPointState().enabled) {
      done.tactic = this.triggerPlayerSeedTactic({ targetMode: tactic.targetMode, targetUnitUid });
    }
    // 條件不符自動換招（PROG-2-10074 方案 D）：主戰法放不出（例如火計要起風）就改放戰法槽內本局放得出的其他招
    if (!done.tactic) done.tactic = this.tryDelegateFallbackTactic(tactic?.tacticId ?? null, targetUnitUid);
    return done;
  }

  /**
   * 委任換招（PROG-2-10074）：依戰法槽順序找第一個「戰法庫有定義、施放條件達成、點數付得起」且實際施放成功的戰法。
   * 主戰法本身（primaryTacticId）已試過，略過。放不出去（沒有目標等）不扣點，換下一招。
   */
  private tryDelegateFallbackTactic(primaryTacticId: string | null, targetUnitUid: string): boolean {
    const general = this.state.playerGeneral;
    if (!general) return false;
    for (const slot of general.tacticSlots ?? []) {
      const tacticId = slot.tacticId;
      if (!tacticId || tacticId === primaryTacticId) continue;
      const def = this.tacticDefinitionMap.get(tacticId);
      if (!def?.battleSkillId) continue;
      if (this.skillDispatcher.findUnmetGeneralTacticCondition(Faction.Player, tacticId)) continue;
      if (!this.canAffordTactic(tacticId)) continue;
      const cast = this.triggerPlayerBattleSkill(def.battleSkillId, SkillSourceType.SeedTactic, {
        targetMode: def.targetMode as BattleSkillTargetMode,
        tacticId,
        targetUnitUid,
      });
      if (cast) return true;
    }
    return false;
  }

  /** 委任帶主將出陣（PROG-2-9712）：出兵口有空、主將血量過門檻就上場（出陣＝全軍攻擊加倍，既有規則） */
  public tryDelegateGeneralSortie(): TroopUnit | null {
    const general = this.state.playerGeneral;
    if (!this.delegateQuality || !general || general.isDead()) return null;
    // 時機（PROG-2-10579，暫定）：小兵交戰過半或我方快輸才出陣，不是一開戰就衝
    const own = this.sampleTroopHp(Faction.Player), enemy = this.sampleTroopHp(Faction.Enemy);
    const cfg = this.basicTroopRules.deployCost ? { ...this.delegateSortieConfig, losingShareRate: BASIC_COST.losingShareRate, clashAttritionRate: BASIC_COST.clashAttritionRate } : this.delegateSortieConfig;
    if (!shouldDelegateSortieNow({ canSortie: this.canPlayerGeneralDuel(), hp: general.currentHp, maxHp: general.maxHp, own, enemy }, cfg)) return null;
    const lane = this.pickDelegateLane();
    if (lane < 0 || this.startGeneralDuel() !== 'ok') return null;
    return this.placeGeneralOnBoard(lane, 0);
  }

  /**
   * 回合結算開始前先讓委任 AI 部署（PROG-2-0913）。必須在 beginTurnResolution 之前：
   * 結算中流程狀態是 ResolvingTurn，tryDeployTroop 會回 battle-locked，委任永遠部署不了。
   */
  private runDelegateDeployBeforeTurn(): void {
    if (this.flowStateMachine.canAdvanceTurn()) this.runPlayerDelegateDeployPhase();
  }

  /**
   * 委任選路（PROG-2-9712）：我方存活部隊最少的那一路、同數取較小路號（PROG-2-0913 原規則），
   * 但出兵口（depth 0）被占或不能進入的路排除；全被堵住回 -1。
   */
  public pickDelegateLane(): number {
    const lanes = GAME_CONFIG.GRID_LANES;
    const own: number[] = new Array<number>(lanes).fill(0);
    for (const unit of this.state.units.values()) {
      if (unit.faction !== Faction.Player || unit.currentHp <= 0) continue;
      if (unit.lane >= 0 && unit.lane < lanes) own[unit.lane] += 1;
    }
    const deployBlocked: boolean[] = [];
    for (let lane = 0; lane < lanes; lane += 1) {
      deployBlocked.push(!!this.state.getCell(lane, 0)?.occupantId || this.combatResolver.isCellMovementBlocked(lane, 0));
    }
    return pickDelegateLaneSmart({ deployBlocked, ownByLane: own });
  }

  /**
   * 啟用出征帳本（PROG-2-0070）：必須在 initBattle() 之後呼叫。
   * 我方部署改扣出征軍勢與糧草，HUD 糧草改顯示本場糧草（不再每回合補）。
   */
  /** 套用 AI 難度表列（ai-difficulty.json）：單挑接受閾值由此讀取（PROG-2-1325）。需在 initBattle() 之後呼叫。 */
  public configureAiDifficulty(entry: AiDifficultyEntry): void {
    this.state.aiDuelAcceptThreshold = entry.duelAcceptThreshold;
    this.state.aiIq = entry.aiIq;
    this.state.aiUltimateRules = entry.ultimateRules;
    this.state.aiCanUseUltimate = entry.canUseUltimate;
    this.state.aiTacticIq = entry.aiIq;
    this.enemyAi.iq = entry.aiIq;
    this.state.aiCanUseTactics = entry.canUseTactics;
    this.state.aiSpGainModifier = entry.spGainModifier;
    this.allocateEnemyTallies(entry.difficultyId);
  }

  /**
   * 指定敵軍只出這些兵種（PROG-2-9127，只給 QA 直進入口用）：改寫部署偏好並清掉虎符配發（虎符優先於偏好）。
   * 必須在 initBattle() 與 configureAiDifficulty() 之後呼叫；沒有可用兵種時不動。不碰任何戰鬥規則。
   */
  public overrideEnemyDeployTroops(types: readonly TroopType[]): void {
    const preference = deployPreferenceForTroops(types);
    if (!preference) return;
    this.enemyAi.deployPreference = preference;
    this.enemyAi.tallyTroopTypes = [];
  }

  /**
   * 遭遇戰敵軍開場布陣（PROG-2-9420，使用者 11/20 裁決 Q-C2）：依 encounters.json 的 enemyInitialDeployment
   * 在敵方後排生成部隊。必須在 initBattle() 與 tutorialBattle 設定之後呼叫；教學戰不布陣。
   * 開場部隊是關卡預先擺好的，不扣敵方糧草、也不標成「本回合剛部署」。格子被占或被阻擋就跳過。
   * 回傳實際生成的部隊。
   */
  public applyEnemyInitialDeployment(entries: readonly EnemyInitialDeploymentEntry[] | null | undefined): TroopUnit[] {
    // 關卡保護自帶開場敵軍時照它的（第一年劇情關的工兵）；其他情況照舊，教學與保護關不布陣
    const staged = this.stageProtection?.initialDeployment;
    const spawns = resolveEnemyInitialDeployment(staged ?? entries, { lanes: GAME_CONFIG.GRID_LANES, tutorialBattle: !staged && this.protectedRules });
    const depth = (staged ? this.stageProtection?.initialDeployDepth : undefined) ?? GAME_CONFIG.GRID_DEPTH - 1;
    const spawned: TroopUnit[] = [];
    for (const spawn of spawns) {
      if (this.state.getCell(spawn.lane, depth)?.occupantId) continue;
      if (this.combatResolver.isCellMovementBlocked(spawn.lane, depth)) continue;
      spawned.push(this.unitSpawner.spawnUnit(spawn.type, Faction.Enemy, spawn.lane, depth, undefined, { commanded: true }));
    }
    return spawned;
  }

  /**
   * 關卡回合時限（PROG-2-9423，瓦口隘 15 回合）：必須在 initBattle() 之後呼叫（開戰會把上限重設回預設）。
   * 教學戰維持教學規則；上限不是正整數就不動。HUD 會顯示「第 N/上限 回合」。
   */
  public configureEncounterTurnLimit(limit: number | undefined, rule: TimeUpRule | undefined): void {
    if (this.protectedRules) return;
    if (typeof limit !== 'number' || !Number.isInteger(limit) || limit <= 0) return;
    const outcome: TimeUpRule = isTimeUpRule(rule) ? rule : 'enemy-win';
    services().battle.configureTurnLimit(limit, outcome, { judgement: this.timeUpJudgement, showLimit: true });
  }

  /** 讀戰果判定設定（data/time-up-judgement）；只讀一次，讀不到用預設 */
  public async loadTimeUpJudgement(): Promise<void> {
    if (this.timeUpJudgementLoaded) return;
    this.timeUpJudgementLoaded = true;
    try {
      const raw = await services().resource.loadJson<unknown>('data/time-up-judgement', { tags: ['battle'] });
      this.timeUpJudgement = parseTimeUpJudgementConfig(raw);
    } catch {
      this.timeUpJudgement = { ...DEFAULT_TIME_UP_JUDGEMENT };
    }
  }
  private timeUpJudgement: TimeUpJudgementConfig = { ...DEFAULT_TIME_UP_JUDGEMENT };
  private timeUpJudgementLoaded = false;

  /** 讀守城戰設定（data/defense-battle，PROG-2-9425）；只讀一次，讀不到用預設 */
  public async loadDefenseBattleConfig(): Promise<DefenseBattleConfig> {
    if (this.defenseBattleConfigLoaded) return this.defenseBattleConfig;
    this.defenseBattleConfigLoaded = true;
    try {
      const raw = await services().resource.loadJson<unknown>('data/defense-battle', { tags: ['battle'] });
      this.defenseBattleConfig = parseDefenseBattleConfig(raw);
    } catch {
      this.defenseBattleConfig = { ...DEFAULT_DEFENSE_BATTLE };
    }
    return this.defenseBattleConfig;
  }

  /** 守城戰設定（回合上限、勝利民心）；未讀取前是預設值 */
  public get defenseBattle(): Readonly<DefenseBattleConfig> {
    return this.defenseBattleConfig;
  }
  private defenseBattleConfig: DefenseBattleConfig = { ...DEFAULT_DEFENSE_BATTLE };
  private defenseBattleConfigLoaded = false;

  /** 守城戰開場：我方城寨上限與血量改用設定檔（PROG-2-9431）；非守城不動。要在 initBattle 之後呼叫 */
  public applyDefenseFortress(): void {
    if (this.state.siegeDefender !== Faction.Player) return;
    const max = this.defenseBattleConfig.fortressMaxHp;
    this.state.playerFortressMaxHp = max;
    this.state.playerFortressHp = max;
  }

  /** AI 虎符配發（PROG-2-1337）：虎符模板全表中，只留 AI 會出的兵種，依敵將適性與難度配發 */
  private allocateEnemyTallies(difficulty: AiDifficulty): void {
    const enemy = this.state.getGeneral(Faction.Enemy);
    if (!enemy) return;
    const pool = buildAiTallyPool(buildTallyCardCatalog())
      .filter(tally => AI_USABLE_TYPES.includes(tally.troopType as TroopType));
    const tallies = allocateAiTallies({ templateId: enemy.id, troopAptitude: enemy.troopAptitude }, pool, difficulty);
    this.enemyAi.tallyTroopTypes = tallies.map(tally => tally.troopType as TroopType);
    // 天生虎符只綁到該兵種本來就出兵的第一隊（見 takeEnemyNativeTally），不改出兵清單與順序
    this.enemyNativeTally = this.resolveEnemyNativeTally(enemy.id);
  }

  /** 敵將天生虎符：查對照表（enemy-native-tallies.json），目錄沒有或兵種不在 AI 可用清單就不配 */
  private resolveEnemyNativeTally(generalId: string): { tacticId: string; troopType: TroopType; unitName: string; bound: boolean } | null {
    const tacticId = nativeTallyTacticOf(generalId);
    const card = tacticId ? buildTallyCardCatalog().get(tacticId) : undefined;
    if (!tacticId || !card || card.isDisabled || !AI_USABLE_TYPES.includes(card.unitType as TroopType)) return null;
    return { tacticId, troopType: card.unitType as TroopType, unitName: card.unitName, bound: false };
  }

  /** 取出敵將天生虎符要綁的那一隊：兵種相符且尚未綁過 */
  private takeEnemyNativeTally(type: TroopType): { tacticId: string; unitName: string } | null {
    const native = this.enemyNativeTally;
    if (!native || native.bound || native.troopType !== type) return null;
    native.bound = true;
    return { tacticId: native.tacticId, unitName: native.unitName };
  }

  /** 敵方天生虎符綁到部隊上：被動、戰法適性、主將倍率沿用玩家虎符的綁定路徑；星級視為 1★（不改數值） */
  private bindEnemyNativeTally(unit: TroopUnit, tacticId: string): void {
    const profile = buildTallyCardCatalog().get(tacticId)?.affinity ?? null;
    const general = this.state.getGeneral(Faction.Enemy);
    const commander: TallyCommanderInfo | null = general ? toTallyCommander(general.id, general.gender) : null;
    unit.tallyId = `enemy-native:${tacticId}`;
    unit.tallyStarMultiplier = starStatMultiplier(1);
    unit.tallyTemplateId = tacticId;
    applyTallyPassive(unit, tacticId);
    unit.commanderUid = commander?.uid ?? null;
    unit.tallyAffinity = (lane, depth) =>
      resolveTallyDeployMod(profile, commander, this.state.getCell(lane, depth)?.terrain ?? null);
  }

  /** 本場帳本是 QA 預覽補的模擬帳本（PROG-2-9711）：可部署、可委任，戰後不寫回存檔 */
  public isPreviewSortie(): boolean {
    return this.sortie !== null && this.previewSortie;
  }

  public configureSortie(input: CreateSortieInput, options: { preview?: boolean } = {}): SortieState {
    this.previewSortie = options.preview === true;
    // 主將自帶的戰法一定要付得起：上限不夠就墊高到該戰法的成本
    const sortieInput = this.protectedRules ? { ...input, tutorialPoolMin: GAME_CONFIG.tutorialSortiePoolMin } : input;
    this.sortie = ensureTacticCapCovers(createSortieState(sortieInput), getTacticTpCost(this.resolveSeedTacticId({})));
    // 教學戰開場計謀點給滿，第一回合就放得出計謀（PROG-2-9326）；要在墊高上限之後補，才補得到墊高後的上限
    if (this.protectedRules && GAME_CONFIG.tutorialStartTacticFull) this.sortie = { ...this.sortie, tacticCurrent: this.sortie.tacticMax };
    // 池子 = 玩家上限 + 保留線，開場滿點：扣掉保留的 20 後可用量與玩家上限相同
    const enemyTpMax = BASE_TACTIC_CAP + BattleController.ENEMY_TACTIC_TP_RESERVE;
    this.enemyTacticPoints = { current: enemyTpMax, max: enemyTpMax };
    this.sortie = { ...this.sortie, basicCost: this.basicTroopRules.deployCost };
    services().battle.configureFood({ initial: this.sortie.food, max: this.sortie.maxFood, perTurn: 0 });
    return this.sortie;
  }

  /**
   * 部隊撤退（PM 暫定，2026-10-14）：擲骰，命中風險即失敗。
   * 成功：脫離戰場、保留 HP、不算陣亡、不給戰功；失敗：受最大 HP 20% 傷害、留在場上、當回合不能行動。
   * 部隊沒有精力，風險的精力段由指揮武將決定（band，預設 high）。roll 可注入（測試用）。
   * 回傳 null 表示該單位不存在。
   */
  public attemptRetreat(
    unitId: string,
    band: VitalityBand = 'high',
    roll: number = services().session.randomSource(),
  ): RetreatResolution | null {
    const unit = this.state.units.get(unitId);
    if (!unit) return null;
    const result = resolveRetreat(unit.maxHp, unit.currentHp, retreatRiskOf(RETREAT_BASE_RISK, band), roll);
    switch (retreatNextStep(result)) {
      case 'escape':
        this.state.removeUnit(unitId);
        services().buff.clearUnit(unitId);
        return result;
      case 'dead':
        unit.currentHp = 0;
        this.combatResolver.onUnitKilled(unit, null, services());
        return result;
      case 'blocked':
        unit.currentHp = result.hpAfter;
        this.turnManager.markUnitActionBlocked(unitId);
        return result;
    }
  }

  /**
   * 主將忠誠對命令的影響（TRP-09）：忠誠 < 30 時每回合 25% 拒絕執行部署命令。
   * loyalty 為 null 表示沒有忠誠紀錄，不拒令。rand 可注入（測試用）。
   */
  public configureOrderLoyalty(loyalty: number | null, rand?: () => number): void {
    this.orderLoyalty = loyalty;
    this.orderRand = rand ?? (() => services().session.randomSource());
    this.orderRefusedThisTurn = this.rollOrderRefusal();
  }

  private rollOrderRefusal(): boolean {
    return this.orderLoyalty !== null && rollLoyaltyRefusal(this.orderLoyalty, this.orderRand);
  }

  /** 花費計謀點（PROG-2-0084）；沒有出征帳本時視為不需計謀點，直接成功 */
  public trySpendTacticPoints(cost: number): { ok: boolean; reason?: 'TACTIC_SHORT' } {
    if (!this.sortie) return { ok: true };
    const result = spendTactic(this.sortie, cost);
    this.sortie = result.state;
    return result.ok === true ? { ok: true } : { ok: false, reason: result.reason };
  }

  /** 目前帳本（已同步場上存活與剩餘兵力）；沒有出征帳本時回傳 null */
  public getSortieState(): SortieState | null {
    if (!this.sortie) return null;
    this.syncSortieWithField();
    return this.sortie;
  }

  /**
   * 出牌不足說明面板「怎麼補」要的條件（doc_spec_1341 §5.3）。
   * canRetreat：場上是否有可撤回的我方部隊——目前戰場沒有玩家主動撤回單位的入口，固定 false，待有入口再接。
   * canPromote：我方主將尚未到最高階（升階會補兵）。
   */
  public getDeployHelpContext(): { canRetreat: boolean; canPromote: boolean } {
    const rank = this.state.generalAscension.get(Faction.Player)?.generalRank ?? 0;
    return { canRetreat: false, canPromote: this.sortie !== null && rank < GENERAL_RANK_MAX };
  }

  /** 戰後結算：剩餘部隊返還、計算戰損與城市兵源變化；沒有出征帳本時回傳 null */
  public finishSortie(cityTroopsBefore: number, recruitRegen?: number): SortieSummary | null {
    const state = this.getSortieState();
    // 已分勝負時一併算出逐虎符的戰鬥經驗（PROG-2-1752）
    const outcome = tallyBattleOutcome(this.flowStateMachine.result ?? 'ongoing');
    return state ? finishSortie(state, cityTroopsBefore, recruitRegen, outcome) : null;
  }

  /** 陣亡（已從場上移除）的部隊退場兵力 0；存活部隊依血量比例更新剩餘兵力 */
  private syncSortieWithField(): void {
    if (!this.sortie) return;
    let next = this.sortie;
    for (const record of Object.values(next.units)) {
      if (record.retired) continue;
      const unit = this.state.units.get(record.unitId);
      next = unit
        ? updateUnitTroops(next, record.unitId, troopsFromHp(record.troopCost, unit.currentHp, unit.getEffectiveMaxHp()))
        : retireUnit(next, record.unitId, 0);
    }
    this.sortie = next;
  }

  /**
   * 玩家發動武將技能（需 SP 滿能量）。
   * 回傳 true 代表技能成功發動。
   */
  public triggerGeneralSkill(options: GeneralSkillCastOptions = {}): boolean {
    if (!this.canUsePlayerSkills()) return false;
    return this.triggerPlayerSeedTactic(options);
  }

  public canAdvanceBattleTurn(): boolean {
    return this.flowStateMachine.canAdvanceTurn();
  }

  /**
   * 結束回合前是否還有可做的事（PROG-2-10878）：有存活我方單位本回合尚未移動，
   * 或仍有部署名額且本場有出征帳本（可派兵）。兩者都沒有時結束回合不需二次確認。
   */
  public hasPendingPlayerActions(): boolean {
    const playerUnits = Array.from(this.state?.units?.values() ?? [])
      .filter(unit => unit.faction === Faction.Player)
      .map(unit => ({ id: unit.id, alive: unit.currentHp > 0 }));
    return hasPendingPlayerActions({
      playerUnits,
      hasMoved: id => this.turnManager.hasUnitMovedThisTurn(id),
      hasSortie: this.sortie !== null,
      canDeploy: this.turnManager.canDeployPlayer(),
    });
  }

  public getPlayerSeedTacticDescriptor(): { skillId: string; tacticId: string | null; targetMode: BattleSkillTargetMode } | null {
    const general = this.state.playerGeneral;
    if (!general) {
      return null;
    }

    const translated = this.skillSourceTranslator.resolvePrimarySeedTacticDescriptor(general);
    if (translated) {
      return {
        skillId: translated.battleSkillId,
        tacticId: translated.tacticId,
        targetMode: translated.targetMode,
      };
    }

    const fallbackSkillId = general.skillId ?? general.battlePrimarySkillId ?? null;
    if (!fallbackSkillId) {
      return null;
    }

    return {
      skillId: fallbackSkillId,
      tacticId: null,
      targetMode: resolveBattleSkillTargetMode(fallbackSkillId, BattleSkillTargetMode.EnemyAll),
    };
  }

  /** 本次施放實際使用的戰法 id：呼叫端指定優先，否則用主戰法；UI 預檢與施放扣點共用這一個來源。 */
  private resolveSeedTacticId(options: Pick<GeneralSkillCastOptions, 'tacticId'> = {}): string | null {
    return options.tacticId ?? this.getPlayerSeedTacticDescriptor()?.tacticId ?? null;
  }

  /** 有出征帳本時，目前計謀點是否付得起這個戰法；demo 沒有帳本時免扣點。 */
  private canAffordTactic(tacticId: string | null): boolean {
    return !this.sortie || this.sortie.tacticCurrent >= getTacticTpCost(tacticId);
  }

  /** 計謀是否還要主將 SP 滿：有出征帳本時只扣計謀點（PROG-2-9323）；沒有帳本時沒有點數可扣，照舊用 SP 把關。 */
  /** 我方計謀目前沒達成的施放條件（例如火攻要起風）；可以施放時回 null。計謀鈕用它反灰並寫出條件（PROG-2-9333） */
  public getPlayerSeedTacticUnmetCondition(): TacticCondition | null {
    return this.skillDispatcher.findUnmetGeneralTacticCondition(Faction.Player, this.resolveSeedTacticId({}));
  }

  /** 長按戰法說明用：戰法庫定義與施放消耗（資料來源同施放扣點，PROG-2-12025） */
  public getTacticTooltipSource(tacticId: string | null): { def: CanonicalTacticDefinition; cost: number } | null {
    const def = tacticId ? this.tacticDefinitionMap.get(tacticId) : undefined;
    return def ? { def, cost: getTacticTpCost(tacticId) } : null;
  }

  public seedTacticNeedsSp(): boolean {
    return GAME_CONFIG.seedTacticRequiresFullSp || !this.sortie;
  }

  /**
   * UI 與目標選取共用目前戰法的計謀點門檻；demo 沒有帳本時免扣點。
   * 傳入 options.tacticId 時以該戰法計價，與實際施放（triggerPlayerSeedTactic）同一來源。
   */
  public getPlayerTacticPointState(options: Pick<GeneralSkillCastOptions, 'tacticId'> = {}): { current?: number; max?: number; enabled: boolean } {
    const descriptor = this.getPlayerSeedTacticDescriptor();
    return { current: this.sortie?.tacticCurrent, max: this.sortie?.tacticMax,
      enabled: !!descriptor && this.canAffordTactic(this.resolveSeedTacticId(options)) };
  }

  /**
   * 戰法施放共用入口（PROG-2-0916）：玩家與敵方都經此分派，保證同一套結算。
   * 只負責分派到 dispatcher，不扣點、不重設 SP、不發事件；資源與事件由呼叫端決定。
   */
  public castBattleSkill(
    faction: Faction,
    options: GeneralSkillCastOptions = {},
    sourceType: SkillSourceType = SkillSourceType.SeedTactic,
  ): SkillExecutionResult {
    if (sourceType === SkillSourceType.SeedTactic) {
      return this.skillDispatcher.dispatchSeedTactic(faction, options);
    }
    return this.skillDispatcher.dispatchDirectBattleSkill(options.battleSkillId ?? null, sourceType, faction, options);
  }

  /**
   * 敵方選技（PROG-2-0918）：戰法槽 → 戰法庫候選 → 填入預估數值 → AI 規則選一招。
   * 數值暫定：單體傷害以我方血量最低的單位估算，倍率 1、地形平原；效果值與地形不填（分數為 0）。
   * 沒有可選戰法或戰法庫查不到 battleSkillId 時回 null，呼叫端退回武將主技能。
   */
  public chooseEnemyTactic(): { tacticId: string; battleSkillId: string; targetUnitUid?: string } | null {
    this.enemyTacticDeclinedFlag = false;
    const general = this.state.enemyGeneral;
    if (!general) return null;

    const library = Array.from(this.tacticDefinitionMap.values()).map(def => ({ id: def.id, category: def.category }));
    const allCandidates = buildEnemyTacticCandidates(general.tacticSlots, library);
    if (allCandidates.length === 0) return null;
    // TP 付不起（扣完低於保留線）的戰法不進候選池；全部付不起就改普攻、點數留著回復
    const candidates = allCandidates.filter(candidate => this.canEnemyAffordTactic(candidate.tacticId));
    if (candidates.length === 0) { this.enemyTacticDeclinedFlag = true; return null; }

    const playerUnits = this.livingUnitsOf(Faction.Player);
    const enemyUnits = this.livingUnitsOf(Faction.Enemy);
    const situation: TacticAiSituation = {
      enemyHp: playerUnits.map(unit => unit.currentHp),
      allyLowestHpRate: enemyUnits.length === 0
        ? 1
        : Math.min(...enemyUnits.map(unit => unit.currentHp / unit.maxHp)),
    };

    const metrics: Record<string, TacticMetrics> = {};
    const weakest = playerUnits.reduce<TroopUnit | null>(
      (lowest, unit) => (lowest === null || unit.currentHp < lowest.currentHp ? unit : lowest),
      null,
    );
    if (weakest) {
      const damage = this.estimateEnemyStrikeDamage(general, weakest);
      const playerCellsForAoe = playerUnits.map(unit => ({ lane: unit.lane, depth: unit.depth }));
      for (const candidate of candidates) {
        if (candidate.category === 'single-damage') {
          // 群傷（PROG-2-9852）：依戰法設定估算同時打到幾個我方單位
          const battleSkillId = this.tacticDefinitionMap.get(candidate.tacticId)?.battleSkillId ?? null;
          const profile = battleSkillId ? resolveBattleSkillProfile(battleSkillId) : null;
          const hitCount = profile
            ? estimateTacticHitCount(profile.targetMode, playerCellsForAoe, { maxTargets: profile.maxTargets, areaRadius: profile.areaRadius })
            : 1;
          metrics[candidate.tacticId] = { estimatedDamage: damage, hitCount };
        }
      }
    }

    const playerCells = playerUnits.map(unit => ({ lane: unit.lane, depth: unit.depth }));
    const denseArea = hasDenseArea(playerCells);
    const hasChokePoint = hasChokePointLane(playerCells);
    const lowestAllyMissingHp = enemyUnits.reduce((most, unit) => Math.max(most, unit.maxHp - unit.currentHp), 0);
    for (const candidate of candidates) {
      if (candidate.category === 'tile-scene') {
        metrics[candidate.tacticId] = { ...metrics[candidate.tacticId], denseArea, hasChokePoint };
      }
      if (candidate.category === 'buff-heal') {
        const battleSkillId = this.tacticDefinitionMap.get(candidate.tacticId)?.battleSkillId ?? null;
        const profile = battleSkillId ? resolveBattleSkillProfile(battleSkillId) : null;
        metrics[candidate.tacticId] = {
          effectValue: estimateHealValue(profile, general.maxHp, lowestAllyMissingHp),
        };
      }
    }

    // 召喚類（PROG-2-10253，doc_spec_1359 §2.5）：依戰況算打分；0 分（不用條件）者連低 IQ 的隨機池都不進
    const summonValues = new Map<string, number>();
    for (const candidate of candidates) {
      if (candidate.category !== 'summon') continue;
      const battleSkillId = this.tacticDefinitionMap.get(candidate.tacticId)?.battleSkillId ?? null;
      const spec = battleSkillId ? resolveBattleSkillProfile(battleSkillId)?.summon : undefined;
      const value = spec ? this.enemySummonValue(spec) : 0;
      summonValues.set(candidate.tacticId, value);
      metrics[candidate.tacticId] = { summonValue: value };
    }
    const pickable = candidates.filter(candidate => candidate.category !== 'summon' || (summonValues.get(candidate.tacticId) ?? 0) > 0);
    if (pickable.length === 0) { this.enemyTacticDeclinedFlag = true; return null; }

    // 依 AI 智力分級挑技（PROG-2-1466）：低 IQ 隨機、中 IQ 最高傷害、高 IQ 以上與未套難度表走情境打分
    const tacticId = pickTacticByIq(
      this.state.aiTacticIq,
      fillTacticNumbers(pickable, metrics),
      situation,
      () => services().session.randomSource(),
    );
    if (!tacticId) { this.enemyTacticDeclinedFlag = true; return null; }
    const battleSkillId = this.tacticDefinitionMap.get(tacticId)?.battleSkillId;
    if (!battleSkillId) return null;
    const profile = resolveBattleSkillProfile(battleSkillId);
    const targetUnitUid = profile ? this.pickEnemyTacticTarget(profile, playerUnits, enemyUnits) : undefined;
    return targetUnitUid ? { tacticId, battleSkillId, targetUnitUid } : { tacticId, battleSkillId };
  }

  /**
   * 敵將戰法自動索敵（PROG-2-9853，規格 doc_spec_0360 §1）：
   * 單體攻擊取我方血量比例最低者；單體友軍（治療）取血量 <50% 中最低的友軍；範圍戰法取覆蓋我方最多單位的錨點（<2 人退回預設目標）。
   * 有射程加成的戰法交給選目標器的射程過濾，不指定；找不到時回 undefined 走預設目標。
   */
  private pickEnemyTacticTarget(
    profile: BattleSkillProfile,
    playerUnits: readonly TroopUnit[],
    enemyUnits: readonly TroopUnit[],
  ): string | undefined {
    if (profile.rangeBonus) return undefined;
    const toAim = (unit: TroopUnit): AimUnit => ({ unitId: unit.id, hp: unit.currentHp, maxHp: unit.maxHp, x: unit.lane, y: unit.depth });
    switch (profile.targetMode) {
      case BattleSkillTargetMode.EnemySingle:
        return pickLowestHpEnemy(playerUnits.map(toAim))?.unitId;
      case BattleSkillTargetMode.AllySingle:
        return pickSupportLowAlly(enemyUnits.map(toAim))?.unitId;
      case BattleSkillTargetMode.Area: {
        const radius = Math.max(0, profile.areaRadius ?? 0);
        const anchors = playerUnits.map(center => ({
          x: center.lane,
          y: center.depth,
          hitCount: playerUnits.filter(u => Math.max(Math.abs(u.lane - center.lane), Math.abs(u.depth - center.depth)) <= radius).length,
        }));
        const pick = pickEnemyCluster(anchors, playerUnits.map(toAim), { x: 0, y: 0 });
        if (pick?.kind !== 'anchor') return undefined;
        return playerUnits.find(u => u.lane === pick.anchor.x && u.depth === pick.anchor.y)?.id;
      }
      default:
        return undefined;
    }
  }

  /**
   * 敵方本回合是否不放戰法（PROG-2-1466）：難度表禁用戰法，或低 IQ 沒抽中 30%。
   * 不出手時 SP 保留，下回合再判斷。
   */
  /** 敵將計謀點（裁決 11/23：跟玩家一樣扣點，並保留 20 點作防禦）；沒有出征帳本（demo）時為 null，不限制。 */
  private enemyTacticPoints: { current: number; max: number } | null = null;
  public static readonly ENEMY_TACTIC_TP_RESERVE = 20;

  public getEnemyTacticPoints(): { current: number; max: number } | null {
    return this.enemyTacticPoints ? { ...this.enemyTacticPoints } : null;
  }

  /** 付完戰法後仍留得住保留點數才算付得起 */
  private canEnemyAffordTactic(tacticId: string | null): boolean {
    if (!this.enemyTacticPoints) return true;
    return this.enemyTacticPoints.current - getTacticTpCost(tacticId) >= BattleController.ENEMY_TACTIC_TP_RESERVE;
  }

  /** 敵將施放戰法成功後扣點；沒有戰法 id（退回主技能）或沒有點數池時不扣 */
  public spendEnemyTacticPoints(tacticId: string | null): void {
    if (!this.enemyTacticPoints || !tacticId) return;
    this.enemyTacticPoints.current = Math.max(0, this.enemyTacticPoints.current - getTacticTpCost(tacticId));
  }

  /** 敵方召喚打分（summonAiValue）：把戰場狀態整理成 SummonAiSituation */
  private enemySummonValue(spec: SummonSpec): number {
    const enemyCell = this.enemyGeneralUnitId ? this.state.units.get(this.enemyGeneralUnitId) : undefined;
    if (!enemyCell) return 0;
    const own = this.livingUnitsOf(Faction.Enemy);
    const opp = this.livingUnitsOf(Faction.Player);
    const ownTroops = own.filter(u => u.id !== this.enemyGeneralUnitId);
    const oppTroops = opp.filter(u => u.id !== this.playerGeneralUnitId);
    const lanes = GAME_CONFIG.GRID_LANES;
    const depths = GAME_CONFIG.GRID_DEPTH;
    const cell = pickSummonCell(Faction.Enemy, enemyCell.lane, enemyCell.depth, { lanes, depths }, (l, d) => {
      const c = this.state.getCell(l, d);
      return !!c && !c.occupantId;
    });
    const ownLanes = new Set(ownTroops.map(u => u.lane));
    const pressure = oppTroops.some(u => u.depth >= depths - 3); // 敵方底線在最大深度；我方兵推到前 2 格內
    return summonAiValue(spec, {
      hasFreeCell: cell !== null,
      aliveSummons: own.filter(u => u.summonedBy !== null).length,
      ownTroops: ownTroops.length,
      opposingTroops: oppTroops.length,
      emptyOwnLanes: lanes - ownLanes.size,
      laneUnderPressure: pressure,
      highIq: this.state.aiTacticIq !== 'LOW',
    });
  }

  /** 最近一次 chooseEnemyTactic 是否「有候選但沒有值得放的」（PROG-2-9848）；供回合結算改普攻。 */
  private enemyTacticDeclinedFlag = false;
  public enemyTacticDeclined(): boolean {
    return this.enemyTacticDeclinedFlag;
  }

  public shouldEnemyHoldTactic(): boolean {
    if (!this.state.aiCanUseTactics) return true;
    return aiHoldsTactic(this.state.aiTacticIq, () => services().session.randomSource());
  }

  /** 敵將單次攻擊對指定我方單位的預估傷害（倍率 1、平原；敵方選技與奧義擊殺估算共用） */
  private estimateEnemyStrikeDamage(general: GeneralUnit, defender: TroopUnit): number {
    const formula = new FormulaSystem();
    const attackerInt = general.int > general.str;
    const attackerAttack = formula.calculateGeneralAttack(
      attackerInt
        ? { int: general.int, lea: general.lea, maxHp: general.maxHp }
        : { str: general.str, lea: general.lea, maxHp: general.maxHp },
    );
    return estimateTacticDamage(
      {
        attackerAttack,
        defenderDefense: defender.getEffectiveDefense(),
        attackerType: attackerInt ? TroopType.Archer : TroopType.Infantry,
        defenderType: defender.type,
        attackerTerrain: TerrainType.Plain,
        defenderTerrain: TerrainType.Plain,
        attackBonus: general.attackBonus,
      },
      1,
      formula,
    );
  }

  /**
   * 敵方奧義決策（AIS-07）：難度表允許、精力已滿、有解鎖奧義，且奧義判斷（同 shouldFactionCastUltimate）通過時，回傳奧義組合。
   */
  public chooseEnemyUltimate(): { battleSkillId: string; ultimateId: string } | null {
    const general = this.state.getGeneral(Faction.Enemy);
    if (!general || !this.state.aiCanUseUltimate || !general.canUseSkill()) return null;

    const ultimateId = general.ultimateSlots.find(slot => isUltimateSlotUnlocked(slot, general.rebirthCount))?.ultimateId;
    if (!ultimateId) return null;
    // 奧義綁定了已實作的戰法（PROG-2-1339）就施放它本身的效果；否則沿用武將主技能（舊路徑）
    const linkedSkillId = findUltimateBattleSkillId(ultimateId);
    const linked = linkedSkillId && resolveBattleSkillProfile(linkedSkillId) && isBattleSkillImplemented(linkedSkillId) ? linkedSkillId : null;
    const battleSkillId = linked ?? general.skillId;
    if (!battleSkillId) return null;

    const shouldUse = this.shouldFactionCastUltimate(Faction.Enemy, general, this.state.aiIq, this.state.aiUltimateRules, ultimateId);
    return shouldUse ? { battleSkillId, ultimateId } : null;
  }

  /**
   * 奧義施放判斷（PROG-2-9723）：敵方 AI 與委任代打共用，依 IQ 與精力比例（aiShouldUseUltimate）加上家族審批（aiUltimateFamilyPermits）。
   * 數值暫定（PM 裁定）：estimatedKills＝目前存活、兵力 ≤ 施放者單次預估傷害的對方單位數（範圍暫以全體對方計）；
   * isLosing＝施放陣營存活單位少於對方。沒有 rules（未設定難度表）時不放。
   */
  private shouldFactionCastUltimate(
    faction: Faction,
    general: GeneralUnit,
    iq: AiIqLevel,
    rules: AiUltimateRules | null,
    ultimateId: string,
    delegate = false,
  ): boolean {
    if (!rules) return false;
    const foe = faction === Faction.Enemy ? Faction.Player : Faction.Enemy;
    const ownCount = this.livingUnitsOf(faction).length;
    const foeCount = this.livingUnitsOf(foe).length;
    const estimatedKills = this.livingUnitsOf(foe)
      .filter(unit => unit.currentHp <= this.estimateEnemyStrikeDamage(general, unit)).length;
    const isLosing = ownCount < foeCount;
    return aiShouldUseUltimate({
      iq,
      vitality: general.vitality,
      maxVitality: general.maxVitality,
      enemyCount: foeCount,
      estimatedKills,
      isLosing,
      rules,
      delegate,
    }) && aiUltimateFamilyPermits(findUltimateFamily(ultimateId), {
      estimatedKills,
      enemyCount: foeCount,
      selfHpRatio: general.maxHp > 0 ? general.currentHp / general.maxHp : 0,
      allyHpRatio: this.hpRatioOf(faction),
      isLosing,
    });
  }

  /** 委任代打奧義判斷用 IQ：委任品質對應的 IQ 不低於 ultimateRules.delegateMinIq（PROG-2-9728）；敵方不經過這裡 */
  private delegateUltimateIq(quality: DelegateQuality): AiIqLevel {
    const iq = delegateAiIqOf(quality);
    const floor = this.state.aiUltimateRules?.delegateMinIq ?? iq;
    return raiseIqToFloor(iq, floor);
  }

  /** 敵方施放奧義：生效後才清空精力並發事件（與玩家奧義同一套 SP 規則） */
  private tryEnemyUltimate(): void {
    const choice = this.chooseEnemyUltimate();
    if (!choice) return;

    const result = this.castBattleSkill(
      Faction.Enemy,
      { battleSkillId: choice.battleSkillId, ultimateId: choice.ultimateId },
      SkillSourceType.Ultimate,
    );
    if (!result.applied) return;

    const general = this.state.getGeneral(Faction.Enemy);
    if (!general) return;
    general.currentSp = 0;
    services().event.emit(EVENT_NAMES.GeneralSpChanged, {
      faction: Faction.Enemy,
      sp: general.currentSp,
      maxSp: general.maxSp,
    });
    services().event.emit(EVENT_NAMES.GeneralSkillUsed, {
      faction: Faction.Enemy,
      skillName: choice.battleSkillId,
      skillId: choice.battleSkillId,
      ultimateId: choice.ultimateId,
      sourceType: SkillSourceType.Ultimate,
      generalName: general.name,
    });
  }

  /** 某陣營存活兵力的血量比例（0~1）；沒有存活單位時回傳 0 */
  private hpRatioOf(faction: Faction): number {
    const units = this.livingUnitsOf(faction);
    const maxHp = units.reduce((sum, unit) => sum + unit.maxHp, 0);
    const currentHp = units.reduce((sum, unit) => sum + unit.currentHp, 0);
    return maxHp > 0 ? currentHp / maxHp : 0;
  }

  private livingUnitsOf(faction: Faction): TroopUnit[] {
    return Array.from(this.state.units.values()).filter(unit => unit.faction === faction && unit.currentHp > 0);
  }

  /** 殘局判斷（FORM-10）：每回合切換時更新合計兵力峰值，達條件就進入殘局模式並只發一次事件 */
  /** 軍師智謀能量（SCN-10，PROG-2-1553）：每回合依我方主將智力累積，滿了觸發全軍鼓舞（HUD 未做） */
  private updateWisdomMeter(): void {
    const player = this.state.playerGeneral;
    if (!player) return;
    const step = advanceWisdomMeter(this.state.wisdomMeter, player.int);
    this.state.wisdomMeter = step.meter;
    if (step.triggered) {
      this.state.wisdomTriggerCount += 1;
      // 全局增幅（PROG-2-1574，暫定）：我方全軍士氣 +20
      applyWisdomSurge(this.state.units.values(), Faction.Player);
    }
  }

  private updateLastSpurtMode(): void {
    const living = this.livingUnitsOf(Faction.Player).length + this.livingUnitsOf(Faction.Enemy).length;
    this.state.peakTroopCount = Math.max(this.state.peakTroopCount, living);
    if (this.state.lastSpurtMode) return;
    const turn = services().battle.getSnapshot().turn;
    const reason = lastSpurtReasonOf({ turn, livingTroops: living, peakTroops: this.state.peakTroopCount });
    if (reason === null) return;
    this.state.lastSpurtMode = true;
    services().event.emit(EVENT_NAMES.LastSpurtEntered, { turn, reason });
  }

  /** 破釜沉舟體力燃燒（FORM-07）：殘局中每回合依部隊平均速度與士氣扣主將體力。 */
  private burnLastSpurtStamina(): void {
    if (!this.state.lastSpurtMode) return;
    const turn = services().battle.getSnapshot().turn;
    for (const faction of [Faction.Player, Faction.Enemy]) {
      const general = this.state.getGeneral(faction);
      const units = this.livingUnitsOf(faction);
      if (!general || units.length === 0) continue;
      const before = this.state.generalStamina.get(faction) ?? staminaPool(general.maxHp);
      if (before === 0) continue;
      const speed = units.reduce((sum, unit) => sum + unit.getEffectiveMoveRange(), 0) / units.length;
      const morale = units.reduce((sum, unit) => sum + unit.morale, 0) / units.length;
      const after = burnStamina(before, speed, willOf(morale, general.luk));
      this.state.generalStamina.set(faction, after);
      if (after === 0) services().event.emit(EVENT_NAMES.StaminaExhausted, { faction, turn });
    }
  }

  public triggerPlayerSeedTactic(options: GeneralSkillCastOptions = {}): boolean {
    if (!this.canUsePlayerSkills()) return false;

    const general = this.state.playerGeneral;
    const needsSp = this.seedTacticNeedsSp();
    if (!general || (needsSp && !general.canUseSkill())) return false;

    const descriptor = this.getPlayerSeedTacticDescriptor();
    const tacticId = this.resolveSeedTacticId(options);
    // 有出征帳本時，戰法要先付計謀點（PROG-2-0085）；點數不足直接不施放、不扣精力
    const tpCost = getTacticTpCost(tacticId);
    if (!this.canAffordTactic(tacticId)) return false;

    const result = this.castBattleSkill(Faction.Player, {
      ...options,
      battleSkillId: options.battleSkillId ?? descriptor?.skillId ?? null,
      tacticId,
    });
    if (!result.applied) return false;

    this.trySpendTacticPoints(tpCost);
    if (needsSp) general.currentSp = 0;
    services().event.emit(EVENT_NAMES.GeneralSpChanged, {
      faction: Faction.Player,
      sp: general.currentSp,
      maxSp: general.maxSp,
    });
    services().event.emit(EVENT_NAMES.GeneralSkillUsed, {
      faction: Faction.Player,
      skillName: result.battleSkillId,
      skillId: result.battleSkillId,
      sourceType: SkillSourceType.SeedTactic,
    });
    return true;
  }

  public triggerPlayerBattleSkill(
    skillId: string,
    sourceType: SkillSourceType,
    options: GeneralSkillCastOptions = {},
  ): boolean {
    if (!this.canUsePlayerSkills()) return false;
    // 殼戰法效果未實作：不施放，SP／TP 都不動（PROG-2-0933）
    if (!isBattleSkillImplemented(skillId)) return false;

    if (sourceType === SkillSourceType.SeedTactic) {
      return this.triggerPlayerSeedTactic({
        ...options,
        battleSkillId: options.battleSkillId ?? skillId,
      });
    }

    const general = this.state.playerGeneral;
    if (!general?.canUseSkill() || !skillId) return false;

    const result = this.skillDispatcher.dispatchDirectBattleSkill(skillId, sourceType, Faction.Player, options);
    if (!result.applied) return false;

    general.currentSp = 0;
    services().event.emit(EVENT_NAMES.GeneralSpChanged, {
      faction: Faction.Player,
      sp: general.currentSp,
      maxSp: general.maxSp,
    });
    services().event.emit(EVENT_NAMES.GeneralSkillUsed, {
      faction: Faction.Player,
      skillName: skillId,
      skillId,
      sourceType,
      ...(options.ultimateId ? { ultimateId: options.ultimateId } : {}),
    });
    return true;
  }

  /**
   * 放招前預覽（唯讀，PROG-2-11160）：長按計謀鈕或奧義列時用。參數取法與實際施放（BattleSkillTargetingFlow →
   * triggerPlayerBattleSkill）一致。不扣任何資源；不能放或招式不直接扣血時回 null。
   */
  public previewPlayerSkill(
    skillId: string,
    sourceType: SkillSourceType,
    ultimateId?: string,
    aim?: Pick<GeneralSkillCastOptions, 'targetUnitUid' | 'targetTileId'>,
  ): SkillPreviewEntry[] | null {
    if (!this.canUsePlayerSkills()) return null;
    const targetMode = resolveBattleSkillTargetMode(skillId, BattleSkillTargetMode.EnemyAll);
    const options: GeneralSkillCastOptions = sourceType === SkillSourceType.SeedTactic
      ? { targetMode, battleSkillId: skillId, tacticId: this.resolveSeedTacticId({}), ...aim }
      : { targetMode, ultimateId, ...aim };
    return previewSkillDamage({
      state: this.state,
      dispatcher: this.skillDispatcher,
      combatResolver: this.combatResolver,
      getGeneralUnitId: (faction) => (faction === Faction.Player ? this.playerGeneralUnitId : this.enemyGeneralUnitId),
    }, Faction.Player, sourceType, skillId, options);
  }

  /**
   * 選目標預覽用（唯讀）：組出「游標停在 anchorCell 時按下去」會送進執行器的請求。
   * 參數取法與 BattleSkillTargetingFlow.handleSkillTargetClick 一致：點敵單位的招式用 targetUnitUid（格上不是敵軍就不帶），
   * 點格子的招式用 targetTileId。不扣資源、不發事件；不能放時回 null。
   */
  public buildSkillPreviewRequest(
    skillId: string,
    sourceType: SkillSourceType,
    anchorCell: { lane: number; depth: number },
    ultimateId?: string,
  ): BattleSkillRequest | null {
    const targetMode = resolveBattleSkillTargetMode(skillId, BattleSkillTargetMode.EnemyAll);
    const byUnit = targetMode === BattleSkillTargetMode.EnemySingle
      || targetMode === BattleSkillTargetMode.Line
      || targetMode === BattleSkillTargetMode.Fan;
    const occupantId = this.state.getCell(anchorCell.lane, anchorCell.depth)?.occupantId ?? null;
    const occupant = occupantId ? this.state.units.get(occupantId) ?? null : null;
    const options: GeneralSkillCastOptions = {
      targetMode,
      battleSkillId: skillId,
      ultimateId,
      ...(sourceType === SkillSourceType.SeedTactic ? { tacticId: this.resolveSeedTacticId({}) } : {}),
      ...(byUnit
        ? (occupant && occupant.faction === Faction.Enemy && !occupant.isDead() ? { targetUnitUid: occupant.id } : {})
        : { targetTileId: `${anchorCell.lane},${anchorCell.depth}` }),
    };
    return this.skillDispatcher.planPreviewRequest(Faction.Player, sourceType, skillId, options);
  }

  /** 選目標預覽用（唯讀）：執行器目前看到的盤面查詢介面，交給 BattleSkillTargetSelector.selectPreviewCells */
  public getSkillPreviewContext(): BattleSkillExecutionContext {
    return this.skillDispatcher.buildBattleSkillExecutionContext();
  }

  /**
   * 觸發虎符來源的戰法技能（G-1 Tiger Tally）。
   * 路徑：TigerTallyTacticAdapter → BattleSkillSourceTranslator → executeBattleSkillRequest
   * 不消耗 SP；skill profile 決定傷害、穿甲或爆擊加成。
   */
  public triggerTigerTallySkill(
    tallyCard: TigerTallySkillCarrier,
    ownerUid: string,
    options: TigerTallyTacticRequestOptions,
  ): SkillExecutionResult {
    if (!this.canUsePlayerSkills()) {
      return {
        requestId: `${ownerUid}:tiger-tally-locked`,
        battleSkillId: options.battleSkillId ?? 'unknown',
        applied: false,
        blockedReason: 'battle-locked',
        deltas: [],
        battleLogLines: ['Battle flow locked: cannot cast tiger tally skill in the current phase'],
      };
    }

    const request = this.skillSourceTranslator.buildTigerTallyRequest(tallyCard, ownerUid, options);
    if (!request) {
      return {
        requestId: `${ownerUid}:tiger-tally-invalid`,
        battleSkillId: options.battleSkillId ?? 'unknown',
        applied: false,
        blockedReason: 'invalid-tally-request',
        deltas: [],
        battleLogLines: ['TigerTally: invalid carrier or missing battleSkillId'],
      };
    }
    return this.skillDispatcher.executeBattleSkillRequest(request);
  }

  // ─── 回合推進（玩家部署完畢後由 UI 呼叫）────────────────────────────────

  /**
   * 敵方下一手預告（PROG-2-11205）：依「當下局面」推估敵軍本回合可能出兵的路線並發事件，回傳推估路線（0 起算）。
   * 只是推估：用另一個 EnemyAI 套同樣設定、自帶固定亂數試算，不吃存檔亂數源、不改任何戰場狀態；
   * 敵軍仍在自己的回合當場決定，可能臨時改手。教學戰與戰鬥結束後不推估，回傳 null。
   */
  public publishEnemyIntent(): readonly number[] | null {
    if (this.protectedRules || this.flowStateMachine.isFinished()) return null;
    const turn = services().battle.getSnapshot().turn;
    let seed = turn;
    const estimator = new EnemyAI(() => (seed = (seed * 9301 + 49297) % 233280) / 233280);
    estimator.copyDeploySettingsFrom(this.enemyAi);
    const deployCount = getAIDeployCount({ difficultyBonus: this.state.aiDifficultyBonus }, turn);
    const planned = estimator.decideDeploy(this.state, this.turnManager.enemyFood, deployCount).map((d) => d.lane);
    const lanes = this.state.ougi.reinforceLimit.has(Faction.Enemy) ? planned.slice(0, 1) : planned;
    services().event.emit(EVENT_NAMES.EnemyIntentChanged, { turn, lanes });
    return lanes;
  }

  /**
   * 執行一個完整的回合自動流程：
   *   敵方部署 → 自動移動 → 戰鬥結算 → 特殊行動 → 勝敗判定
   *
   * 若結果為 "ongoing"，自動推進至下一回合（補充玩家糧草）。
   */
  public advanceTurn(): BattleResult {
    this.runDelegateDeployBeforeTurn();
    if (!this.flowStateMachine.beginTurnResolution()) {
      return this.flowStateMachine.result ?? 'ongoing';
    }

    const result = this.executeRuntimeTurnPlan(this.buildTurnPhaseExecutors(), false);
    this.pendingAdvanceTurnResult = result;
    return result;
  }

  public resolvePlayerTurn(): BattleResult {
    this.runDelegateDeployBeforeTurn();
    if (!this.flowStateMachine.beginTurnResolution()) {
      return this.flowStateMachine.result ?? 'ongoing';
    }

    const result = this.executeRuntimeTurnPlan(this.buildPlayerTurnPhaseExecutors(), false);
    if (result !== 'ongoing') {
      return this.commitBattleResult(result);
    }
    // 營帳佔領（PM 暫定）：我方單位回合結束時站在營帳格上即勝利
    const campResult = resolveCampCapture(this.state);
    if (campResult) {
      this.commitBattleResult(campResult);
      // 營帳佔領也要對外宣告結束，否則結算窗不出現、玩家卡在戰場（PROG-2-9414）
      announceBattleEnd(this.state, campResult, { cause: 'camp' });
      return campResult;
    }
    return result;
  }

  public resolveEnemyTurn(): BattleResult {
    if (this.flowStateMachine.isFinished()) return this.flowStateMachine.result!;
    if (this.pendingEnemyTurnResult !== null) return this.pendingEnemyTurnResult;
    const result = this.executeRuntimeTurnPlan(this.buildEnemyTurnPhaseExecutors(), false);
    this.pendingEnemyTurnResult = result;
    return result;
  }

  public finalizeEnemyTurn(): BattleResult {
    if (this.flowStateMachine.isFinished()) {
      this.pendingEnemyTurnResult = null;
      return this.flowStateMachine.result!;
    }
    const result = this.pendingEnemyTurnResult;
    if (result === null) {
      return this.flowStateMachine.result ?? 'ongoing';
    }

    this.pendingEnemyTurnResult = null;
    if (result === 'ongoing') {
      this.finalizeRuntimeTurnCycleSafely();
      // 回合數剛前進到超過上限：當下就判定（PROG-2-9414），不要讓玩家多看一個打不了的回合、再按一次結束才出結算
      if (services().battle.isTurnLimitReached()) {
        return this.commitBattleResult(this.checkVictory());
      }
    }
    return this.commitBattleResult(result);
  }

  /**
   * 回合收尾丟錯時仍要讓流程回到可下指令、且回合數照樣前進（PROG-2-9404）：
   * 收尾裡任一步（buff 結算、天氣、地格 buff…）出錯，不能讓狀態機卡在「結算中」或回合數原地不動。
   */
  private finalizeRuntimeTurnCycleSafely(): void {
    const battle = services().battle;
    const turnBefore = battle.getSnapshot().turn;
    try {
      this.finalizeRuntimeTurnCycle();
    } catch (error) {
      UCUFLogger.error(LogCategory.BATTLE, '[BattleController] 回合收尾失敗，強制推進回合並回到可下指令', error);
      if (battle.getSnapshot().turn === turnBefore) battle.nextTurn();
    }
  }

  public finalizeAdvanceTurn(): BattleResult {
    const result = this.pendingAdvanceTurnResult;
    if (result === null) {
      return this.flowStateMachine.result ?? 'ongoing';
    }

    this.pendingAdvanceTurnResult = null;
    if (result === 'ongoing') {
      this.finalizeRuntimeTurnCycle();
      // 同 finalizeEnemyTurn：回合數超過上限當下就判定（PROG-2-9414）
      if (services().battle.isTurnLimitReached()) {
        return this.commitBattleResult(this.checkVictory());
      }
    }
    return this.commitBattleResult(result);
  }

  private createBattleRuntimeContext(): BattleRuntimeContext {
    return this.createBattleRuntimeContextWithFinalize(true);
  }

  private createBattleRuntimeContextWithFinalize(finalizeTurnCycle: boolean): BattleRuntimeContext {
    return {
      state: this.state,
      battleTactic: this.state.battleTactic,
      executePhase: (phaseName) => this.executeRuntimePhase(phaseName),
      finalizeTurnCycle: () => {
        if (finalizeTurnCycle) {
          this.finalizeRuntimeTurnCycle();
        }
      },
    };
  }

  private buildTurnPhaseExecutors(): readonly BattlePhaseExecutor[] {
    return [
      ...this.buildPlayerTurnPhaseExecutors(),
      ...this.buildEnemyTurnPhaseExecutors(),
    ];
  }

  /**
   * 非攻擊結算的傷害（位移受阻、七進七出穿透）：致死時與技能傷害一致，走陣亡流程
   * （移出戰場、釋放格子、發 UnitDied、主將陣亡判定）。
   */
  private applyNonCombatDamage(target: TroopUnit, damage: number, damageSource: string): void {
    const svc = services();
    this.combatResolver.applyUnitDamage(target, damage, null, {
      attackerId: null,
      attackerLane: null,
      attackerDepth: null,
      damageSource,
      allowDamageLink: false,
    });
    if (!target.isDead()) return;
    if (target.id === this.playerGeneralUnitId) {
      this.combatResolver.onGeneralUnitKilled(Faction.Player, svc);
    } else if (target.id === this.enemyGeneralUnitId) {
      this.combatResolver.onGeneralUnitKilled(Faction.Enemy, svc);
    }
    this.combatResolver.onUnitKilled(target, null, svc);
  }

  private buildPlayerTurnPhaseExecutors(): readonly BattlePhaseExecutor[] {
    return [
      createBattlePhaseExecutor('player-auto-move', (context) => context.executePhase('player-auto-move')),
      createBattlePhaseExecutor('player-tile-effect', (context) => context.executePhase('player-tile-effect')),
      createBattlePhaseExecutor('player-combat-resolve', (context) => context.executePhase('player-combat-resolve')),
      createBattlePhaseExecutor('player-special-resolve', (context) => context.executePhase('player-special-resolve')),
      createBattlePhaseExecutor('victory-check', (context) => context.executePhase('victory-check')),
    ];
  }

  private buildEnemyTurnPhaseExecutors(): readonly BattlePhaseExecutor[] {
    return [
      // 先部署、後行動（使用者 2026-11-17 定案，PROG-2-9397）：與我方相同，剛部署的部隊當回合就前進或攻擊
      createBattlePhaseExecutor('enemy-deploy', (context) => context.executePhase('enemy-deploy')),
      createBattlePhaseExecutor('enemy-auto-move', (context) => context.executePhase('enemy-auto-move')),
      createBattlePhaseExecutor('enemy-tile-effect', (context) => context.executePhase('enemy-tile-effect')),
      createBattlePhaseExecutor('enemy-combat-resolve', (context) => context.executePhase('enemy-combat-resolve')),
      createBattlePhaseExecutor('enemy-special-resolve', (context) => context.executePhase('enemy-special-resolve')),
      createBattlePhaseExecutor('victory-check', (context) => context.executePhase('victory-check')),
    ];
  }

  private executeRuntimeTurnPlan(
    phaseExecutors: readonly BattlePhaseExecutor[],
    finalizeTurnCycle: boolean,
  ): BattleResult {
    return this.runtimeOrchestrator.executeTurnCycle(
      this.createBattleRuntimeContextWithFinalize(finalizeTurnCycle),
      phaseExecutors,
    );
  }

  private executeRuntimePhase(phaseName: BattleRuntimePhaseName): BattleRuntimePhaseOutcome {
    switch (phaseName) {
      case 'enemy-deploy':
        // 敵軍要出兵了，收起預告
        services().event.emit(EVENT_NAMES.EnemyIntentChanged, null);
        executeBattleEnemyDeployPhase({
          state: this.state,
          enemyAi: this.enemyAi,
          turnManager: this.turnManager,
          turn: services().battle.getSnapshot().turn,
          difficultyBonus: this.state.aiDifficultyBonus,
          tutorialBattle: this.tutorialBattle,
          protection: this.stageProtection,
          leakHintedLanes: this.leakHintedLanes,
          defenseEngineerReinforce: this.state.siegeDefender === Faction.Player ? defenseReinforceAllowance(this.defenseBattleConfig, this.state.defenseEngineersReinforced) : 0,
          random: () => services().session.randomSource(),
          spawnEnemyUnit: (type, lane, depth, unitName) => {
            const native = unitName === undefined ? this.takeEnemyNativeTally(type) : null;
            const unit = this.unitSpawner.spawnUnit(type, Faction.Enemy, lane, depth, native?.unitName ?? unitName, { commanded: true });
            if (native) this.bindEnemyNativeTally(unit, native.tacticId);
            this.turnManager.markUnitDeployed(unit.id);
            return unit;
          },
          isCellMovementBlocked: (lane, depth) => this.combatResolver.isCellMovementBlocked(lane, depth),
          announce: (line) => services().event.emit(EVENT_NAMES.BattleSkillNotice, line),
          tr: battleTr,
          guide: (line) => {
            services().event.emit(EVENT_NAMES.BattleSkillNotice, line);
            services().event.emit(EVENT_NAMES.ShowToast, { text: line, duration: 3, laneBanner: true });
          },
        });
        return {};
      case 'player-auto-move':
      case 'auto-move':
        executeBattleAutoMovePhase({
          state: this.state,
          actingFaction: Faction.Player,
          turnManager: this.turnManager,
          consumeTileBuff: (unit) => this.tileBuffLifecycleManager.consumeTileBuff(unit),
          getFactionUnits: (faction) => this.combatResolver.getFactionUnits(faction),
          isCellMovementBlocked: (lane, depth) => this.combatResolver.isCellMovementBlocked(lane, depth),
          isGeneralUnit: (unitId) => this.combatResolver.isGeneralUnit(unitId),
          getAptitudeMoveDelta: (unit) => this.combatResolver.getUnitMoveDelta(unit),
          getAptitudeMoveSetTo: (unit) => this.combatResolver.getUnitMoveSetTo(unit),
          applyForcedMoveDamage: (unit, damage) => this.applyNonCombatDamage(unit, damage, 'forced-move'),
          applyGhostPassDamage: (target, damage) => this.applyNonCombatDamage(target, damage, 'ghost-pass'),
          resolvePikeIntercept: (pike, cavalry, arrived) => this.combatResolver.resolvePikeIntercept(pike, cavalry, arrived, services()),
        });
        return {};
      case 'enemy-auto-move':
        executeBattleAutoMovePhase({
          state: this.state,
          actingFaction: Faction.Enemy,
          turnManager: this.turnManager,
          consumeTileBuff: (unit) => this.tileBuffLifecycleManager.consumeTileBuff(unit),
          getFactionUnits: (faction) => this.combatResolver.getFactionUnits(faction),
          isCellMovementBlocked: (lane, depth) => this.combatResolver.isCellMovementBlocked(lane, depth),
          isGeneralUnit: (unitId) => this.combatResolver.isGeneralUnit(unitId),
          getAptitudeMoveDelta: (unit) => this.combatResolver.getUnitMoveDelta(unit),
          getAptitudeMoveSetTo: (unit) => this.combatResolver.getUnitMoveSetTo(unit),
          applyForcedMoveDamage: (unit, damage) => this.applyNonCombatDamage(unit, damage, 'forced-move'),
          applyGhostPassDamage: (target, damage) => this.applyNonCombatDamage(target, damage, 'ghost-pass'),
          resolvePikeIntercept: (pike, cavalry, arrived) => this.combatResolver.resolvePikeIntercept(pike, cavalry, arrived, services()),
        });
        return {};
      case 'player-tile-effect':
      case 'tile-effect':
        executeBattleTileEffectPhase({
          state: this.state,
          actingFaction: Faction.Player,
          playerGeneralUnitId: this.playerGeneralUnitId,
          enemyGeneralUnitId: this.enemyGeneralUnitId,
          applyUnitDamage: (unit, damage, attackerFaction, options) => this.combatResolver.applyUnitDamage(unit, damage, attackerFaction, options),
          onGeneralUnitKilled: (faction, svc) => this.combatResolver.onGeneralUnitKilled(faction, svc),
          onUnitKilled: (unit, killer, svc) => this.combatResolver.onUnitKilled(unit, killer, svc),
          getTerrainVitalityDrain: (unit) => desertVitalityDrain(
            this.state.getCell(unit.lane, unit.depth)?.terrain,
            this.combatResolver.getUnitAptitude(unit).terrain,
          ),
        });
        return {};
      case 'enemy-tile-effect':
        executeBattleTileEffectPhase({
          state: this.state,
          actingFaction: Faction.Enemy,
          playerGeneralUnitId: this.playerGeneralUnitId,
          enemyGeneralUnitId: this.enemyGeneralUnitId,
          applyUnitDamage: (unit, damage, attackerFaction, options) => this.combatResolver.applyUnitDamage(unit, damage, attackerFaction, options),
          onGeneralUnitKilled: (faction, svc) => this.combatResolver.onGeneralUnitKilled(faction, svc),
          onUnitKilled: (unit, killer, svc) => this.combatResolver.onUnitKilled(unit, killer, svc),
          getTerrainVitalityDrain: (unit) => desertVitalityDrain(
            this.state.getCell(unit.lane, unit.depth)?.terrain,
            this.combatResolver.getUnitAptitude(unit).terrain,
          ),
        });
        return {};
      case 'player-combat-resolve':
      case 'combat-resolve':
        executeBattleCombatPhase({
          state: this.state,
          actingFaction: Faction.Player,
          playerGeneralUnitId: this.playerGeneralUnitId,
          enemyGeneralUnitId: this.enemyGeneralUnitId,
          buildAttackAction: (unit, options) => this.combatResolver.buildAttackAction(unit, options),
          damageEnemyGeneral: (attacker, svc) => this.combatResolver.damageEnemyGeneral(attacker, svc),
          resolveCombat: (attacker, defender, svc) => this.combatResolver.resolveCombat(attacker, defender, svc),
          resolveActionResetAfterAttack: (attacker, didKill, actions) => this.combatResolver.resolveActionResetAfterAttack(attacker, didKill, actions),
          onGeneralUnitKilled: (faction, svc) => this.combatResolver.onGeneralUnitKilled(faction, svc),
          onUnitKilled: (unit, killer, svc) => this.combatResolver.onUnitKilled(unit, killer, svc),
          isUnitDeployedThisTurn: (unitId) => this.turnManager.isUnitDeployedThisTurn(unitId),
        });
        return {};
      case 'enemy-combat-resolve':
        executeBattleCombatPhase({
          state: this.state,
          actingFaction: Faction.Enemy,
          playerGeneralUnitId: this.playerGeneralUnitId,
          enemyGeneralUnitId: this.enemyGeneralUnitId,
          buildAttackAction: (unit, options) => this.combatResolver.buildAttackAction(unit, options),
          damageEnemyGeneral: (attacker, svc) => this.combatResolver.damageEnemyGeneral(attacker, svc),
          resolveCombat: (attacker, defender, svc) => this.combatResolver.resolveCombat(attacker, defender, svc),
          resolveActionResetAfterAttack: (attacker, didKill, actions) => this.combatResolver.resolveActionResetAfterAttack(attacker, didKill, actions),
          onGeneralUnitKilled: (faction, svc) => this.combatResolver.onGeneralUnitKilled(faction, svc),
          onUnitKilled: (unit, killer, svc) => this.combatResolver.onUnitKilled(unit, killer, svc),
          isUnitDeployedThisTurn: (unitId) => this.turnManager.isUnitDeployedThisTurn(unitId),
        });
        return {};
      case 'player-special-resolve':
        executeBattleSpecialResolvePhase({
          state: this.state,
          actingFaction: Faction.Player,
          turnManager: this.turnManager,
          castEnemySeedTactic: (battleSkillId, tacticId, targetUnitUid) => this.castBattleSkill(Faction.Enemy, { battleSkillId, tacticId, targetUnitUid: targetUnitUid ?? null }),
        });
        return {};
      case 'enemy-special-resolve':
      case 'special-resolve':
        this.tryEnemyUltimate();
        executeBattleSpecialResolvePhase({
          state: this.state,
          actingFaction: Faction.Enemy,
          turnManager: this.turnManager,
          castEnemySeedTactic: (battleSkillId, tacticId) => this.castBattleSkill(Faction.Enemy, { battleSkillId, tacticId }),
          chooseEnemyTactic: () => this.chooseEnemyTactic(),
          shouldEnemyHoldTactic: () => this.shouldEnemyHoldTactic(),
          enemyTacticDeclined: () => this.enemyTacticDeclined(),
          spendEnemyTacticPoints: (tacticId) => this.spendEnemyTacticPoints(tacticId),
          defenseEngineerBombard: this.state.siegeDefender === Faction.Player ? this.defenseBattleConfig.engineerBombardDamage : 0,
        });
        if (phaseName === 'enemy-special-resolve' && this.state.battleTactic === BattleTactic.FloodAttack) {
          resolveBattleTacticBehavior(this.state.battleTactic).advanceTurn(this.state, {
            turnManager: this.turnManager,
            applyUnitDamage: (unit, damage, attackerFaction, options) => this.combatResolver.applyUnitDamage(unit, damage, attackerFaction, options),
            onGeneralUnitKilled: (faction, combatSvc) => this.combatResolver.onGeneralUnitKilled(faction, combatSvc),
            onUnitKilled: (unit, killer, combatSvc) => this.combatResolver.onUnitKilled(unit, killer, combatSvc),
          });
        }
        return {};
      case 'victory-check': {
        const result = this.checkVictory();
        return { result };
      }
      default:
        return {};
    }
  }

  /** 設定天氣排程（PROG-2-0401）：第 1 回合立即套用該回合天氣，之後每回合由 finalizeRuntimeTurnCycle 切換 */
  public setWeatherSchedule(schedule: readonly WeatherScheduleEntry[]): void {
    this.state.weatherSchedule = validateWeatherSchedule(schedule);
    this.state.weather = weatherForTurn(this.state.weatherSchedule, 1);
    this.refreshFloodForWeather();
  }

  /** 水攻範圍跟著天氣即時重算（PROG-2-0407）；非水攻戰場不動 */
  private refreshFloodForWeather(): void {
    if (this.state.battleTactic === BattleTactic.FloodAttack) refreshFloodAttackTerrain(this.state);
  }

  /** 天氣道具覆寫（PROG-2-0930）：生效中的道具天氣優先於排程；過了 3 回合即回到排程 */
  private weatherItemOverride: WeatherItemOverride | null = null;
  /** 本場已用過的天氣道具；每場每種只能用一次 */
  private readonly usedWeatherItems = new Set<WeatherItemId>();
  /** 道具生效前的天氣：沒有排程時，道具到期要回到這個天氣（開場帶入的天氣），不能被打回預設晴天 */
  private weatherBeforeItem: Weather | null = null;

  /**
   * 使用天氣道具（APT-15 / PROG-2-0930）：立即改變本場天氣，生效 3 回合後回到排程天氣。
   * 同一場每種道具只能用一次；重複使用時不改變天氣。
   */
  public useWeatherItem(item: WeatherItemId): { ok: boolean; reason?: 'ALREADY_USED'; weather: Weather } {
    if (this.usedWeatherItems.has(item)) {
      return { ok: false, reason: 'ALREADY_USED', weather: this.state.weather };
    }
    const turn = services().battle.getSnapshot().turn;
    this.usedWeatherItems.add(item);
    if (this.state.weatherSchedule.length === 0 && this.weatherBeforeItem === null) {
      this.weatherBeforeItem = this.state.weather;
    }
    this.weatherItemOverride = { weather: WEATHER_ITEM_TARGET[item], startTurn: turn };
    this.applyWeatherForTurn(turn);
    this.announceWeatherItem(item, turn);
    return { ok: true, weather: this.state.weather };
  }

  /** 道具使用提示：發適性台詞事件（戰報＋Toast），玩家知道道具生效與持續回合 */
  private announceWeatherItem(item: WeatherItemId, turn: number): void {
    const key = item === 'wind-prayer' ? 'battle.weatherItem.windUsed' : 'battle.weatherItem.rainUsed';
    const line = services().i18n.t(key, String(WEATHER_ITEM_DURATION_TURNS));
    services().event.emit(EVENT_NAMES.AptitudeDialogue, { turn, line });
  }

  /** 道具天氣在本回合是最後一回合時提醒下回合恢復 */
  private announceWeatherItemExpiring(turn: number): void {
    const o = this.weatherItemOverride;
    if (!o || turn !== o.startTurn + WEATHER_ITEM_DURATION_TURNS - 1 || turn === o.startTurn) return;
    services().event.emit(EVENT_NAMES.AptitudeDialogue, { turn, line: services().i18n.t('battle.weatherItem.expiring') });
  }

  /** 依排程套用指定回合的天氣；道具生效中時以道具天氣為準。天氣改變時發出 WeatherChanged 事件。沒有排程也沒有道具時不動 */
  private applyWeatherForTurn(turn: number): void {
    const schedule = this.state.weatherSchedule;
    if (schedule.length === 0 && !this.weatherItemOverride) return;
    const scheduled = schedule.length === 0 && this.weatherBeforeItem !== null
      ? this.weatherBeforeItem
      : detectWeatherTransition(schedule, turn).current;
    const current = weatherItemActiveAt(this.weatherItemOverride, turn) ?? scheduled;
    const previous = this.state.weather;
    this.state.weather = current;
    if (current !== previous) {
      services().event.emit(EVENT_NAMES.WeatherChanged, { turn, previous, current });
      this.refreshFloodForWeather();
    }
  }

  /**
   * 適性台詞（APT-14）：回合開始時依我方第一名存活部隊所在格的地形，加上當前天氣，選出本回合的一句台詞。
   * 暫定以該部隊代表指揮武將的站位；沒有指揮武將或沒有存活部隊時不播。
   */
  private announceAptitudeDialogue(weatherChanged: boolean): void {
    const general = this.state.getGeneral(Faction.Player);
    const troop = this.combatResolver.getFactionUnits(Faction.Player).find((unit) => unit.currentHp > 0);
    if (!general || !troop) return;
    const terrain = this.state.getCell(troop.lane, troop.depth)?.terrain ?? null;
    const profile = battleAptitudeProfileOf(general);
    const line = aptitudeDialogueLine(
      {
        terrain,
        weather: this.state.weather,
        terrainGrade: terrainGradeOf(profile, terrain),
        weatherGrade: weatherGradeOf(profile, this.state.weather),
        weatherChanged,
      },
      general.name,
      (key) => services().i18n.t(key),
    );
    if (line === null) return;
    services().event.emit(EVENT_NAMES.AptitudeDialogue, { turn: services().battle.getSnapshot().turn, line });
  }

  private finalizeRuntimeTurnCycle(): void {
    const svc = services();
    for (const group of svc.buff.tickBuff()) {
      svc.event.emit(EVENT_NAMES.BuffExpired, { unitId: group.unitId, effects: group.effects });
    }
    if (this.state.battleTactic !== BattleTactic.FloodAttack) {
      resolveBattleTacticBehavior(this.state.battleTactic).advanceTurn(this.state, {
        turnManager: this.turnManager,
        applyUnitDamage: (unit, damage, attackerFaction, options) => this.combatResolver.applyUnitDamage(unit, damage, attackerFaction, options),
        onGeneralUnitKilled: (faction, combatSvc) => this.combatResolver.onGeneralUnitKilled(faction, combatSvc),
        onUnitKilled: (unit, killer, combatSvc) => this.combatResolver.onUnitKilled(unit, killer, combatSvc),
      });
    }
    if (this.sortie) this.sortie = regenTactic(this.sortie);
    if (this.enemyTacticPoints) this.enemyTacticPoints.current = Math.min(this.enemyTacticPoints.max, this.enemyTacticPoints.current + TACTIC_REGEN_PER_TURN);
    svc.battle.nextTurn();
    this.state.tickControlledUnits();
    // 奧義文字效果的回合倒數與持續傷害
    tickOugiEffects(this.state, (target, amount, faction) => {
      this.combatResolver.applyUnitDamage(target, amount, faction, { attackerId: null, attackerLane: null, attackerDepth: null, damageSource: 'ougi-shock', allowDamageLink: false });
      if (!target.isDead()) return;
      if (target.id === this.playerGeneralUnitId) this.combatResolver.onGeneralUnitKilled(Faction.Player, svc);
      else if (target.id === this.enemyGeneralUnitId) this.combatResolver.onGeneralUnitKilled(Faction.Enemy, svc);
      this.combatResolver.onUnitKilled(target, null, svc);
    });
    this.turnManager.playerReinforceCap = this.state.ougi.reinforceLimit.has(Faction.Player) ? 1 : null;
    this.expireSummons(svc.battle.getSnapshot().turn);
    this.updateLastSpurtMode();
    this.burnLastSpurtStamina();
    this.updateWisdomMeter();
    const weatherBefore = this.state.weather;
    this.applyWeatherForTurn(svc.battle.getSnapshot().turn);
    this.announceAptitudeDialogue(weatherBefore !== this.state.weather);
    this.announceWeatherItemExpiring(services().battle.getSnapshot().turn);
    this.turnManager.refreshForNextTurn();
    this.orderRefusedThisTurn = this.rollOrderRefusal();
    applySoloBreachAtTurnStart(
      [...this.combatResolver.getFactionUnits(Faction.Player), ...this.combatResolver.getFactionUnits(Faction.Enemy)],
      this.state.getGeneral(Faction.Player)?.id ?? null,
      this.playerGeneralUnitId,
    );
    this.refreshKinAura();
    this.maybeArriveAlly(svc.battle.getSnapshot().turn);
    this.tileBuffLifecycleManager.spawnTileBuffsForTurn();
    this.publishEnemyIntent();
    this.runDeputyAutoCast();
  }

  private commitBattleResult(result: BattleResult): BattleResult {
    if (result !== 'ongoing') this.recordTroopCaptures();
    this.flowStateMachine.commitBattleResult(result);
    return result;
  }

  /**
   * 戰鬥分出勝負時，生命歸 0 而還沒有被擒紀錄的主將，一律記為「力竭被擒」（使用者 2026-11-17 裁決 Q5 甲，PROG-2-9393）。
   * 單挑造成的在單挑流程已經記過；教學戰不記。
   */
  private recordTroopCaptures(): void {
    if (this._tutorialBattle) return;
    const svc = services();
    for (const faction of [Faction.Player, Faction.Enemy]) {
      const general = this.state.getGeneral(faction);
      if (!general || !general.isDead() || this.state.generalCaptures.has(faction) || this.captureExemptFactions.has(faction)) continue;
      const record = this.duelFlow.recordCapture(faction, 'troop', svc);
      if (record) svc.event.emit(EVENT_NAMES.BattleSkillNotice, troopCapturedLine(general.name));
    }
  }

  /**
   * 戰中名聲入帳（doc_spec_0309 §4，PROG-2-9394）：跨過門檻就升階並套用激勵。教學戰整場跳過。
   * 來源：單挑獲勝、擊破敵部隊（一場一次）。
   */
  public awardBattleFame(faction: Faction, sources: readonly BattleFameSource[]): BattleAscendedEvent | null {
    if (this._tutorialBattle) return null;
    return awardBattleFame({
      state: this.state,
      refillTroopPool: (target, amount) => this.refillSortiePool(target, amount),
    }, faction, sources, services());
  }

  /**
   * 擊破敵部隊 +15 名聲，一場每個陣營只算一次（使用者 2026-11-17 裁決 52）。
   * 被擊破的是主將本人不算（那是勝負，不是擊破部隊）。
   */
  private awardTroopDefeatFame(defeatedUnitId: string, defeatedFaction: Faction): void {
    if (this._tutorialBattle) return;
    if (defeatedUnitId === this.playerGeneralUnitId || defeatedUnitId === this.enemyGeneralUnitId) return;
    const winner = defeatedFaction === Faction.Player ? Faction.Enemy : Faction.Player;
    if (this.state.troopDefeatFameAwarded.has(winner)) return;
    this.state.troopDefeatFameAwarded.add(winner);
    this.awardBattleFame(winner, [BattleFameSource.VICTORY]);
  }

  /**
   * 這一場某陣營戰中入帳、戰後要寫回存檔的名聲（PROG-2-9395）。
   * 單挑獲勝那筆不算在內：戰後結算本來就會給單挑名聲（使用者 2026-11-17 裁決 53，去重）。
   */
  public getInBattleFameForRecord(faction: Faction): number {
    const ledger = this.state.battleFameLedger.get(faction);
    if (!ledger) return 0;
    return Object.keys(ledger).reduce((sum, source) => source === BattleFameSource.DUEL_VICTORY ? sum : sum + ledger[source], 0);
  }

  /** 這一場主將目前的名聲與將階（戰中升階，PROG-2-9394） */
  public getBattleAscension(faction: Faction): { generalFame: number; generalRank: number } {
    return { ...ascensionOf(this.state, faction) };
  }

  /** QA 直進入口：指定我方主將進場名聲，將階依門檻重算（PROG-2-9394）；正式入口不呼叫 */
  public overrideBattleFame(faction: Faction, fame: number): void {
    const value = Math.max(0, Math.floor(fame));
    this.state.generalAscension.set(faction, { generalFame: value, generalRank: generalRankForFame(value) });
  }

  /** 升階補兵：只有我方名冊出征有兵力池；補到上限為止，回傳實際補進的數量 */
  private refillSortiePool(faction: Faction, amount: number): number {
    if (faction !== Faction.Player || !this.sortie) return 0;
    const added = Math.max(0, Math.min(amount, this.sortie.poolMax - this.sortie.poolCurrent));
    if (added > 0) this.sortie = { ...this.sortie, poolCurrent: this.sortie.poolCurrent + added };
    return added;
  }

  /** 本場被擒的主將紀錄（戰後交給戰場外處置，PROG-2-9393） */
  public getGeneralCaptures(): GeneralCaptureRecord[] {
    return Array.from(this.state.generalCaptures.values());
  }

  /** 主將不可被擒的陣營（試用傭兵：戰敗必定安全撤退，PROG-2-9393）；開場由戰場畫面設定 */
  public readonly captureExemptFactions = new Set<Faction>();

  // ─── 階段：敵方部署 ───────────────────────────────────────────────────────

  /**
   * 覆寫營帳座標（夜襲／埋伏場景資料用）。需在 initBattle() 之前呼叫；null 回到預設（敵方後排中央）。
   */
  public configureSceneCamp(position: { lane: number; depth: number } | null): void {
    this.state.sceneCampPosition = position;
  }

  /**
   * 攻城戰法的守方（PROG-2-9425）：守城戰傳 Faction.Player，其餘傳 Faction.Enemy。
   * 需在 initBattle() 之前呼叫，開戰時護城河才會擺在守方城牆前。
   */
  public configureSiegeDefender(faction: Faction): void {
    this.state.siegeDefender = faction;
  }

  /**
   * 圍城守軍士氣：傳天下征戰已圍的回合數，回傳實際扣多少（旗標關或沒給＝0）。
   * 需在 initBattle() 之前呼叫；每場都要叫，沒圍城傳 undefined。
   */
  public configureSiegeMorale(defenderSiegeTurns: number | undefined): number {
    this.state.siegeMoralePenalty = siegeMoralePenalty(defenderSiegeTurns);
    return this.state.siegeMoralePenalty;
  }

  private applyStartOfBattleSceneGambit(): void {
    resolveBattleTacticBehavior(this.state.battleTactic).applyStartOfBattle(this.state, {
      // 施放者是場景的施放陣營（state.sceneCaster，預設敵方）；天命取其主將基因，沒有主將時為 0；亂數走戰場種子亂數源
      random: () => services().session.randomSource(),
      casterGenes: this.state.getGeneral(this.state.sceneCaster)?.genes ?? [],
    });
  }

  // ─── 階段：特殊行動 ───────────────────────────────────────────────────────

  // ─── 勝敗判定 ─────────────────────────────────────────────────────────────

  public canUsePlayerSkills(): boolean {
    return this.flowStateMachine.canUsePlayerSkills();
  }

  private canRequestGeneralDuel(): boolean {
    return this.flowStateMachine.canRequestGeneralDuel();
  }

  /** 首戰教學戰：敵方只補有限波次；回合上限改為 GAME_CONFIG.TUTORIAL_TURN_LIMIT，用盡算我方獲勝，避免磨空城池。 */
  public get tutorialBattle(): boolean { return this._tutorialBattle; }
  public set tutorialBattle(value: boolean) {
    this._tutorialBattle = value;
    this.applyTutorialRules();
  }
  private _tutorialBattle = false;

  /**
   * 關卡保護（第一年黃巾關）：只套教學戰的數值規則，不開 tutorialBattle，所以沒有教學文字、引導與結算副作用。
   * 開戰後、敵方布陣與出征帳本之前設定；沒有保護的場次傳 null。
   */
  public configureStageProtection(protection: StageProtection | null): void {
    this.stageProtection = protection;
    this.applyTutorialRules();
    const fortress = protection?.playerFortressHp;
    if (fortress !== undefined && fortress > 0) {
      this.state.playerFortressMaxHp = fortress;
      this.state.playerFortressHp = fortress;
    }
  }
  /** 本場我方城寨是否會被打（守城戰，或關卡保護另設了城寨血量）：畫面要一直顯示血條 */
  public get playerFortressAtRisk(): boolean {
    return this.state.siegeDefender === Faction.Player || this.stageProtection?.playerFortressHp !== undefined;
  }
  private stageProtection: StageProtection | null = null;
  /** 本場是否套用穩贏數值規則（教學戰或關卡保護） */
  public get protectedRules(): boolean { return this._tutorialBattle || this.stageProtection !== null; }

  /** 開場敵軍裡有工兵在拆寨（關卡保護指定）：開戰時提示玩家攔住 */
  public get openingEngineerThreat(): boolean {
    // 看場上實際有沒有：QA 指定敵兵種時不布陣，就不提示
    return this.stageProtection?.initialDeployment !== undefined
      && Array.from(this.state.units.values()).some((u) => u.faction === Faction.Enemy && u.type === TroopType.Engineer && !u.isDead());
  }

  /** 盟軍援軍設定（PROG-2-12167）：第 2 回合自動到場；null 代表本場沒有援軍 */
  private allyAid: { readonly generalName: string; readonly troop: TroopType; readonly persona?: AllyPersona; readonly ref?: AllyAidRef } | null = null;
  private allyAidArrived = false;
  /** 到場的路（1 起算，供診斷與提示） */
  private allyAidLanes: number[] = [];
  /** 盟軍狀態變動時通知畫面（盟軍列換字）；由 BattleScene 設定 */
  public onAllyAidChanged: (() => void) | null = null;
  private allyAidUnits: TroopUnit[] = [];

  /** 設定本場盟軍援軍（需在 initBattle 之後呼叫）；到場時機與隊數見 ally-aid-battle-tuning.json */
  public configureAllyAid(config: { generalName: string; troop: TroopType; persona?: AllyPersona; ref?: AllyAidRef } | null): void {
    this.allyAid = config;
    this.allyAidArrived = false;
    this.allyAidUnits = [];
    this.allyAidLanes = [];
  }

  /** 戰後結算要用的盟軍識別（沒有盟軍回 null） */
  public getAllyAidRef(): (AllyAidRef & { generalName: string }) | null {
    return this.allyAid?.ref ? { ...this.allyAid.ref, generalName: this.allyAid.generalName } : null;
  }

  /** 戰場事實回報給戰後結算：援軍有沒有到場、到場後的狀態（全滅算受傷休養） */
  public getAllyAidDebug(): { arrived: boolean; spawned: number; alive: number; lanes: number[] } {
    return { arrived: this.allyAidArrived, spawned: this.allyAidUnits.length, alive: this.allyAidUnits.filter((u) => !u.isDead()).length, lanes: [...this.allyAidLanes] };
  }

  public getAllyAidReport(): { deployed: boolean; status: AidAllyStatus } {
    const alive = this.allyAidUnits.filter((u) => !u.isDead()).length;
    return { deployed: this.allyAidArrived, status: allyAidStatusFromUnits(this.allyAidArrived, alive) };
  }

  /** §5.11 挑路：壓力＝該路敵軍占比，缺口＝我方相對最多路的短缺，危險＝該路有敵方主將；逐隊挑最高分並移出候選 */
  private pickAllyLanesByScore(open: readonly number[], playerCount: readonly number[], squadSize: number, persona: AllyPersona, weights: { pressure: number; gap: number; danger: number }): number[] {
    const laneCount = GAME_CONFIG.GRID_LANES;
    const enemyCount = new Array<number>(laneCount).fill(0);
    let enemyTotal = 0;
    for (const [, unit] of this.state.units) {
      if (unit.faction === Faction.Enemy && !unit.isDead() && unit.lane >= 0 && unit.lane < laneCount) { enemyCount[unit.lane] += 1; enemyTotal += 1; }
    }
    const generalUnit = this.enemyGeneralUnitId ? this.state.units.get(this.enemyGeneralUnitId) : undefined;
    const maxOwn = Math.max(1, ...playerCount);
    const facts: AllyLaneFacts[] = [];
    for (let lane = 0; lane < laneCount; lane++) {
      facts.push({
        pressure: enemyTotal > 0 ? enemyCount[lane] / enemyTotal : 0,
        gap: (maxOwn - (playerCount[lane] ?? 0)) / maxOwn,
        danger: generalUnit && generalUnit.lane === lane ? 1 : 0,
      });
    }
    const remaining = [...open];
    const picked: number[] = [];
    for (let i = 0; i < squadSize; i++) {
      const lane = pickLaneByScore(remaining, facts, persona, weights, laneCount);
      if (lane === null) break;
      picked.push(lane);
      remaining.splice(remaining.indexOf(lane), 1);
    }
    return picked;
  }

  /** 回合開始時檢查援軍到場：自動生成幾隊我方小兵，不扣部署次數、不扣糧，之後由自動行動接手 */
  private maybeArriveAlly(turn: number): void {
    const cfg = this.allyAid;
    const tuning = loadAllyAidBattleTuning();
    if (!cfg || !isAllyArrivalDue(turn, this.allyAidArrived, tuning)) return;
    const open: number[] = [];
    const playerCount = new Array<number>(GAME_CONFIG.GRID_LANES).fill(0);
    for (const [, unit] of this.state.units) {
      if (unit.faction === Faction.Player && !unit.isDead() && unit.lane >= 0 && unit.lane < GAME_CONFIG.GRID_LANES) playerCount[unit.lane] += 1;
    }
    for (let lane = 0; lane < GAME_CONFIG.GRID_LANES; lane++) {
      if (!this.state.getCell(lane, 0)?.occupantId && !this.combatResolver.isCellMovementBlocked(lane, 0)) open.push(lane);
    }
    const lanes = tuning.lanePick === 'laneScore'
      ? this.pickAllyLanesByScore(open, playerCount, tuning.squadSize, cfg.persona ?? {}, tuning.laneWeights)
      : pickAllyArrivalLanes(open, playerCount, tuning.squadSize, () => services().session.randomSource());
    for (const lane of lanes) {
      const unit = this.unitSpawner.spawnUnit(cfg.troop, Faction.Player, lane, 0, cfg.generalName, { militia: tuning.militia });
      this.turnManager.markUnitDeployed(unit.id);
      this.allyAidUnits.push(unit);
    }
    // 一隊都沒生成（開放路為空）不算到場：下個回合再試，避免只標記 deployed 卻畫面沒有援軍（QA 12/13）
    if (this.allyAidUnits.length === 0) return;
    this.allyAidArrived = true;
    this.allyAidLanes = lanes.map((lane) => lane + 1);
    const line = battleTr('battle.ally.arrived_lanes', '盟軍{0}的援兵從第 {1} 路趕到戰場！', cfg.generalName, this.allyAidLanes.join('、'));
    services().event.emit(EVENT_NAMES.BattleSkillNotice, line);
    // 列文字要在到場當下就換成「已到場」，不等下一次整頁刷新
    this.onAllyAidChanged?.();
  }
  /** 教學戰已提醒過「沒人守」的路線（PROG-2-9349） */
  private readonly leakHintedLanes = new Set<number>();

  /** 開戰會把回合上限重設回預設值，所以開戰後與旗標變更時都要重新套用（含「再戰一次」） */
  private applyTutorialRules(): void {
    setMatchDeployCost(this.basicTroopApplied ? this.basicTroopRules.deployCost : null);
    this.turnManager.playerDeployLimit = this.protectedRules ? GAME_CONFIG.tutorialPlayerDeployPerTurn
      : this.basicTroopFlags.deployCost ? BASIC_DEPLOY_PER_TURN : GAME_CONFIG.MAX_PLAYER_DEPLOY_PER_TURN;
    if (!this.protectedRules) return;
    // 教學戰不強制判負（PROG-2-2215 方案 b）：回合用盡算敵軍退兵、玩家獲勝
    services().battle.configureTurnLimit(this.stageProtection?.turnLimit ?? GAME_CONFIG.TUTORIAL_TURN_LIMIT, 'player-win');
    // 讓新玩家第一場就能放招、能真的打贏（PROG-2-9321）：每場只套一次，以敵主將物件為記號
    const { playerGeneral, enemyGeneral } = this.state;
    if (!playerGeneral || !enemyGeneral || this.tutorialHandicapFor === enemyGeneral) return;
    this.tutorialHandicapFor = enemyGeneral;
    if (GAME_CONFIG.tutorialStartSpFull) playerGeneral.currentSp = playerGeneral.maxSp;
    // maxHp 是唯讀欄位，教學戰是唯一需要改它的地方：連上限一起降，血條才會顯示滿格而不是半條
    const hp = Math.max(1, Math.round(enemyGeneral.maxHp * (this.stageProtection?.enemyGeneralHpRatio ?? GAME_CONFIG.tutorialEnemyGeneralHpRatio)));
    (enemyGeneral as { maxHp: number }).maxHp = hp;
    enemyGeneral.currentHp = Math.min(enemyGeneral.currentHp, hp);
  }
  private tutorialHandicapFor: GeneralUnit | null = null;

  public retreatBattle(): BattleResult {
    if (this.flowStateMachine.isFinished()) return this.flowStateMachine.result!;
    this.pendingEnemyTurnResult = null;
    this.pendingAdvanceTurnResult = null;
    this.commitBattleResult('enemy-win');
    if (!this.state.battleEndAnnounced) {
      this.state.battleEndAnnounced = true;
      // retreated：結算文案改說撤退，不說「敵方突破防線」（#2107-2）
      services().event.emit(EVENT_NAMES.BattleEnded, { result: 'enemy-win', retreated: true });
    }
    return 'enemy-win';
  }

  /**
   * 僅供 ?qaBattle=1 掛鉤（PROG-2-11635 實跑用）：把我方主將精力設為指定值，並發出精力變化事件（同正式扣精力路徑），
   * 讓精力不足提示可實跑。不改戰場規則與數值。
   */
  public qaSetPlayerVitality(target: number): boolean {
    const general = this.state.playerGeneral;
    if (!general) return false;
    const next = qaVitalityAfterSet(general.maxVitality, target);
    if (next === null) return false;
    const before = general.vitality;
    general.vitality = next;
    if (next !== before) {
      services().event.emit(EVENT_NAMES.GeneralVitalityChanged, { faction: Faction.Player, vitality: next, maxVitality: general.maxVitality, before });
    }
    return true;
  }

  /**
   * 僅供 ?qaBattle=1 掛鉤（PROG-2-10490 實跑用）：走與正式勝利相同的結算路徑（commitBattleResult → BattleEnded → 結算彈窗），不跳過 resultPopup。
   */
  public qaForcePlayerVictory(): BattleResult {
    if (this.flowStateMachine.isFinished()) return this.flowStateMachine.result!;
    this.pendingEnemyTurnResult = null;
    this.pendingAdvanceTurnResult = null;
    this.commitBattleResult('player-win');
    if (!this.state.battleEndAnnounced) {
      this.state.battleEndAnnounced = true;
      services().event.emit(EVENT_NAMES.BattleEnded, { result: 'player-win' });
    }
    return 'player-win';
  }

  /** 僅限 QA 掛鉤：強制我方戰敗，走正式結算路徑（結算窗缺口檢查用，PROG-2-10569） */
  public qaForcePlayerDefeat(): BattleResult {
    if (this.flowStateMachine.isFinished()) return this.flowStateMachine.result!;
    this.pendingEnemyTurnResult = null;
    this.pendingAdvanceTurnResult = null;
    this.commitBattleResult('enemy-win');
    if (!this.state.battleEndAnnounced) {
      this.state.battleEndAnnounced = true;
      services().event.emit(EVENT_NAMES.BattleEnded, { result: 'enemy-win' });
    }
    return 'enemy-win';
  }

  /**
   * 僅供 ?qaBattle=1 掛鉤（PROG-2-11842）：在指定格直接生成一隊小兵（不走出陣名額、軍勢、糧草檢查，不動出征帳本）。
   * 走正式生成路徑（發 UnitDeployed，畫面照常長出單位）。格子已有單位或超出棋盤回 null。
   */
  public qaSpawnTroop(faction: Faction, troop: string, lane: number, depth: number): string | null {
    if (!Object.values(TroopType).includes(troop as TroopType)) return null;
    const cell = this.state.getCell(lane, depth);
    if (!cell || cell.occupantId) return null;
    return this.unitSpawner.spawnUnit(troop as TroopType, faction, lane, depth).id;
  }

  /** 僅供 ?qaBattle=1 掛鉤：同一單位一次獲得 count 個不同狀態（與正式獲得路徑相同：BuffSystem＋BuffApplied）。回傳實際獲得數 */
  public qaApplyStatusBurst(unitId: string, count: number): number {
    const unit = this.state.units.get(unitId);
    if (!unit || unit.currentHp <= 0) return 0;
    const svc = services();
    const effects = Object.values(StatusEffect).slice(0, Math.max(0, Math.floor(count)));
    for (const effect of effects) {
      svc.buff.applyBuff(unitId, effect, 3);
      svc.event.emit(EVENT_NAMES.BuffApplied, { unitId, effect, turns: 3 });
    }
    return effects.length;
  }

  /** 僅供 ?qaBattle=1 掛鉤：我方所有存活單位各回復 amount（與正式治療相同的 UnitHealed 事件）。回傳治療人數 */
  public qaHealAllies(amount: number): number {
    const svc = services();
    let healed = 0;
    for (const unit of this.state.units.values()) {
      if (unit.faction !== Faction.Player || unit.currentHp <= 0) continue;
      unit.heal(amount);
      svc.event.emit(EVENT_NAMES.UnitHealed, { unitId: unit.id, amount, hp: unit.currentHp, sourceId: 'qa', lane: unit.lane, depth: unit.depth });
      healed += 1;
    }
    return healed;
  }

  /** 僅供 ?qaBattle=1 掛鉤：指定單位受到一次暴擊傷害（UnitDamaged，isCrit=true）；不會把單位打到陣亡 */
  public qaCritHit(unitId: string, damage: number): boolean {
    const unit = this.state.units.get(unitId);
    if (!unit || unit.currentHp <= damage || damage <= 0) return false;
    unit.currentHp -= damage;
    services().event.emit(EVENT_NAMES.UnitDamaged, {
      unitId, damage, hp: unit.currentHp, attackerId: null, attackerLane: null, attackerDepth: null,
      defenderLane: unit.lane, defenderDepth: unit.depth, attackerFaction: null, damageSource: 'qa', isCrit: true, shieldAbsorbed: 0,
    });
    return true;
  }

  private qaGeneralSerial = 0;

  /** 僅供 ?qaBattle=1 掛鉤：把一名武將放上場成武將單位（與開戰主將化身同構：TroopUnit＋player-general-／enemy-general- 前綴，帶 templateId 供 listUnits 讀出）。
   *  我方放第 0 排、敵方放最後一排，取第一個空格；沒有空格回 null。不改 state.playerGeneral／enemyGeneral（主將不被換掉）。 */
  public qaSpawnGeneralUnit(general: GeneralUnit): string | null {
    const faction = general.faction;
    const side = faction === Faction.Player ? 'player' : 'enemy';
    const depth = faction === Faction.Player ? 0 : GAME_CONFIG.GRID_DEPTH - 1;
    let lane = -1;
    for (let l = 0; l < GAME_CONFIG.GRID_LANES; l++) {
      const cell = this.state.getCell(l, depth);
      if (cell && !cell.occupantId && !this.combatResolver.isCellMovementBlocked(l, depth)) { lane = l; break; }
    }
    if (lane < 0) return null;
    const stats: TroopStats = {
      hp: general.currentHp,
      attack: services().formula.calculateGeneralAttack({ str: general.str, int: general.int, lea: general.lea, maxHp: general.maxHp }),
      defense: 30,
      moveRange: 2,
      attackRange: 1,
    };
    const id = `${side}-general-qa-${++this.qaGeneralSerial}`;
    const unit = new TroopUnit(id, TroopType.Infantry, faction, stats, general.name);
    unit.currentHp = general.currentHp;
    unit.moveTo(lane, depth);
    Object.assign(unit, { templateId: general.templateId });
    this.state.addUnit(unit);
    services().event.emit(EVENT_NAMES.UnitDeployed, { unitId: id, lane, depth, faction, type: TroopType.Infantry, unitName: unit.name });
    return id;
  }

  /** 僅供 ?qaBattle=1 掛鉤（PROG-2-11842）：把場上指定小兵打到陣亡，走正式陣亡路徑（UnitDied → 陣亡演出）。 */
  public qaKillTroop(unitId: string): boolean {
    const unit = this.state.units.get(unitId);
    if (!unit) return false;
    unit.currentHp = 0;
    this.combatResolver.onUnitKilled(unit, null, services());
    return true;
  }

  private checkVictory(): BattleResult {
    // 主將生命歸 0 就先記被擒，「力竭被擒」才會排在「戰鬥結束」那行之前（PROG-2-9395）
    this.recordTroopCaptures();
    return resolveBattleVictory(this.state);
  }

  private randomInt(min: number, max: number): number {
    if (max <= min) return min;
    // 地塊增益的位置／種類走存檔種子亂數源（Q25），測試才能固定
    return Math.floor(services().session.randomSource() * (max - min + 1)) + min;
  }

  // ─── 武將單挑系統 ─────────────────────────────────────────────────────────

  /**
   * 檢查玩家武將是否可以出陣（前排 depth=0 沒有我方小兵）。
   */
  public canPlayerGeneralDuel(): boolean {
    return this.duelFlow.canPlayerGeneralDuel();
  }

  /** 出兵列是否還有會亮綠的格（放置模式中有人佔走最後一格時要收掉放置） */
  public hasDeployableSortieCell(): boolean {
    return this.duelFlow.hasDeployableSortieCell();
  }

  /**
   * 現在還派得出任何兵（不改狀態）：回合派兵額度內、有可放的出兵格、且有兵種或鄉勇卡付得起（或保底券可用）。
   * 結束回合的部署閘門用：沒兵又派不出兵時不應把玩家卡死。
   */
  public canAnyPlayerDeployNow(): boolean {
    if (!this.flowStateMachine.canDeployTroop()) return false;
    if (!this.turnManager.canDeployPlayer()) return false;
    if (this.orderRefusedThisTurn) return false;
    let freeLane = false;
    for (let lane = 0; lane < GAME_CONFIG.GRID_LANES; lane++) {
      if (!this.state.getCell(lane, 0)?.occupantId && !this.combatResolver.isCellMovementBlocked(lane, 0)) { freeLane = true; break; }
    }
    if (!freeLane) return false;
    if (!this.sortie) return true;
    this.syncSortieWithField();
    if (this.defenseGuardCharge > 0) return true;
    // 鄉勇卡：和手牌同一條件（hasMilitiaCard），費用比一般兵種低
    if (this.hasMilitiaCard && checkDeploy(this.sortie, { troopType: TroopType.Infantry, militia: true }).ok) return true;
    return DEPLOY_SUGGESTION_CANDIDATES.some((troopType) => checkDeploy(this.sortie!, { troopType }).ok);
  }

  /** 結束回合閘門：現在還能派兵、或主將出得了陣，任一成立就不算「卡死」，閘門照舊擋住要求先出兵 */
  public canStillPlayerAct(): boolean {
    return this.canAnyPlayerDeployNow() || this.generalDuelBlockReason() === null;
  }

  /**
   * 開始武將出陣流程：進入等待玩家選擇棋盤空格的狀態。
   * @returns "ok" | "already-deployed" | "front-blocked" | "general-dead"
   */
  public startGeneralDuel(): string {
    if (this.flowStateMachine.isFinished()) {
      return 'battle-ended';
    }
    if (!this.canRequestGeneralDuel()) {
      return 'battle-locked';
    }

    const result = this.duelFlow.startGeneralDuel();
    if (result === 'ok') {
      this.flowStateMachine.beginGeneralDuelPlacement();
    }
    return result;
  }

  /**
   * 單挑鈕是否該鎖定（主戰場UI規格補充_v3 單挑鈕「條件不足時灰度 + 🔒」，PROG-2-1873）。
   * 不改狀態；可出陣回 null，否則回 startGeneralDuel 會給的原因。
   */
  public generalDuelBlockReason(): string | null {
    if (this.flowStateMachine.isFinished()) return 'battle-ended';
    if (!this.canRequestGeneralDuel()) return 'battle-locked';
    return this.duelFlow.generalDuelBlockReason();
  }

  /**
   * 玩家武將放置到指定格子（點擊棋盤後調用）。
   * @returns 成功回傳武將化身的 TroopUnit，失敗回傳 null
   */
  /** 取消等待選格出陣（PROG-2-9712，自動代打找不到空格時用）：流程回到可下指令 */
  public cancelGeneralDuelPlacement(): void {
    this.isWaitingDuelPlacement = false;
    this.flowStateMachine.completeGeneralDuelPlacement();
  }

  public placeGeneralOnBoard(lane: number, depth: number): TroopUnit | null {
    if (!this.flowStateMachine.isGeneralDuelPlacement()) {
      return null;
    }

    const unit = this.duelFlow.placeGeneralOnBoard(lane, depth);
    if (unit) {
      this.flowStateMachine.completeGeneralDuelPlacement();
    }
    return unit;
  }

  /**
   * 判斷武將是否已到達敵將面前（可觸發單挑邀請）。
   */
  public isGeneralFacingEnemyGeneral(faction: Faction): boolean {
    // 教學戰：我方主將棋子走到設定的那一排就算到位，不必走到敵陣最後一排（PROG-2-9331）
    if (this.protectedRules && faction === Faction.Player) {
      return this.duelFlow.hasPlayerGeneralReachedRow(GAME_CONFIG.tutorialDuelInviteRow);
    }
    return this.duelFlow.isGeneralFacingEnemyGeneral(faction);
  }

  /**
   * 處理單挑邀請結果。
   * @param challengerFaction 發起單挑的一方
   * @param accepted 對方是否接受
   */
  public resolveDuelChallenge(challengerFaction: Faction, accepted: boolean): BattleResult {
    this.duelFlow.resolveDuelChallenge(challengerFaction, accepted);
    return this.commitBattleResult(this.checkVictory());
  }

  public isDuelChallengeResolved(): boolean {
    return this.duelFlow.isDuelChallengeResolved();
  }

  /** 上一場成立的單挑誰贏；沒分出勝負是 null（PROG-2-9335） */
  public getLastDuelWinner(): Faction | null {
    return this.duelFlow.lastDuelWinner;
  }

  public pendingDuelChoice(): DuelChoiceRequest | null {
    return this.duelFlow.pendingDuelChoice();
  }

  public offerDuelChoice(): DuelChoiceRequest | null {
    return this.duelFlow.offerDuelChoice(this.isGeneralFacingEnemyGeneral(Faction.Player), () => this.shouldEnemyInitiateDuel());
  }

  public takeDuelChoice(id: number, reply: DuelChoiceReply): DuelResolution<Faction> | null {
    return this.duelFlow.takeDuelChoice(id, reply);
  }

  /** 不需要演出時（模擬、測試）一步回覆並結算 */
  public answerDuelChoice(id: number, reply: DuelChoiceReply): BattleResult {
    const res = this.takeDuelChoice(id, reply);
    return res ? this.resolveDuelChallenge(res.challenger, res.accepted) : 'ongoing';
  }

  public getDuelChoiceLog(): ReadonlyArray<{ turn: number; initiator: DuelInitiator; reply: DuelChoiceReply }> {
    return this.duelFlow.duelChoiceLog;
  }

  /**
   * 敵將推進到我將面前時是否發起單挑（AI武將強度 E-7，PROG-2-1470）：
   * HARD 以上只在有利時發起；我方防守的評估不吃亂數，可在發起前先算。
   */
  public shouldEnemyInitiateDuel(): boolean {
    return aiShouldInitiateDuel(this.state.aiTacticIq, this.duelFlow.evaluateDuelAcceptance(Faction.Enemy).score);
  }

  /**
   * 單挑接受決策（由防守方視角評估）：
   * score = 0.45 * 主將血量優勢 + 0.35 * 場上兵力優勢 + 0.2 * 總戰力優勢
   */
  public evaluateDuelAcceptance(challengerFaction: Faction): {
    accepted: boolean;
    score: number;
    defenderFaction: Faction;
  } {
    return this.duelFlow.evaluateDuelAcceptance(challengerFaction);
  }

  /** 單挑勝算估計（只供畫面顯示） */
  public estimateDuelOdds(faction: Faction, challenger: Faction): number {
    return this.duelFlow.estimateDuelOdds(faction, challenger);
  }
}
