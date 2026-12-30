// @spec-source → 主戰場UI規格書.md (doc_ui_0001)、武將日誌與離線互動系統.md (doc_spec_0015)；PROG-2-1429 依建檔紀錄補標出處
/**
 * BattleUIBridge.ts — 戰鬥 UI 連結器
 *
 * [P3-R2] 從 BattleScene.ts 抽取的 UI 事件訂閱與 UI 更新職責。
 * BattleScene 作為高層協調器，建立 BattleUIBridge 後透過它訂閱所有遊戲事件並驅動 UI 更新，
 * 不再需要在 BattleScene 中直接實作 700+ 行的 UI 事件處理邏輯。
 *
 * Unity 對照：BattleUIManager (Canvas 根的 Coordinator Component)
 *             + UIEventHandler (純事件轉接，無業務邏輯)
 */

import { gearDropOn, openGearDropChoice } from '../../ui/coreux/GearDropChoice';
import { prisonerGearOn, showPrisonerGearNotices } from '../../ui/coreux/PrisonerGearNotice';
import { parseRematchId } from '../../core/systems/StageRematch';
import { confirmModalNodeName } from '../../ui/components/ConfirmModalLogic';
import { showConfirmModal } from '../../ui/components/ConfirmModal';
import { lordDefenseLines } from '../../core/systems/LordWarDefense';
import { personalSortieLines } from '../../core/systems/PersonalSortie';
import type { PersonalSortieRef } from '../../shared/BattleEntryParams';
import { battleResumeEnabled } from '../../core/config/BattleResumeSwitch';
import { ultimateCutinGeneralId } from '../shared/DeputyAutoCast';
import { SKILL_PUSH_REASON } from '../shared/HeldPush';
import { batchedFrontInsertIndex, type CastBatchMark } from '../shared/CastBatchOrder';
import { planUltBurst } from '../shared/UltBurstPlan';
import type { GeneralCaptureRecord } from '../../shared/GeneralCaptureContract';
import { tallyLegendDeploySpec } from '../../core/systems/TallyScripts';
import { applyQaMixedShortfall, parseQaTallyMode } from '../../core/systems/QaTallyFixture';
import type { SupportRole } from '../../core/systems/BattleSupportRow';
import { battleCellLabel, battleDamageSourceLabel, battleEndLogLine } from '../shared/BattleDamageSourceLabel';
import { formatTallyLine, type TallyTranslate } from '../../core/systems/TallyLineSpec';
import { type LineTranslate, fillTemplate } from '../../core/systems/LineTranslate';
import { BATTLE_AFTERMATH_TUNING, formatAftermathLines } from '../../core/systems/BattleAftermath';
import { GAME_SESSION_EVENTS, type BattleRecordResult } from '../../core/managers/GameSession';
import { RankUpSubscription } from '../../core/systems/RankUpSubscription';
import { aptitudeToastPayload } from '../../core/systems/AptitudeDialogue';
import { isEnemyTurnPlaybackActive, setBattlePaused, setBattleTimeScale, setEnemyTurnPlayback } from '../../core/systems/BattleTimeScale';
import { UltCutinDirector } from './UltCutinDirector';
import { DuelSkipButton, duelPlaybackPlan } from './DuelSkipButton';
import { DuelStage, type DuelSide, type DuelStageOptions } from './DuelStage';
import { DUEL_OUTCOME_SECONDS, DUEL_SPEECH_SECONDS, DUEL_TAUNTS_JSON, type DuelLineBook } from '../shared/DuelStaging';
import { clearPendingComboUltimate, takePendingComboUltimate } from '../shared/ComboCutinCap';
import { EnemyUltTelegraphFx } from './EnemyUltTelegraphFx';
import { attachEnemyTurnNotices } from './EnemyTurnNotices';
import { loadReduceMotionPref, saveBattleControlPrefs } from '../../core/systems/BattleSettingsView';
import { isUltCutinPlaying } from '../../ui/core/UltCutinOverlay';
import { statusEffectFloatText, POISON_STATUS_ID } from '../shared/StatusEffectLabel';
import { ensureBattleUiFeedbackLoaded, getBattleUiFeedback, isPlateFadeTask, planHealSteps, statusFloatWithStacks } from '../shared/BattleUiFeedback';
import { overrideFloatTextStyle } from '../../core/systems/FloatTextStyle';
import { blockFloatText, shieldHitFeedback, type DamageBlockReason } from '../shared/BlockFeedback';
import { battleTr as hlTranslate } from '../../core/managers/BattleTr';
import { BATTLE_STUCK_MS, watchBattleSettlement } from '../../ui/components/BattleStuckNotice';
import { formatAllyAidSettleLine } from '../shared/AllyAidSettleLines';
import { battleGeneralDisplayName, battleUnitLabel, tileBuffRuleLabel, troopCounterLineLabel, vitalityBlockedLineLabel } from '../shared/BattleLogLabel';
import { localizeTallyCardLabels } from '../shared/TallyCardLabels';
import { ANCESTRAL_SPIRIT_LOG } from '../shared/AncestralSpirit';
import { troopLabelKey, troopFallbackName } from '../shared/TroopLabel';
import { STATUS_DEBUFF_VFX_GROUP } from '../shared/TacticVfxExtraGroups';
import { debuffHitFxAllowed } from '../shared/ReduceMotionGate';
import { StatusCueThrottle, statusFloatTypeOf, statusMakesTargetFlinch, statusPolarityOf, statusWaveDelaySec } from '../shared/StatusApplyFeedback';
import { ultimateDisplayName } from '../shared/UltimateNameLabel';
import { joinStatusLabels, statusEndFloatText, type StatusEndKind } from '../shared/StatusEndFeedback';
import { shieldGrantedFloatText } from '../shared/HealShieldFeedback';
import { salvageSummaryLines } from '../../core/systems/StageSalvageSettlement';
import { isDefenseDeployBlocked, withDefenseGuideFallback } from '../../core/systems/DefenseGuide';
import { guideText } from '../../core/systems/GuideName';
import { AUTO_PLAY_OFF_LINE, AUTO_PLAY_ON_LINE, AUTO_PLAY_SKIP_LINE, AutoPlayState } from '../../core/systems/AutoPlay';
import { describeCardDeploy, describeDeployShortfall, FOOD_EMPTY_LINE, tallyStatusKey, type DeployShortfall } from '../../core/systems/SortieDeployScripts';
import { TALLY_TIERS } from '../../core/systems/TallyCardStyle';
import { wisdomMeterValueText, WISDOM_SURGE_MORALE } from '../shared/WisdomMeter';
import { ULTIMATE_USED_LINE, RETREAT_BLOCKED_LINE, TACTIC_CONDITION_BLOCKED_LINE, VITALITY_EXHAUSTED_LINE } from '../runtime/BattleSkillDispatcher';
import type { BattleStatusGoal } from '../../core/systems/BattleStatusModel';
import { strategistHudInputOf } from '../shared/StrategistHudSource';
import { selfBurstNoticeText, type SelfBurstChangedEvent } from '../shared/SelfBurstWindow';
import { teamAuraNoticeText, type TeamAuraChangedEvent } from '../shared/TeamAura';
import { teamRecoverNoticeText, type TeamRecoveredEvent } from '../shared/TeamRecover';
import { enemyMassDebuffNoticeText, type EnemyMassDebuffChangedEvent } from '../shared/EnemyMassDebuff';
import { AWAKENING_FREEZE_TIMING, awakeningFreezeTitles, formatAwakeningReveal } from './AwakeningReveal';
import { discoveryPhaseUnlockLines } from '../../core/systems/DiscoveryProgress';
import { factorAwakeningLines } from '../../core/systems/FactorAwakening';
import { UCUFLogger, LogCategory } from "../../core/utils/UCUFLogger";
import { awaitWithTimeout } from "../../core/utils/AwaitGuard";
import type { TeachingSpiritInput } from '../../core/systems/TeachingSpiritTalisman';
import { BlockInputEvents, Button, Color, Component, EventKeyboard, EventMouse, EventTouch, Input, KeyCode, Node, Tween, UITransform, input, view } from 'cc';
import { isBoardPanning } from '../shared/BattleBoardFocus';
import { decideTileBuffTap, isEmptyTerrainTap, pointInRect, TILE_BUFF_TAP_SLOP_PX, watchUiTaps } from './TileBuffInfoCard';
import { deployCellHint } from '../shared/DeployCellHint';
import { decideNewbieTapDeploy } from '../shared/NewbieTapDeploy';
import { EVENT_NAMES, Faction, GAME_CONFIG, SP_PER_KILL, TroopType, TurnPhase } from '../../core/config/Constants';
import { INITIAL_LANE_BANNER_QUEUE, stepLaneBannerQueue, type LaneBannerQueueState } from './BattleTutorialHint';
import { APTITUDE_GRADE_TEXT, battleAptitudeProfileOf, terrainGradeOf, type AptitudeGrade } from '../../core/systems/BattleAptitude';
import { TerrainFeedbackTracker, terrainTagGradeOf } from '../../core/systems/TerrainAptitudeFeedback';
import { terrainBattleHint, weatherBattleHint } from '../../core/systems/WeatherTerrainHint';
import { TERRAIN_LABEL } from '../../ui/core/EnvScoutPresenter';
import { finalizeQuickResolve, quickResolveOutcome } from '../runtime/BattleAutoResolve';
import { isQaSkipBattleRequested, QA_SKIP_BATTLE_RESULT } from '../runtime/QaSkipBattle';
import { deployedTroopsOf, quickResolveConfig, resolveEnemyReserve, type QuickResolveStage } from '../../core/systems/QuickResolveGate';
import { FIELD_AUTO_BATTLE_JOURNAL } from '../../core/systems/OfflineBattleSnapshot';
import { services } from '../../core/managers/ServiceLoader';
import { BattlePerformanceTracker, EMPTY_PERFORMANCE, formatPerformance, type BattlePerformance } from '../../core/systems/BattleRecordStats';
import { BattleHighlightTracker, buildBattleHighlights } from '../../core/systems/BattleHighlights';
import { BattleFeatsDirector } from './BattleFeatsDirector';
import type { DuelOutcomeRecord } from '../../core/systems/DuelAftermath';
import { milestoneAnnouncementLines } from '../../core/systems/BattleMilestoneScripts';
import { buildTacticTooltipRows, formatTacticTooltip } from '../../core/systems/TacticTooltipInfo';
import { DEFAULT_BATTLE_SUPPORT_ROW } from '../../core/systems/BattleSupportRow';
import type { CanonicalTacticDefinition } from '../../shared/SkillRuntimeContract';
import { DEPLOY_SUGGESTION_CANDIDATES, formatSortieLossLines, formatSortieSummary, isSortiePoolExhausted, SORTIE_POOL_EXHAUSTED_LINE, type SortieSummary } from '../../core/systems/SortieDeploy';
import { cellarProtectionText } from '../../ui/core/DailySubsidyNotice';
import { generalNameMapOf, relationEventLogLine } from '../../ui/core/RelationEventLogText';
import type { RelationEventHit } from '../../core/systems/RelationEvents';
import { buildTacticSummary, findUltimateDamageDef, loadEncounter, loadGeneralConfig, loadLoadoutCheck } from './BattleSceneLoader';
import { captiveCandidateIds, captureBattleKindOf, captureFirstAvailable, DEFAULT_CAPTURE_CHANCE_PERCENT, DEFAULT_CAPTURE_RULES, parseCaptureChance, parseCaptureRules, rollCapture } from '../../core/systems/EncounterCaptive';
import { isExtremeStage } from '../../core/systems/ExtremeTaskBoard';
import { counterTagLabel, loadoutCheckLogLine } from '../../core/systems/LoadoutCheck';
import { buildTacticAvailability } from '../../ui/core/TacticAvailabilityPresenter';
import { resolveBattleSkillProfile } from '../skills/BattleSkillProfiles';
import { GeneralUnit } from '../../core/models/GeneralUnit';
import { BattleController } from '../controllers/BattleController';
import { UltLandingFx } from './UltLandingFx';
import { focusBoardCell } from '../shared/BattleBoardFocus';
import { ActionVeilDriver, runVeilOwnerSettles } from './BattleActionVeilPolicy';
import { BattleActiveVeil } from './BattleActionVeil';
import { BattleActionVeilSync } from './BattleActionVeilSync';
import { playTurnBannerOn } from './TurnBannerPresenter';
import { BATTLE_RESULT_BEAT, FINAL_BLOW_WAIT, battleResultBannerOf, shouldHoldBeforeResult, shouldPlayOutFinalBlow, type BannerTranslate } from '../shared/BattleResultBeat';
import type { BattleResult } from '../BattleTypes';
import { BattleSpecialActionTracker, specialActionDisplayName, toUnitHitObservation, type UnitDamagedPayload } from '../../core/systems/BattleSpecialActions';
import { strategistHudViewOf } from '../shared/StrategistHudView';
import { setPendingTacticHit, takePendingTacticHit, tacticVfxGroupOf, type TacticVfxGroup } from '../shared/TacticVfxGroups';
import { salvageLootTexts, tacticFlashOf, TACTIC_FLASH_TIMING, TACTIC_GRID_VFX_BLOCKS, tacticGridVfxStats, type TacticGridHookKind } from '../shared/TacticVfxHooks';
import type { StageSalvageGainedEvent } from '../shared/StageSalvage';
import { salvageGainItems } from '../../core/systems/StrategistHud';
import { IBattleHUDLike, IBattleLogLike, IDuelChallengeLike, IResultPopupLike, IDeployRuntimeLike, IBattleScenePanelLike, IStrategistHudLike, ISupportRowLike } from '../../shared/interfaces/IBattleUIComponents';
import victoryResultConfigJson from '../../../resources/data/battle-victory-result.json';
import { heavyCritHitStopExtraSec, hitVolumeScale } from '../shared/BattleHitFeel';
import { sfxCueVolume } from '../../core/config/SfxVolumeTable';
import { computeVictoryRewards, type BattleVictoryResultConfig, type VictoryRewards } from '../../core/systems/BattleVictoryRewards';
import type { HeldQuickResult } from './BattleResumeSession';
import { lostTroopsRateOf, newBattleRewardSeed, payableRewards, rewardsAsGranted, rewardsWithExtras, victoryGrantOf } from '../../core/systems/VictoryRewardGrant';
import { CAREER_EP_MAX, CAREER_EP_PER_WIN } from '../../core/systems/CareerEp';
import { nextStepFactsFromDefeat, nextStepFactsFromRewards, resolveNextStepHint, type NextStepFacts } from '../../core/systems/VictoryNextStepHint';
import { buildVictoryBattleResult } from '../../core/systems/BattleVictoryFacts';
import { buildVictoryResultPresentation, resolveItemDisplayName, type VictoryResultPresentation, type VictoryTrioInput } from '../../ui/components/VictoryResultPresenter';
import { itemDefOf } from '../../core/systems/ItemDef';

import { isHeavyHit, BATTLE_TURN_FLOW_TIMING, BATTLE_VISUAL_TIMING } from './BattlePresentationTiming';
import { battleUltimateWindow, castGatherWindow, castProfileOf, getBattleJuice, juiceNowSec } from '../shared/BattleJuice';
import { ensureUltSfxConfig, getUltSfx, noteUltSfxUlt, playUltSfx, ultSettleGate } from '../shared/UltSfx';
import { bindBattleEventSfx, duelHitSfxKind, playDuelSfx } from '../shared/BattleEventSfx';
import { duelLockLabelKey } from '../shared/AutoEndTurnHint';
import { BattleHighlightFx } from './BattleHighlightFx';
import { planUltReleaseBeat } from '../shared/UltReleaseBeat';
import { ATTACK_IMPACT_SEC } from '../shared/AttackShotStyle';
import { attackStyleFor } from '../shared/AttackStyle';
import { planUnitAttack } from '../shared/TroopAttackRuntime';
import type { AttackPlan } from '../shared/TroopAttackProfile';
import { generalWeaponOf } from './AttackVfxPlayer';
import { playerShownWeapon } from './GeneralWeaponBadge';
import { battleSkillSourceLabel, buildBattleSkillUsedMessage, getBattleSkillPresentation } from '../../shared/BattleSkillPresentation';
import { quickViewSkillLines } from '../../shared/QuickViewSkillLines';
import { SkillSourceType } from '../../shared/SkillRuntimeContract';
import { planSkillCast } from '../shared/SkillCastPresentation';
import { frozenUnitIds } from '../shared/UltFreezeGate';
import { coalesceTileBuffSpawns, tileBuffBadgeOf, tileBuffDeltaText, tileBuffPickupIsDebuff, tileBuffPickupLogLine, tileBuffNameOf, tileBuffSourceFromDelta, tileBuffSpawnLogKey, type TileBuffSpawnCell } from '../shared/TileBuffBadge';
import { TILE_BUFF_SPAWN_AUDIO_COOLDOWN_MS } from '../shared/TileBuffVfxMath';
import { SkillNameBanner } from './SkillNameBanner';
import { selectDuelExchanges, type DuelExchange, type DuelPhase } from '../shared/DuelPresentationCore';
import { timeUpVerdictLine, type TimeUpVerdict } from "../../core/systems/TimeUpJudgement";
import { AmiFreeRetryRunner, buildAmiCard, grantAmiTutor, shouldShowAmiTutor, skipSettlementForFreeRetry, type AmiDefeatInput, type AmiDeployRecord, type AmiGender } from "../../core/systems/AmiDefeatTutor";
import { FIRST_DEFEAT_CUE, FIRST_DEFEAT_FLAG_KEY, FIRST_DEFEAT_STORY_ID, failureHintFlagsOf, failureHintKeysOf, pickFailureHints, pickReinforcement, reinforcementCandidatesOf, shouldTriggerFirstDefeatReinforcement, type FirstDefeatTriggerContext } from "../../core/systems/FirstDefeatReinforcement";
import { FirstDefeatReinforcementOverlay, type FirstDefeatPresentCopy } from "./FirstDefeatReinforcementOverlay";
import { battleOverlayArbiter, FULLSCREEN_STORY_LAYER } from '../../core/systems/BattleOverlayPriority';
import { enemyLastWordsOutcomeOf, pickEnemyLastWords, type EnemyLastWordsBook, type EnemyLastWordsOutcome } from '../../core/systems/EnemyLastWords';
import { personalityTypeOf } from '../../core/mind/MindRules';
import { EnemyLastWordsStage } from './EnemyLastWordsStage';
import type { ResultReliefView } from '../../shared/ResultDetailSections';
import { StoryPlayer } from "../../shared/story/StoryPresentation";
import type { StoryTriggerResult } from "../../shared/api/ApiCommands";
import { defeatDiagnosisLines, diagnoseDefeat, queueBattleTip, type DefeatReason } from "../../core/systems/DefeatDiagnosis";
import {
  BATTLE_FLOW_FX,
  playBattleFlowEffectAtBoardCenter,
  playBattleGeneralSkillEffect,
  playBattleFlowEffectAtCell,
  DEATH_GENERAL_EXTRA_YOFFSET,
  deathExtraBlockOf,
  resolveBattleGeneralSkillEffectKey,
  resolveBattleResultEffectKey,
  resolveBattleUnitHitEffectKey,
} from './BattleFlowVfx';
import {
  BATTLE_AUDIO_CUE,
  playBattleAudio,
  playTacticSfx,
  setBattleBgmResult,
  playBattleClip,
  battleAudioLayers,
  ensureAudioLayersConfig,
  SKILL_CAST_SFX,
  resolveBattleGeneralAttackSfxKey,
  resolveBattleGeneralHitSfxKey,
  resolveBattleUnitAttackSfxKey,
  resolveBattleUnitHitSfxKey,
  resolveBattleDotTickSfx,
  DotTickSfxThrottle,
  type BattleAudioCue,
  type DotTickSfx,
} from '../shared/BattleAudio';
import { deployModeHintActive } from '../../core/systems/DeployModeHintRules';
import { attackSfxDelaySec, createHitSfxState, pickHitSfx, tryAcquireHitSfx, resolveHitTier, shouldPlayCritBoom, type HitTier } from '../shared/BattleAudioLayers';

// ── 型別補充 ─────────────────────────────────────────────────────────────────
// boardRenderer / unitRenderer 使用 any 以解耦 3D 渲染模組（可後續換強型別）
type BoardRenderer  = any;
type UnitRenderer   = any;

interface CombatVisualTask {
  id: number;
  label: string;
  run: () => Promise<void> | void;
}

// 介面已搬移至 shared/interfaces/IBattleUIComponents.ts

// ─────────────────────────────────────────────────────────────────────────────
// 共享可變 Context：BattleScene 建立、Bridge 與 TurnFlowManager 共同讀寫
// ─────────────────────────────────────────────────────────────────────────────

export interface BattleSceneContext {
  hud:               IBattleHUDLike | null;
  deployRuntime:     IDeployRuntimeLike | null;
  battleLogPanel:    IBattleLogLike | null;
  strategistHud:     IStrategistHudLike | null;
  /** 底部輔助將領排（主戰場UI規格書 §2.6，PROG-2-10391）；測試替身可不給 */
  supportRow?:       ISupportRowLike | null;
  battleScenePanel:  IBattleScenePanelLike | null;
  boardRenderer:     BoardRenderer | null;
  unitRenderer:      UnitRenderer | null;
  resultPopup:       IResultPopupLike | null;
  duelChallengePanel: IDuelChallengeLike | null;
  ctrl:              BattleController | null;
  pg:                GeneralUnit | null;
  eg:                GeneralUnit | null;
  /** 本場的關卡 id（連環破，勝利時記入通關紀錄） */
  encounterId:       string | null;
  /** 本場關卡的極速決戰條件資料（battleKind、allowQuickResolve；PROG-2-9709）；關卡資料讀不到時為 null */
  encounterStage?:   QuickResolveStage | null;
  /** 教學戰的傳說英靈（OPEN-13）；沒有時為 null */
  teachingSpirit:    TeachingSpiritInput | null;
  /** 天下戰事守城戰的戰事代號 */
  lordWarId?:        string;
  /** 大地圖出征「親自指揮」要打的城 */
  personalSortie?:   PersonalSortieRef;
  isAdvancingTurn:   boolean;
  isDuelPanelActive: boolean;
  /** 奧義 cut-in 演出中（含載入）；回合推進與安全解鎖計時都要等它（PROG-2-9352），由 Bridge 保證一定會放掉 */
  isUltCutinActive?: boolean;
  combatVisualQueue: CombatVisualTask[];
  isDrainingCombatVisual: boolean;
  combatVisualTaskId: number;
  skillTargetingFlow?: {
    isPending: boolean;
    beginPlayerSkillFlow(skillId: string, sourceType: SkillSourceType, sourceLabel: string, ultimateId?: string): void;
    handleSkillTargetClick(screenX: number, screenY: number): void;
    handleSkillTargetHover?(screenX: number, screenY: number): void;
    cancelPendingSkillTargeting(showToast: boolean): void;
  } | null;
  raycastBoardCell?: ((screenX: number, screenY: number) => { lane: number; depth: number } | null) | null;
  /**
   * 3D 主攝影機（setupCameraForBoard 後設置）。
   * 用 any 避免在 Bridge 裡 import Camera 模組，也防止 Cocos minifier
   * 混淆 BattleScene 私有方法名稱導致射線偵測靜默失敗。
   */
  boardCamera: any | null;
}

/** 建立空白的 BattleSceneContext（BattleScene 在 start() 前使用） */
export function createBattleSceneContext(): BattleSceneContext {
  return {
    hud: null, deployRuntime: null, battleLogPanel: null,
    battleScenePanel: null, strategistHud: null, boardRenderer: null, unitRenderer: null,
    resultPopup: null, duelChallengePanel: null,
    ctrl: null, pg: null, eg: null, encounterId: null, teachingSpirit: null,
    isAdvancingTurn: false, isDuelPanelActive: false,
    combatVisualQueue: [], isDrainingCombatVisual: false,
    combatVisualTaskId: 0,
    boardCamera: null,
  };
}

// ─────────────────────────────────────────────────────────────────────────────

/** 主動撤退時戰報與 Toast 的共用文字（PROG-2-9300）：讓玩家知道是自己退，不是被打垮 */
/** 戰報陣營字：我方／敵方（走 i18n，預設回繁中） */
function sideLabelOf(faction: Faction): string {
  return faction === Faction.Player ? hlTranslate('battle.log.side_player', '我方') : hlTranslate('battle.log.side_enemy', '敵方');
}

/** 主將陣營字：我方主將／敵方主將（走 i18n，預設回繁中） */
function generalSideLabelOf(faction: Faction): string {
  return faction === Faction.Player ? hlTranslate('battle.log.general_player', '我方主將') : hlTranslate('battle.log.general_enemy', '敵方主將');
}

/** 守城引導卡保底時限（issue 5462 r64）：建立後這麼久仍未定案，視為沒有卡（可調） */
export const DEFENSE_GUIDE_SETTLE_TIMEOUT_MS = 8000;
/** 保底計時器的排程介面（預設 setTimeout；測試可換假時鐘） */
export const defenseGuideClock: { set: (fn: () => void, ms: number) => unknown; clear: (handle: unknown) => void } = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** 勝利結算新增文字的繁中備用（四語由翻譯管理員補） */
const VICTORY_TEXT_FALLBACK: Readonly<Record<string, string>> = {
  'ui.result.victory.exp.career': '功業 {n}',
  'ui.result.victory.exp.career_gain': '功業 +{n}',
};

export const retreatLogLine = (): string => hlTranslate('battle.retreat.log', '我軍鳴金收兵，撤出戰場');

/**
 * 固定提示常數（shared／runtime 定義的繁中原文）→ i18n 鍵。
 * 戰報與吐司碰到這些原文就換成當前語系；未列入的字串原樣輸出。
 */
const FIXED_LINE_KEYS: ReadonlyMap<string, string> = new Map<string, string>([
  [ANCESTRAL_SPIRIT_LOG, 'battle.log.ancestral_spirit'],
  [TACTIC_CONDITION_BLOCKED_LINE, 'battle.log.tactic_condition_blocked'],
  [ULTIMATE_USED_LINE, 'battle.log.ultimate_used'],
  [RETREAT_BLOCKED_LINE, 'battle.log.retreat_blocked'],
  [VITALITY_EXHAUSTED_LINE, 'battle.log.vitality_exhausted'],
  [FOOD_EMPTY_LINE, 'battle.log.food_empty'],
  [SORTIE_POOL_EXHAUSTED_LINE, 'battle.log.sortie_pool_exhausted'],
]);

/** 覺醒揭示的翻譯器：走 i18n.tr，缺譯時回繁中原文 */
const awakeningTr: LineTranslate = (key, zh, ...args) => services().i18n.tr(key, zh, ...args.map(String));

export function fixedLineText(raw: string): string {
  const key = FIXED_LINE_KEYS.get(raw);
  if (key) return hlTranslate(key, raw);
  // 帶武將名的模板句（精力不足無法發動奧義）
  return vitalityBlockedLineLabel(raw, hlTranslate);
}

/** 地形中文名 → 地形 i18n 鍵（TERRAIN_LABEL 只有繁中，飄字要跟語系走） */
const TERRAIN_KEY_BY_LABEL: Readonly<Record<string, string>> = {
  平原: 'battle.terrain.plain',
  水域: 'battle.terrain.river',
  山地: 'battle.terrain.mountain',
  關隘: 'battle.terrain.fortress',
  沙漠: 'battle.terrain.desert',
  林地: 'battle.terrain.forest',
};

function terrainLabelText(zhLabel: string): string {
  const key = TERRAIN_KEY_BY_LABEL[zhLabel];
  return key ? hlTranslate(key, zhLabel) : zhLabel;
}

function aptitudeGradeText(grade: AptitudeGrade): string {
  return hlTranslate(`battle.aptitude.grade.${grade}`, APTITUDE_GRADE_TEXT[grade]);
}

/** 沒有交鋒動畫時，逐招跳傷害的總時間上限（秒）與單招間隔上下限 */
/** PROG-2-10021：受擊音選檔／節流狀態（全場共用） */
const hitSfxState = createHitSfxState();

/** 手動部署確認提示的停留秒數（預設 1.2 秒會一路蓋住剛部署的格子） */
/** 戰後敵將台詞資料（data/enemy-last-words.json）與每句停留秒數 */
const ENEMY_LAST_WORDS_JSON = 'data/enemy-last-words';
const DEPLOY_CONFIRM_TOAST_SEC = 0.8;
const DUEL_FALLBACK_TOTAL_SECONDS = 2.4;
const DUEL_FALLBACK_MAX_GAP_SECONDS = 0.4;
const DUEL_FALLBACK_MIN_GAP_SECONDS = 0.06;
/** 最後一招後停一下再出結算，讓玩家看到最後的血量 */
const DUEL_FALLBACK_END_HOLD_SECONDS = 0.5;

/** 逐招間隔：招數少時每招 0.4 秒，招數多時壓縮到總長約 2.4 秒 */
export function duelHitGapSeconds(hitCount: number): number {
  if (hitCount <= 1) return 0;
  return Math.max(DUEL_FALLBACK_MIN_GAP_SECONDS, Math.min(DUEL_FALLBACK_MAX_GAP_SECONDS, DUEL_FALLBACK_TOTAL_SECONDS / hitCount));
}

/** 單挑勝負揭曉前的停頓（演出用）：單挑有勝方、且戰鬥沒有就此結束時，停一下再播勝負音效，讓玩家先看清最後的血量 */
export const DUEL_RESULT_BEAT_SECONDS = 0.6;
export function duelResultBeatSeconds(winner: 0 | 1 | null, battleEnds: boolean): number {
  return winner !== null && !battleEnds ? DUEL_RESULT_BEAT_SECONDS : 0;
}
/** 快覽小窗的「🐎 速」來源：戰場上目前沒有速度數值，一律回傳 undefined（該列留白）；luk 是運氣，不可當速度 */
export function quickViewSpeedFor(_unit: { readonly luk: number }): number | undefined {
  return undefined;
}


/** 行動演出還原後要被呼叫的擁有者方法（結構型別；實體是 ui/components 的 component） */
interface VeilSettleOwner {
  settleAfterVeil?(): void;
  syncActionCommandVisibility?(): void;
}
interface TallyOwner {
  getCards(): unknown[];
  setCards(cards: unknown[]): void;
}

export class BattleUIBridge {
  private duelCapture: {
    hits: Array<{ faction: Faction; hp: number; damage?: number; attackerId?: string | null; isCrit?: boolean; wasDodged?: boolean }>;
    deaths: Array<{ unitId: string; lane: number; depth: number; faction: Faction; type: TroopType }>;
    highlights: Array<() => void>;
    ended: { result: string; retreated?: boolean; timeUp?: boolean; cause?: string } | null;
    /** 單挑結算當下發出的戰報提示：等逐招紀錄寫完才寫，順序才對（PROG-2-9389） */
    notices: string[];
  } | null = null;
  /** 已寫進戰鬥紀錄的智謀觸發次數（PROG-2-1577） */
  private _wisdomTriggersLogged = 0;
  /** 上一次寫進日誌的軍師摘要（PROG-2-1744），內容沒變就不重寫 */
  private _lastStrategistLine = '';
  private _foodEmptyLogged = false;
  /** 教學浮窗與敵軍來襲橫幅排隊狀態（同畫面一次只一個提示，教學優先） */
  private _laneBannerQueue: LaneBannerQueueState = INITIAL_LANE_BANNER_QUEUE;
  /** 守城引導卡（issue 5462）：是否已建立、目前是否展開；開合變化時通知回合流程重算拖兵條 */
  private _defenseGuideArmed = false;
  /** 收到第一次開合回報（面板排版完成）才算定案；定案前卡還在建立中 */
  private _defenseGuideSettled = false;
  private _defenseGuideUp = false;
  /** 保底計時器（issue 5462 r64）：建立後時限內未定案即視為沒有卡 */
  private _defenseGuideTimer: unknown = null;
  public onGuideCardChanged: (() => void) | null = null;
  /** 守城進場 toast（issue 5462）：引導卡在畫面上時先壓著，卡關掉後補出一次；一場只出一次 */
  private _defenseEntryPending: { text: string; duration: number } | null = null;
  private _defenseEntryDone = false;
  private _defenseEntryCancelled = false;
  /** 推薦戰法檢核（PROG-2-1763）：每個關卡只查一次；缺口帶進軍師 HUD 的對策缺口欄 */
  private _loadoutCheckedFor: string | null = null;
  private _loadoutGaps: string[] = [];
  private _lastEndedPayload: { result: string; retreated?: boolean; cause?: string } | null = null;
  /** 戰敗敗因診斷用的整場統計（PROG-2-9712）；每場結算後歸零，重打從頭算 */
  private _defeatStats = BattleUIBridge._emptyDefeatStats();
  /** 這次結算窗「下一步建議」對應的敗因 */
  private _defeatAdvice: DefeatReason | null = null;
  /** 勝利結算的「下一步建議」文字：_buildVictoryView 組勝利資料時一併算好，null＝沒有（PROG-2-11603） */
  private _victoryNextStep: string | null = null;
  /** 本場勝利獎勵（畫面與入帳同一份）、開戰時抽的掉落種子、結算前的主將功業 */
  private _victoryRewards: VictoryRewards | null = null;
  private _battleRewardSeed = BattleUIBridge._takeRewardSeed();
  /** 入帳前問戰鬥暫存：false＝本頁不可結算；否則回傳「入帳存檔成功後清暫存」 */
  public onBattleSettling: (() => (() => void) | false) | null = null;
  /** 極速決戰決出、尚未公布時通知中途暫存 */
  public onQuickResolved: ((quick: HeldQuickResult) => void) | null = null;
  /** false＝這一場已被另一個分頁接走：不可擲亂數或寫暫存（極速決戰、再戰），一律先過 blockIfTakenOver */
  public isStillOwner: (() => boolean) | null = null;
  public get battleRewardSeed(): number { return this._battleRewardSeed; }
  /** 接著打：掉落種子沿用開戰當時的 */
  public set battleRewardSeed(seed: number) { this._battleRewardSeed = seed; }
  /** 放棄上一場：接回後直接走撤退結算 */
  public retreatNow(): void { this._onRetreatRequested(); }
  /** 阿米免費重打成立時通知戰鬥暫存 */
  public onFreeRetryStarted: (() => void) | null = null;
  public restoreFreeRetry(): void { this._freeRetryActive = true; }
  private _careerEpBefore: number | null = null;
  /** 結算三人區段：參謀官、後勤官的 id 與精力戰前／戰後值（戰前拿不到就不記） */
  private _sortieTrio: { staff: string | null; logistics: string | null; vitality: Record<string, { before: number; after: number }> } = { staff: null, logistics: null, vitality: {} };
  /** 這一場是不是阿米的免費重打（PROG-2-10322）：戰敗不扣體力資源、不記統計；打贏照常結算 */
  private _freeRetryActive = false;
  /** 本場是否已提示過「剛部署的部隊下回合才行動」（PROG-2-9302，只提示一次避免洗版） */
  private _deployNextTurnHintShown = false;
  /** 出陣放置模式提示是否已開（PROG-2-10777） */
  private _deployModeHintOn = false;
  private readonly unsubs: (() => void)[] = [];
  /** 最近一次按下的螢幕座標（PROG-2-10858：區分點一下與拖曳） */
  private _pressAt: { x: number; y: number } | null = null;
  /** 本場我方的戰場特定動作（騎兵衝鋒、背刺…），戰後交給覺醒判定 */
  private readonly specialActions = new BattleSpecialActionTracker();
  /** 我方主將帶隊的單場表現（擊殺 / 傷害 / 承傷 / 治療），戰後寫進戰績（PROG-2-0072） */
  private readonly performance = new BattlePerformanceTracker(Faction.Player);
  /** 戰報重點（PROG-2-10137）：首功單位與最強技能；結算時取走 */
  private readonly highlights = new BattleHighlightTracker();
  private _lastPerformance: BattlePerformance = { ...EMPTY_PERFORMANCE };
  /** 每場小戰功目標（PROG-2-11204） */
  private _feats: BattleFeatsDirector | null = null;
  /** 本場收到的單挑勝負事件，戰後交給 recordBattle 結算名聲與斬將傳承（PROG-2-9132） */
  private duelOutcomes: DuelOutcomeRecord[] = [];
  /** 本場主將被擒的紀錄，戰後交給 recordBattle 走君主處置（PROG-2-9393） */
  private generalCaptures: GeneralCaptureRecord[] = [];
  private readonly terrainFeedback = new TerrainFeedbackTracker();
  private onBoardPlacement: ((screenX: number, screenY: number) => void) | null = null;
  /** 自動代打剛開啟時通知回合流程排程第一次結束回合（PROG-2-9707） */
  private onAutoPlayStarted: (() => void) | null = null;
  private _defenseGateOpen = false;
  /** 自動鈕的自動代打狀態（PROG-2-9707） */
  private readonly autoPlay = new AutoPlayState();
  /** 奧義漫畫分鏡 cut-in（Issue #2139）：一場戰鬥一個，「第二次施放走重播」以單場為界 */
  private readonly ultCutin = new UltCutinDirector();
  private readonly ultLanding = new UltLandingFx();
  /** 行動演出（推進中或動畫佇列在播）藏操作介面；兩者都結束才還原（issue 5456） */
  private readonly hudVeil = new BattleActiveVeil();
  private readonly actionVeil = new ActionVeilDriver<Node>({
    hide: (canvas) => this.hudVeil.hide(canvas),
    show: () => this.restoreActionVeil(),
  });
  private _actionVeilSync: BattleActionVeilSync | null = null;
  /** 首戰教學卡是否開著（開著就不藏，教學要能點） */
  private _tutorialCardOpen = false;
  /** 敵方奧義施放前的預告圈（戰場 UX 第 3 項）：一場一個，重用節點 */
  private readonly enemyUltTelegraph = new EnemyUltTelegraphFx();
  /** 一招打到多個目標時，同一聲只播一次（PROG-2-9435） */
  private readonly statusCueThrottle = new StatusCueThrottle();
  /** 路上 buff 格生成：同一回合連續生成的多格先收進這裡，下一拍一次刷新／一聲／一行戰報（PROG-2-10770） */
  private readonly pendingTileBuffSpawns: TileBuffSpawnCell[] = [];
  private tileBuffSpawnFlushQueued = false;
  /** 磚格 buff 合批的延後計時器；離場時一併取消（PROG-2-12081 後續） */
  private _tileBuffFlushTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly tileBuffSpawnCueThrottle = new StatusCueThrottle(TILE_BUFF_SPAWN_AUDIO_COOLDOWN_MS);
  /** 回合扣血 tick 每單位節流（PROG-2-9862）：同一回合火格＋中毒不疊兩聲 */
  private readonly dotTickSfxThrottle = new DotTickSfxThrottle();
  /** PROG-2-9410：放招時畫面中央的招式名橫幅（排隊／合併見 SkillBannerQueue） */
  /** 勝敗停頓計時與待開的結算窗（PROG-2-9427） */
  private _resultBeatTimer: ReturnType<typeof setTimeout> | null = null;
  /** 進行中的全屏演出；離開戰場時由 unsubscribeEvents 收掉，避免計時器在場景切走後才觸發 */
  private _lastWordsStage: EnemyLastWordsStage | null = null;
  private _reinforceOverlay: FirstDefeatReinforcementOverlay | null = null;
  /** 勝負已定、但還在等全屏演出播完才結算的戰果；結算開始即清空 */
  private _pendingSettle: { result: string; cause?: string; relieved?: boolean } | null = null;
  /** 戰場世代：離場或再戰就加一，演出的非同步收尾發現世代不同就不再動作 */
  private _battleEpoch = 0;
  private duelStage: DuelStage | null = null;
  private duelCount = 0;
  private _pendingResultShow: (() => void) | null = null;
  /** 敵方回合分勝負後等最後一擊演出播完（@spec A3）：待結算的結束資料、輪詢計時器、等待起點（Date.now） */
  private _finalBlowPending: { result: string; retreated?: boolean; timeUp?: boolean; cause?: string; timeUpVerdict?: TimeUpVerdict } | null = null;
  private _finalBlowTimer: ReturnType<typeof setTimeout> | null = null;
  private _finalBlowStartedAt = 0;
  private readonly skillBanner = new SkillNameBanner(() => {
    const hud = this.ctx.hud?.node;
    return hud?.isValid ? (hud.parent?.isValid ? hud.parent : hud) : null;
  });

  /** 高光時刻（升階、合攻、剋制）的獨立監聽元件接線（PROG-2-11159）；單挑演出中觸發的延到演出後播 */
  private createHighlightFx(): BattleHighlightFx {
    const c = this.ctx;
    const generalUnitId = (faction: Faction): string | null =>
      (faction === Faction.Player ? c.ctrl?.playerGeneralUnitId : c.ctrl?.enemyGeneralUnitId) ?? null;
    return new BattleHighlightFx({
      unitOf: (id) => c.ctrl?.state.units.get(id) ?? null,
      root: () => c.unitRenderer?.highlightRoot?.() ?? null,
      footOfUnit: (id) => c.unitRenderer?.highlightFootOf?.(id) ?? null,
      footOfGeneral: (faction) => c.unitRenderer?.highlightGeneralFoot?.(faction) ?? null,
      generalCell: (faction) => {
        const id = generalUnitId(faction);
        return (id ? c.ctrl?.state.units.get(id) : null) ?? null;
      },
      floatAt: (lane, depth, text) => c.unitRenderer?.playBuffConsumeValue(lane, depth, text),
      banner: (item) => this.skillBanner.push(item),
      enqueue: (label, run) => {
        const deferred = this.duelCapture?.highlights;
        const task = () => this._enqueueCombatVisual(label, run);
        if (deferred) deferred.push(task); else task();
      },
      t: (key, ...args) => services().i18n.t(key, ...args),
    });
  }

  /** 結算仍同步執行；只延後其視覺事件與戰後畫面，直到單挑演出結束。 */
  public async resolveDuelPresentation(challenger: Faction, accepted: boolean): Promise<string> {
    const ctrl = this.ctx.ctrl;
    if (!ctrl) return '';
    if (!accepted) return ctrl.resolveDuelChallenge(challenger, false);
    const capture = { hits: [] as NonNullable<BattleUIBridge['duelCapture']>['hits'],
      deaths: [] as NonNullable<BattleUIBridge['duelCapture']>['deaths'], ended: null as { result: string; retreated?: boolean } | null,
      notices: [] as string[], highlights: [] as Array<() => void> };
    this.duelCapture = capture;
    // 結算前先記下兩將生命：血條要從開打前開始掉
    const duelSides = this.duelSides(ctrl);
    let result: string;
    try { result = ctrl.resolveDuelChallenge(challenger, true); }
    finally { this.duelCapture = null; }
    const playerDead = (ctrl.state.getGeneral(Faction.Player)?.currentHp ?? 1) <= 0;
    const enemyDead = (ctrl.state.getGeneral(Faction.Enemy)?.currentHp ?? 1) <= 0;
    // 教學戰的單挑不打死：沒有人倒下時改看流程記下的勝方
    const duelWinner = ctrl.getLastDuelWinner?.() ?? null;
    const winner: 0 | 1 | null = playerDead !== enemyDead ? (playerDead ? 1 : 0)
      : duelWinner === Faction.Player ? 0 : duelWinner === Faction.Enemy ? 1 : null;
    const exchanges = selectDuelExchanges(capture.hits.map(hit => ({ attacker: (hit.faction === Faction.Player ? 1 : 0) as 0 | 1, dodged: !!hit.wasDodged, crit: !!hit.isCrit, hp: hit.hp })));
    // 預設「沒播」：演出缺席或丟錯時也要走逐招跳傷害，不能一幀全寫（played 為 undefined 會漏掉停頓與音效）
    let played: unknown = false;
    let skipped = false;
    let skipButton: DuelSkipButton | null = null;
    let stage: DuelStage | null = null;
    const closeStage = (): void => {
      if (this.duelStage === stage) this.duelStage = null;
      stage?.dispose();
      skipButton?.destroy();
      skipButton = null;
    };
    try {
      // 演出有真實時間上限（PROG-2-9404）：Spine 載入或交鋒動畫沒回來時強制收尾，改走逐招跳傷害，
      // 單挑旗標（isDuelPanelActive）才會放掉，回合推進與結果彈窗才不會被單挑卡住。
      // 減少動態：不播交鋒位移動畫，直接走下面的逐招跳傷害（PROG-2-11123）
      try {
        if (!loadReduceMotionPref() && this.ctx.unitRenderer?.playDuelPresentation) {
          // 演出可跳過：按鈕建失敗（缺場景節點）不影響演出本身
          try {
            skipButton = new DuelSkipButton(this.duelUiHost(), () => { skipped = true; closeStage(); this.ctx.unitRenderer?.abortDuelPresentation?.(); });
          } catch (error) { UCUFLogger.warn(LogCategory.BATTLE, '[BattleUIBridge] 單挑跳過鈕建立失敗', error); }
          stage = this.mountDuelStage(duelSides);
          let index = 0;
          played = await awaitWithTimeout<unknown>(this.ctx.unitRenderer.playDuelPresentation(winner, playerDead || enemyDead, exchanges,
            (exchange: DuelExchange) => {
              playDuelSfx(duelHitSfxKind(exchange), true);
              stage?.exchange(exchange, ++index === exchanges.length);
            },
            stage ? {
              speeches: true,
              onPhase: (phase: DuelPhase) => {
                stage?.onPhase(phase);
                if (phase === 'outcome') stage?.outcome(winner, this.duelFinalHp(ctrl));
              },
            } : undefined),
            BATTLE_VISUAL_TIMING.duelPresentationMaxMs, false,
            { label: 'duel-presentation', onFail: () => this.ctx.unitRenderer?.abortDuelPresentation?.() });
        }
      }
      catch (error) { UCUFLogger.error(LogCategory.BATTLE, '[BattleUIBridge] 單挑演出失敗', error); played = false; }
      if (!this.scene.isValid) return result;
      // 動畫播完就沒有東西可跳了
      if (played === true) { skipButton?.destroy(); skipButton = null; }
      // 動畫缺席（素材沒載好）：介面照收、兩句喊話照講，再逐招跳傷害
      if (stage && !stage.started && played !== true && !skipped) {
        for (const phase of ['challenge', 'reply'] as const) {
          stage.onPhase(phase);
          await new Promise<void>(resolve => this.scene.scheduleOnce(resolve, DUEL_SPEECH_SECONDS));
          if (!this.scene.isValid || skipped) break;
        }
        if (!this.scene.isValid) return result;
        stage.onPhase('exchange');
      }
      // 任一方主將沒有交鋒動畫時（明確回 false），改成一招一招跳傷害，不要按下接受就直接跳結算；玩家按跳過則一次寫入
      const plan = duelPlaybackPlan(played, skipped, capture.hits.length, duelHitGapSeconds);
      const gap = plan.gapSeconds;
      for (let i = 0; i < capture.hits.length; i++) {
        if (gap > 0 && i > 0 && !skipped) {
          await new Promise<void>(resolve => this.scene.scheduleOnce(resolve, gap));
          if (!this.scene.isValid) return result;
        }
        this.commitDuelDamage(capture.hits[i]);
        if (plan.perHitSfx) {
          stage?.exchange({ attacker: capture.hits[i].faction === Faction.Player ? 1 : 0, dodged: !!capture.hits[i].wasDodged, crit: !!capture.hits[i].isCrit, hp: capture.hits[i].hp }, i === capture.hits.length - 1);
        }
        // 有交鋒動畫時聲音跟著動畫走；逐招跳傷害時跟著跳字走
        if (plan.perHitSfx) playDuelSfx(duelHitSfxKind({ dodged: capture.hits[i].wasDodged, crit: capture.hits[i].isCrit }));
      }
      if (gap > 0 && !skipped) {
        await new Promise<void>(resolve => this.scene.scheduleOnce(resolve, DUEL_FALLBACK_END_HOLD_SECONDS));
        if (!this.scene.isValid) return result;
      }
      // 勝負揭曉前停一下（戰鬥結束時不停，由結算接手）
      const resultBeat = duelResultBeatSeconds(winner, !!capture.ended);
      if (resultBeat > 0) {
        await new Promise<void>(resolve => this.scene.scheduleOnce(resolve, resultBeat));
        if (!this.scene.isValid) return result;
      }
      // 備援路徑在這裡揭曉（動畫路徑已在演出裡講過勝敗句）
      if (stage && played !== true && !skipped) {
        stage.outcome(winner, this.duelFinalHp(ctrl));
        await new Promise<void>(resolve => this.scene.scheduleOnce(resolve, DUEL_OUTCOME_SECONDS));
        if (!this.scene.isValid) return result;
      }
    } finally { closeStage(); }
    // 戰鬥就此結束時由戰鬥勝敗音效接手，不疊兩聲
    if (winner !== null && !capture.ended) playDuelSfx(winner === 0 ? 'win' : 'lose');
    for (const line of capture.notices) this.appendLog(line);
    for (const run of capture.highlights) run();
    for (const death of capture.deaths) this._onUnitDied(death);
    if (capture.ended) this._onBattleEnded(capture.ended);
    return result;
  }

  /** 單挑跳過鈕掛載點：最近的 Canvas，找不到就用 BattleScene 節點 */
  private duelUiHost(): Node {
    for (let n: Node | null = this.scene.node; n; n = n.parent) {
      if (n.getComponent('cc.Canvas')) return n;
    }
    return this.scene.node;
  }

  private duelSides(ctrl: NonNullable<BattleSceneContext['ctrl']>): [DuelSide, DuelSide] | null {
    const of = (faction: Faction): DuelSide | null => {
      const g = ctrl.state.getGeneral(faction) as GeneralUnit | null | undefined;
      if (!g?.id) return null;
      return { id: g.id, name: battleGeneralDisplayName(g.id, g.name, hlTranslate), gender: g.gender, hp: g.currentHp, maxHp: g.maxHp,
        personality: personalityTypeOf(g as unknown as Parameters<typeof personalityTypeOf>[0]) };
    };
    const player = of(Faction.Player), enemy = of(Faction.Enemy);
    return player && enemy ? [player, enemy] : null;
  }

  private duelFinalHp(ctrl: NonNullable<BattleSceneContext['ctrl']>): [number, number] {
    return [ctrl.state.getGeneral(Faction.Player)?.currentHp ?? 0, ctrl.state.getGeneral(Faction.Enemy)?.currentHp ?? 0];
  }

  /** 建單挑演出畫面；任何一步缺東西就不建（演出照舊播），不讓畫面問題卡住單挑 */
  private mountDuelStage(sides: [DuelSide, DuelSide] | null): DuelStage | null {
    try {
      const ports = sides && this.ctx.unitRenderer?.duelStagePorts?.();
      if (!sides || !ports) return null;
      const canvas = this.duelUiHost();
      const load = async (): Promise<{ taunts: DuelLineBook; results: DuelLineBook }> => ({
        taunts: await services().resource.loadJson(DUEL_TAUNTS_JSON) as DuelLineBook,
        results: await services().resource.loadJson(ENEMY_LAST_WORDS_JSON) as DuelLineBook,
      });
      this.duelStage = new DuelStage({ canvas, ports, sides, books: load(), turn: this.duelCount++,
        // 用類別名取元件：不把底圖元件整支拉進結算橋
        background: (canvas.scene?.getComponentInChildren('SceneBackground') ?? null) as unknown as DuelStageOptions['background'] });
      return this.duelStage;
    } catch (error) {
      UCUFLogger.warn(LogCategory.BATTLE, '[BattleUIBridge] 單挑演出畫面建立失敗', error);
      return null;
    }
  }

  private commitDuelDamage(data: NonNullable<BattleUIBridge['duelCapture']>['hits'][number]): void {
    const target = generalSideLabelOf(data.faction);
    const maxHp = this.ctx.ctrl?.state.getGeneral(data.faction)?.maxHp ?? 0;
    if (!data.wasDodged) this.performance.observeGeneralDamaged(data.damage ?? 0, data.faction);
    this.specialActions.observeGeneralHp({ faction: data.faction, hp: data.hp, maxHp });
    this.appendLog(data.wasDodged ? hlTranslate('battle.log.general_dodge', '{0} 閃躲攻擊！', target) : hlTranslate('battle.log.general_damage', '{0} {1}受到攻擊，剩餘生命 {2}', target, data.isCrit ? hlTranslate('battle.log.crit_general', '《暴擊》 ') : '', Math.max(0, data.hp)));
    services().event.emit(EVENT_NAMES.GeneralDamagedVisualCommitted, { faction: data.faction, hp: data.hp, maxHp });
  }

  constructor(
    private readonly ctx: BattleSceneContext,
    /** 用於 scheduleOnce，需傳入 BattleScene Component 本身 */
    private readonly scene: Component,
  ) {}

  // ── 事件訂閱 ─────────────────────────────────────────────────────────────

  /**
   * 訂閱所有全局遊戲事件並更新 UI。
   * @param externalHandlers 由 TurnFlowManager 提供的回合/部署處理器
   */
  public subscribeEvents(externalHandlers: {
    onEndTurn:      () => void;
    onPlayerDeployed: () => void;
    onTactics:      () => void;
    onGeneralDuelRequest: () => void;
    onBoardPlacement?: (screenX: number, screenY: number) => void;
    onReplay:       () => void | Promise<unknown>;
    /** 可等待的重新開戰（阿米免費重打用：載入成功才算開始，失敗會 reject） */
    onReplayAsync?: () => Promise<boolean>;
    onBack?:        () => void;
    /** 自動代打剛開啟：由回合流程排程第一次自動結束回合（PROG-2-9707） */
    onAutoPlayStarted?: () => void;
  }): void {
    this.ctx.boardRenderer?.setZocGeneralResolver((unitId: string) => {
      const ctrl = this.ctx.ctrl;
      return !!ctrl && (unitId === ctrl.playerGeneralUnitId || unitId === ctrl.enemyGeneralUnitId);
    });
    this.unsubscribeEvents();
    this.onBoardPlacement = externalHandlers.onBoardPlacement ?? null;
    this.onAutoPlayStarted = externalHandlers.onAutoPlayStarted ?? null;
    this.autoPlay.stop();
    this._defenseGateOpen = false;
    this.specialActions.reset();
    this.performance.reset();
    this.highlights.reset();
    this.duelOutcomes = [];
    this.generalCaptures = [];
    this.ultCutin.resetBattle();
    clearPendingComboUltimate();
    this.enemyUltTelegraph.stop();
    this.skillBanner.destroy();
    this.ultLanding.destroy();
    this.resetActionVeil();
    this.ultCutin.prefetch(this.ctx.pg?.id);
    this.ultCutin.prefetch(this.ctx.eg?.id);
    const svc = services();
    const c = this.ctx;
    const actionCommandNode = (c.battleScenePanel?.actionCommandComposite ?? c.battleScenePanel?.actionCommandPanel)?.node ?? null;
    // 控制列面板跨場共用，外觀會留著上一場的「代打開」；訂閱時先依本場實際狀態（剛建的橋接＝關）重設
    this._syncAutoButton();
    // 指令區用 { faction } 發出玩家出陣請求；已結算的單挑事件使用 challengerFaction，不能再觸發出陣。
    this.unsubs.push(svc.event.on(EVENT_NAMES.GeneralDuelChallenge, (request: { faction?: Faction }) => {
      if (request?.faction === Faction.Player) externalHandlers.onGeneralDuelRequest();
    }));
    const bindNodeEvent = (node: Node | null | undefined, eventName: string, handler: (...args: any[]) => void): void => {
      if (!node) return;
      node.on(eventName, handler, this.scene);
      this.unsubs.push(() => { if (node.isValid !== false) node.off(eventName, handler, this.scene); });
    };

    // PROG-2-9731：戰場 UI 演出調校表（名牌淡出、角標、奧義暫代大字、毒、治療時序）；毒字樣式一併套用
    ensureBattleUiFeedbackLoaded(() => svc.resource.loadJson<unknown>('data/battle-ui-feedback', { tags: ['battle'] }), (cfg) => {
      const f = cfg.poisonHit.float;
      overrideFloatTextStyle('poison', {
        color: { r: f.color[0], g: f.color[1], b: f.color[2], a: f.color[3] },
        outlineColor: { r: f.outlineColor[0], g: f.outlineColor[1], b: f.outlineColor[2], a: f.outlineColor[3] },
        fontSize: f.fontSize, durationMs: f.durationMs,
      });
    });

    this.unsubs.push(
      svc.event.on(EVENT_NAMES.TurnPhaseChanged,        this._onTurnPhaseChanged.bind(this)),
      svc.event.on(EVENT_NAMES.UnitDeployed,            this._onUnitDeployed.bind(this)),
      svc.event.on(EVENT_NAMES.DeployCostPaid,          this._refreshFood.bind(this)),
      svc.event.on(EVENT_NAMES.UnitDamaged,             this._onUnitDamaged.bind(this)),
      svc.event.on(EVENT_NAMES.UnitAttackMissed,        this._onUnitAttackMissed.bind(this)),
      svc.event.on(EVENT_NAMES.UnitDamageBlocked,       this._onUnitDamageBlocked.bind(this)),
      svc.event.on(EVENT_NAMES.KinComboAttack,          this._onKinComboAttack.bind(this)),
      svc.event.on(EVENT_NAMES.KinRescue,               this._onKinRescue.bind(this)),
      svc.event.on(EVENT_NAMES.RelationEventTriggered,  this._onRelationEventTriggered.bind(this)),
      svc.event.on(EVENT_NAMES.LastSpurtEntered,        this._onLastSpurtEntered.bind(this)),
      svc.event.on(EVENT_NAMES.StaminaExhausted,        this._onStaminaExhausted.bind(this)),
      svc.event.on(EVENT_NAMES.UnitHealed,              this._onUnitHealed.bind(this)),
      svc.event.on(EVENT_NAMES.UnitRevived,             this._onUnitRevived.bind(this)),
      svc.event.on(EVENT_NAMES.UnitMoved,               this._onUnitMoved.bind(this)),
      svc.event.on(EVENT_NAMES.UnitDied,                this._onUnitDied.bind(this)),
      svc.event.on(EVENT_NAMES.GeneralDamaged,          this._onGeneralDamaged.bind(this)),
      svc.event.on(EVENT_NAMES.GeneralSkillUsed,        this._onGeneralSkillUsed.bind(this)),
      svc.event.on(EVENT_NAMES.GeneralSkillUsed,        this._noteEnemySkillRevealed.bind(this)),
      svc.event.on(EVENT_NAMES.TacticGridVfx,           this._onTacticGridVfx.bind(this)),
      svc.event.on(EVENT_NAMES.TacticHitVfx,            this._onTacticHitVfx.bind(this)),
      svc.event.on(EVENT_NAMES.OugiNotice,              this._onOugiNotice.bind(this)),
      svc.event.on(EVENT_NAMES.SelfBurstChanged,        this._onSelfBurstChanged.bind(this)),
      svc.event.on(EVENT_NAMES.StageSalvageGained, this._onStageSalvageGained.bind(this)),
      svc.event.on(EVENT_NAMES.TeamAuraChanged,         this._onTeamAuraChanged.bind(this)),
      svc.event.on(EVENT_NAMES.TeamRecovered,           this._onTeamRecovered.bind(this)),
      svc.event.on(EVENT_NAMES.MassDebuffChanged,       this._onMassDebuffChanged.bind(this)),
      svc.event.on(EVENT_NAMES.TileBuffSpawned,         this._onTileBuffSpawned.bind(this)),
      svc.event.on(EVENT_NAMES.TileBuffConsumed,        this._onTileBuffConsumed.bind(this)),
      svc.event.on(EVENT_NAMES.BattleEnded,             this._onBattleEnded.bind(this)),
      svc.event.on(EVENT_NAMES.DuelOutcomeApplied,      (e: DuelOutcomeRecord) => { this.duelOutcomes.push(e); }),
      svc.event.on(EVENT_NAMES.GeneralCaptured,         (e: GeneralCaptureRecord) => { this.generalCaptures.push(this.ctx.encounterId ? { ...e, encounterId: this.ctx.encounterId } : e); }),
      svc.event.on(EVENT_NAMES.TallyDeployed,           this._onTallyDeployed.bind(this)),
      svc.event.on(EVENT_NAMES.BattleSkillNotice,       (line: string) => { if (this.duelCapture) this.duelCapture.notices.push(line); else this.appendLog(line); }),
      svc.event.on(EVENT_NAMES.TroopCounterLine,        (line: string) => { this.appendLog(troopCounterLineLabel(line, hlTranslate)); }),
      svc.event.on(EVENT_NAMES.AptitudeDialogue,        this._onAptitudeDialogue.bind(this)),
      svc.event.on(EVENT_NAMES.ShowToast,               this._onShowToast.bind(this)),
      // 大廳那條 SHOW_TOAST 在戰場沒有人接：轉到戰場的提示條，否則「接著打上一場」「守軍被圍」等看不到
      svc.event.on('SHOW_TOAST',                        (e: { message?: string; duration?: number }) => this._onShowToast({ text: e?.message ?? '', duration: e?.duration, surviveOverlay: true })),
      svc.event.on('first-battle-guide-open',           (open: boolean) => { this._onGuideCardOpenEvent(!!open); this._onTutorialCardOpen(!!open); }),
      // 工兵攻城（PROG-2-1868）：堡壘血量原本只在除錯面板看得到，受損時寫進戰報
      svc.event.on(EVENT_NAMES.FortressDamaged,         this._onFortressDamaged.bind(this)),
      // Buff/Debuff 飄字（主戰場UI規格書 §3.2，PROG-2-1869）
      svc.event.on(EVENT_NAMES.BuffApplied,             this._onBuffApplied.bind(this)),
      // 狀態解除／淨化飄字（PROG-2-10755）：到期飄字不出聲；淨化／驅散飄字＋輕音效
      svc.event.on(EVENT_NAMES.BuffExpired,             this._onBuffExpired.bind(this)),
      svc.event.on(EVENT_NAMES.BuffCleansed,            this._onBuffCleansed.bind(this)),
      // 護盾獲得飄字（PROG-2-10760）
      svc.event.on(EVENT_NAMES.ShieldGranted,           this._onShieldGranted.bind(this)),
      // 控制列 x2（PROG-2-1867）：整個戰場畫面加速，離開戰場時在 unsubscribeEvents 還原
      svc.event.on(EVENT_NAMES.BattleSpeedToggled,      (speed: number) => { setBattleTimeScale(speed); saveBattleControlPrefs({ speed: speed === 2 ? 2 : 1 }); }),
      svc.event.on(EVENT_NAMES.AutoBattleToggled,       this._onAutoBattleToggled.bind(this)),
      svc.event.on(EVENT_NAMES.RetreatRequested,        this._onRetreatRequested.bind(this)),
      svc.event.on(EVENT_NAMES.AutoBattleSkipRequested, this._onAutoBattleSkip.bind(this)),
      svc.event.on(EVENT_NAMES.RequestGeneralQuickView, this._onRequestGeneralQuickView.bind(this)),
      svc.event.on(EVENT_NAMES.UltimateSkillSelected,   this._onUltimateSkillSelected.bind(this)),
      svc.event.on(EVENT_NAMES.SkillPreviewRequested,   this._onSkillPreviewRequested.bind(this)),
      svc.event.on(EVENT_NAMES.SkillPreviewEnded,       () => this.ctx.unitRenderer?.hideSkillPreview?.()),
    );
    // 戰中事件音效（PROG-2-11090）：依 data/battle-event-sfx 表為沒有聲音的既有事件照表播一聲
    this.unsubs.push(bindBattleEventSfx(svc.event));
    this._feats ??= new BattleFeatsDirector(this.ctx, this.scene);
    this.unsubs.push(this._feats.attach((event, handler) => svc.event.on(event, handler)));
    this.unsubs.push(this.createHighlightFx().bind(svc.event));

    // 敵方回合看得懂（PROG-2-11101）：敵方增益寫進戰報、一般戰出兵路線提示
    this.unsubs.push(...attachEnemyTurnNotices({
      on: (event, handler) => svc.event.on(event, handler),
      translate: hlTranslate,
      unitOf: (id) => c.ctrl?.state.units.get(id),
      isTutorialBattle: () => c.ctrl?.tutorialBattle === true,
      appendLog: (line) => this.appendLog(line),
      showToast: (text, sec) => c.deployRuntime?.showToast(text, sec, { key: 'enemy-lane' }),
      showLanes: (lanes) => c.unitRenderer?.showEnemyLaneArrows?.(lanes),
    }));

    // 節點事件：由 TurnFlowManager 回呼轉接
    bindNodeEvent(c.deployRuntime?.node, 'endTurn', externalHandlers.onEndTurn);
    bindNodeEvent(c.deployRuntime?.node, 'playerDeployed', externalHandlers.onPlayerDeployed);
    bindNodeEvent(c.battleLogPanel?.node, 'endTurn', externalHandlers.onEndTurn);
    bindNodeEvent(c.battleLogPanel?.node, 'tactics', externalHandlers.onTactics);
    bindNodeEvent(actionCommandNode, 'endTurn', externalHandlers.onEndTurn);
    bindNodeEvent(actionCommandNode, 'tactics', externalHandlers.onTactics);
    // 再打只有一顆（使用者 12/26 裁決）：敗因是打法問題時，重打自動帶著軍師提醒；實力差距由下一步那行字請玩家先整備
    bindNodeEvent(c.resultPopup?.node, 'replay', () => {
      const advice = this._defeatAdvice;
      this._defeatAdvice = null;
      if (advice && advice.advice !== 'prepare') queueBattleTip(advice.tip);
      // 結算窗已經收掉：新的一場開不起來時要講原因並給出口，不能停在打完的戰場上
      void Promise.resolve(externalHandlers.onReplay()).catch((error) => {
        UCUFLogger.error(LogCategory.BATTLE, '[BattleUIBridge] 再打一場失敗', error);
        this._showRestartFailed(hlTranslate('ui.result.back_to_lobby', '返回首頁'), externalHandlers.onBack);
      });
    });
    // 再戰要等上一場寫完存檔（戰鬥接續開著時）：結算窗按鈕按下先問這裡
    if (c.resultPopup) (c.resultPopup as { replayGate?: () => Promise<boolean> | null }).replayGate = () => this.replayGate();
    // 阿米免費重打（PROG-2-10322）：先確認券可用、戰場載入成功，才正式用券並存檔；
    // 用券被拒不走一般重打，載入失敗券不動，快速連點只開始一次（AmiFreeRetryRunner）
    const amiRunner = new AmiFreeRetryRunner({
      getSave: () => services().session.amiTutor,
      load: async () => {
        if (!externalHandlers.onReplayAsync) throw new Error('onReplayAsync missing');
        return externalHandlers.onReplayAsync();
      },
      commit: (save) => {
        const session = services().session;
        session.setAmiTutor(save);
        return session.save().then(() => undefined, (error) => UCUFLogger.warn(LogCategory.BATTLE, '[BattleUIBridge] 免費重打存檔失敗', error));
      },
      onStarted: () => { this._freeRetryActive = true; this.onFreeRetryStarted?.(); },
    });
    bindNodeEvent(c.resultPopup?.node, 'amiRetry', (done?: (started: boolean) => void) => {
      void amiRunner.run().then((outcome) => {
        if (outcome !== 'started') UCUFLogger.warn(LogCategory.BATTLE, `[BattleUIBridge] 阿米免費重打未開始：${outcome}`);
        // 結算窗留著，但按了要有回應；busy 是上一下還在載入，不重複講
        if (outcome !== 'started' && outcome !== 'busy') this._showRestartFailed(hlTranslate('ui.close', '關閉'));
        done?.(outcome === 'started');
      });
    });
    if (externalHandlers.onBack) bindNodeEvent(c.resultPopup?.node, 'back', externalHandlers.onBack);
    bindNodeEvent(c.deployRuntime?.node, 'generalDuel', externalHandlers.onGeneralDuelRequest);
    if (c.hud) c.hud.onEnvChipTap = (weather) => this.showWeatherHint(weather);
    input.on(Input.EventType.TOUCH_END, this._onGlobalBoardTouchEnd, this);
    this.unsubs.push(() => input.off(Input.EventType.TOUCH_END, this._onGlobalBoardTouchEnd, this));
    this.unsubs.push(() => this._unwatchTileBuffUiTaps());
    input.on(Input.EventType.MOUSE_UP, this._onGlobalBoardMouseUp, this);
    input.on(Input.EventType.MOUSE_MOVE, this._onGlobalBoardPointerMove, this);
    this.unsubs.push(() => input.off(Input.EventType.MOUSE_MOVE, this._onGlobalBoardPointerMove, this));
    input.on(Input.EventType.TOUCH_MOVE, this._onGlobalBoardPointerMove, this);
    this.unsubs.push(() => input.off(Input.EventType.TOUCH_MOVE, this._onGlobalBoardPointerMove, this));
    this.unsubs.push(() => input.off(Input.EventType.MOUSE_UP, this._onGlobalBoardMouseUp, this));
    input.on(Input.EventType.TOUCH_START, this._onGlobalBoardPress, this);
    this.unsubs.push(() => input.off(Input.EventType.TOUCH_START, this._onGlobalBoardPress, this));
    input.on(Input.EventType.MOUSE_DOWN, this._onGlobalBoardPress, this);
    this.unsubs.push(() => input.off(Input.EventType.MOUSE_DOWN, this._onGlobalBoardPress, this));
    input.on(Input.EventType.KEY_UP, this._onGlobalKeyUp, this);
    this.unsubs.push(() => input.off(Input.EventType.KEY_UP, this._onGlobalKeyUp, this));
  }

  /** 收掉進行中的全屏演出（敵將遺言、首敗援兵）：清計時器、銷毀節點，Promise 照常 resolve */
  private _disposeStoryOverlays(): void {
    this._lastWordsStage?.dispose();
    this._lastWordsStage = null;
    const overlay = this._reinforceOverlay;
    this._reinforceOverlay = null;
    if (overlay) {
      overlay.skip();
      overlay.destroy();
    }
  }

  /** 演出中離場：當場寫回一次結算（不開窗、不播特效），並讓演出的收尾作廢，避免之後對已離開的戰場再結算 */
  private _settleOnLeave(): void {
    this._battleEpoch += 1;
    const pending = this._pendingSettle;
    this._pendingSettle = null;
    if (!pending) return;
    // 援兵演出已開始＝首敗旗標已用掉，結算必須照改判的勝利
    const relieved = pending.relieved === true || this._reinforceOverlay !== null;
    const result = relieved ? 'player-win' : pending.result;
    try {
      this._settleRosterBattle(result as BattleResult, pending.cause, relieved);
      this._feats?.settle(result, relieved, pending.cause);
    } catch (error) { UCUFLogger.error(LogCategory.BATTLE, '[BattleUIBridge] 離場結算寫回失敗', error); }
    this._freeRetryActive = false;
  }

  public unsubscribeEvents(): void {
    // 離開戰場時最後一擊還在等：先補做戰後結算（寫名冊與獎勵），跳過遺言與援兵演出（@spec A3）
    this._flushFinalBlowWait(true);
    this._settleOnLeave();
    // 離開戰場時勝敗停頓還沒走完：不再開結算窗（PROG-2-9427）
    this._cancelResultBeat();
    setBattlePaused(false);
    setEnemyTurnPlayback(false);
    setBattleTimeScale(1);
    this.unsubs.forEach(fn => fn());
    this.unsubs.length = 0;
    this._disposeStoryOverlays();
    this.duelStage?.dispose();
    this.duelStage = null;
    // 離場洩漏修正：自動代打、奧義 cut-in、敵方奧義預告只停止／重置，不動玩家的自動代打偏好（不存檔）
    this.autoPlay.stop();
    this.ultCutin.resetBattle();
    this.enemyUltTelegraph.stop();
    this._cancelTileBuffSpawnFlush();
    // 招式名橫幅：解掉全域仲裁器訂閱並釋放層，不等下一場才收（destroy 冪等）
    this.skillBanner.destroy();
    this.ultLanding.destroy();
    this.disposeActionVeil();
    this.hudVeil.show(0);
    this._deputyCastOpen = false;
    this.onBoardPlacement = null;
    // PROG-2-10760：DOT 節流窗每場戰鬥重置（subscribeEvents 一開場也會先走這裡）
    this.dotTickSfxThrottle.reset();
  }

  // ── 公開 UI 更新 API（供 TurnFlowManager 呼叫）────────────────────────────

  /**
   * 計謀鈕的可用狀態與原因（PROG-2-0408／9333）：Presenter 判定，這裡只套用。
   * BattleScene 的視圖刷新也呼叫這裡，避免它用「只看計謀點」的舊判斷把「待風」等條件蓋回成可按。
   */
  public refreshTacticSummary(): void {
    const c = this.ctx;
    if (!c.ctrl) return;
    this._feats?.sync();
    const state = c.ctrl.state;
    if (state.playerGeneral) {
      // 戰法按鈕可用狀態與原因（PROG-2-0408）：Presenter 判定，這裡只套用
      const pg = state.playerGeneral;
      const summary = buildTacticSummary(pg).label;
      const tacticPoints = c.ctrl.getPlayerTacticPointState();
      const descriptor = c.ctrl.getPlayerSeedTacticDescriptor();
      const [availability] = buildTacticAvailability(
        descriptor ? [{ id: descriptor.skillId, label: summary, tags: resolveBattleSkillProfile(descriptor.skillId)?.tags ?? [], unmetCondition: c.ctrl.getPlayerSeedTacticUnmetCondition() }] : [],
        { weather: state.weather, tacticPointEnabled: tacticPoints.enabled, generalCanUseSkill: pg.canUseSkill() || !c.ctrl.seedTacticNeedsSp() },
      );
      c.battleScenePanel?.setTacticSummary(
        summary,
        { ...tacticPoints, enabled: availability?.enabled ?? tacticPoints.enabled },
        availability?.reason ?? null,
        availability?.shortReason,
      );
      // 主將已經在棋盤上時寫「已出陣」，不寫「鎖定」，免得玩家以為功能被關掉（PROG-2-9331）
      const duelBlock = c.ctrl.generalDuelBlockReason();
      const duelLockKey = duelLockLabelKey(duelBlock);
      c.battleScenePanel?.setDuelLocked?.(duelBlock !== null, duelLockKey ? services().i18n.t(duelLockKey) : undefined);
    }
  }

  /** 出陣放置模式：常駐提示與綠格脈動跟著控制器狀態開關（PROG-2-10777） */
  private syncDeployModeHint(): void {
    const c = this.ctx;
    const on = deployModeHintActive({
      waitingGeneralPlacement: c.ctrl?.isWaitingDuelPlacement === true,
      advancingTurn: c.isAdvancingTurn,
      duelPanelActive: c.isDuelPanelActive,
    });
    if (on === this._deployModeHintOn) return;
    this._deployModeHintOn = on;
    c.deployRuntime?.setDeployModeHint?.(on);
    c.boardRenderer?.setDeployPulse(on);
  }

  public refreshBattleViews(): void {
    const c = this.ctx;
    if (!c.ctrl) return;
    // 放置中已沒有綠格（例如拖兵卡佔走最後一格）：自動取消放置，免得卡在「請先完成武將出陣」
    if (c.ctrl.isWaitingDuelPlacement && !c.isAdvancingTurn && !c.isDuelPanelActive && !c.ctrl.hasDeployableSortieCell()) {
      c.ctrl.cancelGeneralDuelPlacement();
    }
    const state = c.ctrl.state;
    this.refreshTacticSummary();
    // 棋盤格狀態與兵種渲染（對應原 BattleScene.refreshBattleViews）
    c.boardRenderer?.renderState(state);
    c.unitRenderer?.renderState(state);
    this.syncDeployModeHint();
    // 更新 deploy runtime 的技能可發動狀態
    const pg = state.playerGeneral;
    if (pg) services().event.emit(EVENT_NAMES.GeneralSpChanged, { faction: Faction.Player, sp: pg.currentSp, maxSp: pg.maxSp });
    if (pg && c.deployRuntime) {
      c.deployRuntime.updateSkillStatus(pg.canUseSkill() && c.ctrl.canUsePlayerSkills());
    }
    this.refreshResourceViews();
  }

  /**
   * 軍勢／糧草常駐資源列與卡面費用章、缺額帶（doc_spec_1341）。
   * 每次兵力或糧草可能變動（部署、回合更新、部隊陣亡）後呼叫；沒有出征帳本時卡面章全收起。
   */
  public refreshResourceViews(): void {
    const c = this.ctx;
    c.deployRuntime?.refreshResources?.();
    if (!c.battleScenePanel?.setDeployStatus) return;
    const sortie = c.ctrl?.getSortieState();
    const status: Record<string, DeployShortfall> = {};
    if (sortie) {
      for (const type of DEPLOY_SUGGESTION_CANDIDATES) {
        status[type] = describeDeployShortfall(sortie, { troopType: type });
        for (const tier of TALLY_TIERS) status[tallyStatusKey(type, tier)] = describeCardDeploy(sortie, type, tier);
      }
      status.militia = describeDeployShortfall(sortie, { troopType: 'infantry', militia: true });
    }
    // QA 驗收（?qaTally=mixed）：手牌前兩個不同兵種顯示缺兵；只覆寫卡面，不影響出陣判定（PROG-2-10881）
    const qaMode = parseQaTallyMode((globalThis as any)?.window?.location?.search);
    const handTypes = (c.battleScenePanel.getTallyHandCards?.() ?? []).map((card) => card.unitType);
    c.battleScenePanel.setDeployStatus(applyQaMixedShortfall(qaMode, status, handTypes));
    if (c.ctrl) c.battleScenePanel.setActiveSetMembers?.(c.ctrl.activePlayerTallySetMemberIds);
  }

  public playTurnBanner(faction: Faction): void {
    playTurnBannerOn(this.ctx.deployRuntime, faction);
    // 回合切換音效（PROG-2-9357）：換邊時才有橫幅，音效跟著橫幅走，我方／敵方各一聲
    // 敵方音量改由 sfx-volume.json 的 cue 表決定（PROG-2-11106）；我方維持 0.6
    playBattleAudio(faction === Faction.Player ? BATTLE_AUDIO_CUE.turnPlayerStart : BATTLE_AUDIO_CUE.turnEnemyStart, faction === Faction.Player ? 0.6 : undefined);
  }

  /** 戰功目標（手機版「戰況」用） */
  public featGoals(): BattleStatusGoal[] {
    const general = this.ctx.ctrl?.state.playerGeneral;
    const ratio = general && general.maxHp > 0 ? general.currentHp / general.maxHp : 0;
    return this._feats?.goals(services().battle.getSnapshot().turn, ratio) ?? [];
  }

  /** QA 掛鉤：展開／收起戰功清單（沒有題目時回 false） */
  public qaSetFeatsOpen(open: boolean): boolean {
    return this._feats ? this._feats.qaSetOpen(open) : false;
  }

  /** QA 掛鉤：寫一行戰報 */
  public qaAppendLog(text: string): boolean {
    this.appendLog(text);
    return true;
  }

  public appendLog(raw: string): void {
    // 固定戰報（英靈附體、條件未達、撤退失敗等 shared／runtime 常數）統一換成 i18n 譯文
    const text = fixedLineText(raw);
    if (this.ctx.battleScenePanel) {
      this.ctx.battleScenePanel.appendLog(text);
      return;
    }
    this.ctx.battleLogPanel?.append(text);
  }

  /** 敵方回合「敵軍行動中…」提示（doc_ui_0001 §4.5，PROG-2-1891）：從敵方回合開始顯示到我方回合開始 */
  public showEnemyThinkingPanel(): void {
    this.ctx.deployRuntime?.setEnemyThinkingVisible?.(true);
  }

  public hideEnemyThinkingPanel(): void {
    this.ctx.deployRuntime?.setEnemyThinkingVisible?.(false);
  }

  private _scheduleBattleAudio(cue: BattleAudioCue, delaySec = 0, volume = 1): Promise<void> {
    return new Promise((resolve) => {
      if (delaySec <= 0) {
        playBattleAudio(cue, volume);
        resolve();
        return;
      }

      this.scene.scheduleOnce(() => {
        playBattleAudio(cue, volume);
        resolve();
      }, delaySec);
    });
  }

  /**
   * 小兵出手音（PROG-2-11072）：主將化身依武器；小兵走這次出手的攻擊檔案（兵種專屬音鍵與音量），
   * 連弩等有連發的，首發之後每隔偏移秒數再響一聲。plan 為 null 時退回兵種預設。
   */
  private _scheduleAttackAudio(attackerId: string, troopType: Parameters<typeof resolveBattleUnitAttackSfxKey>[0], plan: AttackPlan | null, delaySec: number): Promise<void> {
    if (!plan || this._generalWeaponSfxOf(attackerId) !== null) return this._scheduleBattleAudio(this._attackSfxKeyOf(attackerId, troopType), delaySec);
    const cue = plan.sfxCue as BattleAudioCue;
    const first = this._scheduleBattleAudio(cue, delaySec, plan.sfxVolume);
    const bursts = plan.volleys.map(offset => this._scheduleBattleAudio(cue, delaySec + offset, plan.sfxVolume * 0.85));
    return Promise.all([first, ...bursts]).then(() => undefined);
  }

  /**
   * 受擊音效＋受擊特效。delaySec 預設沿用 recoilStartDelaySec（舊路徑：等攻擊方撞過來）；
   * PROG-2-9412 命中路徑已經等到命中瞬間才呼叫，傳 0 不再多等。
   */
  private _scheduleBattleUnitHitFeedback(lane: number, depth: number, damageSource?: string, delaySec: number = BATTLE_VISUAL_TIMING.recoilStartDelaySec, hitTier?: HitTier, dotTickSfx?: DotTickSfx | 'none', attackStyle?: string | null, isCritHit = false): Promise<void> {
    const hitAudioKey = resolveBattleUnitHitSfxKey(damageSource);
    // PROG-2-9729：夜襲先機打擊維持雷聲；其餘依輕／重／擋下／致命分層挑變調 clip 與隨機音量
    // PROG-2-9862：回合扣血 tick（dotTickSfx 有值）不走分層受擊音；'none' 代表同回合已響過，整段靜音
    const useLayers = !dotTickSfx && !!hitTier && hitAudioKey === BATTLE_AUDIO_CUE.unitHitCommon;
    // PROG-2-10021：輕擊同一瞬間太多聲就略過（不退回舊 cue）；輪播避免連續兩次同一檔
    const hitThrottled = useLayers && !tryAcquireHitSfx(hitSfxState, hitTier!, Date.now(), battleAudioLayers);
    const picked = useLayers && !hitThrottled ? pickHitSfx(hitTier!, battleAudioLayers, Math.random, hitSfxState, attackStyle) : null;
    const layered = picked && picked.clip ? picked : null;
    // 小兵受擊特效依攻擊風格分組（battle_hit_slash 等）；特效表沒有該鍵時回退 battle_hit_default
    const hitEffectKey = resolveBattleUnitHitEffectKey(damageSource, attackStyle, key => !!services().effect.getEffectDef(key));
    const play = () => {
      // 總 PM 12/15 手感：爆擊或放招命中音量加大（+20%），普通受擊減小（−10%）；倍率在 data/battle-hit-feel.json
      const hitScale = hitVolumeScale(isCritHit || battleUltimateWindow.isActive(juiceNowSec()));
      // PROG-2-11008：奧義時間窗內第一個命中疊一記傷害結算重音（回合扣血 tick 不算）
      if (!dotTickSfx && ultSettleGate.allow(juiceNowSec(), battleUltimateWindow.isActive(juiceNowSec()), getUltSfx().settleMinGapSec)) playUltSfx('settle');
      if (dotTickSfx === 'none') { /* 同回合同單位已響過 DOT tick */ }
      else if (dotTickSfx) playBattleAudio(dotTickSfx.cue, dotTickSfx.volume);
      else if (hitThrottled) { /* 輕擊音節流：略過這一聲 */ }
      else if (layered) playBattleClip(layered.clip, layered.volume * hitScale, hitTier === 'light' ? 'hit' : 'hit-heavy'); // PROG-2-10134：入發聲池，致命／重擊／擋下優先於輕擊與出手
      else playBattleAudio(hitAudioKey, (sfxCueVolume(hitAudioKey) ?? 1.0) * hitScale);
      playBattleFlowEffectAtCell(services().effect, this.ctx.boardRenderer, hitEffectKey, lane, depth, 0.9, 0.12);
    };

    return new Promise((resolve) => {
      if (delaySec <= 0) { play(); resolve(); return; }
      this.scene.scheduleOnce(() => { play(); resolve(); }, delaySec);
    });
  }


  // ── 私有事件處理（對應 BattleScene 原有 on* 方法）─────────────────────────

  /** 推薦戰法三態檢核（關卡設計 §D-3，PROG-2-1763）：寫一行戰場日誌，缺口留給之後回合的軍師 HUD */
  private async _runLoadoutCheck(encounterId: string, tacticIds: string[]): Promise<void> {
    const result = await loadLoadoutCheck(encounterId, tacticIds);
    if (!result || this._loadoutCheckedFor !== encounterId) return;
    this._loadoutGaps = result.gaps;
    this.appendLog(loadoutCheckLogLine(result, hlTranslate));
    this.syncStrategistHud();
  }

  /** 把智謀能量與軍師摘要推到戰場面板（PROG-2-1851），回傳摘要文字 */
  public syncStrategistHud(): string {
    const c = this.ctx;
    const state = c.ctrl?.state;
    if (!state) return '';
    // 軍師 HUD 的參謀官取出征編制（PROG-2-12691）：沒派、取不到或丟錯都當未派（顯示「未派軍師」）
    let sortieStrategist: { name: string; int: number } | null = null;
    try {
      const staff = c.pg ? services().session.getSortieSupportSummary(c.pg.id).strategist : null;
      if (staff) sortieStrategist = { name: battleGeneralDisplayName(staff.id, staff.name, hlTranslate), int: staff.int ?? staff.stats?.int ?? 0 };
    } catch {
      sortieStrategist = null;
    }
    const hudInput = strategistHudInputOf(state, this._loadoutGaps, services().session.intel, hlTranslate, sortieStrategist);
    const view = strategistHudViewOf(hudInput, state.wisdomMeter, hlTranslate);
    c.strategistHud?.setView(view);
    this._syncSupportRow(hudInput.environmentBonus ?? '');
    return view.summaryText;
  }

  /** 載入畫面打開前不放副將開場招：那時還沒訂閱事件、畫面也還蓋著，招式會生效但玩家看不到 */
  private _deputyCastOpen = false;

  /** 戰場畫面打開後呼叫一次：副將第 1 回合要放的奧義與戰法從這裡開始 */
  public openDeputyAutoCast(): void {
    if (this._deputyCastOpen) return;
    this._deputyCastOpen = true;
    this.ctx.ctrl?.runDeputyAutoCast();
  }

  /**
   * 底排輔助將領排（規格 §2.6）：軍師槽放我方主將（戰場沒有獨立軍師，與軍師 HUD 一樣以主將代表），職稱標「主將」，
   * 參謀官、後勤官取出征編制（session 已過濾掉不合規者，與加成實際生效的同一份）。
   */
  private _syncSupportRow(environmentText: string): void {
    const c = this.ctx;
    const row = c.supportRow;
    const pg = c.pg;
    if (!row || !pg) return;
    const support = services().session.getSortieSupportSummary(pg.id);
    const infoOf = (g: { id: string; name: string; rarityTier?: string; str?: number; lea?: number; int?: number; pol?: number; skillId?: string; stats?: { str?: number; lea?: number; int?: number; pol?: number } } | null) => g ? {
      id: g.id, name: g.name, ...(g.rarityTier ? { rarity: String(g.rarityTier) } : {}),
      str: g.str ?? g.stats?.str, lea: g.lea ?? g.stats?.lea, int: g.int ?? g.stats?.int, pol: g.pol ?? g.stats?.pol,
      tactics: quickViewSkillLines(g.skillId ? [g.skillId] : [], false, new Set<string>()),
    } : null;
    const commander = infoOf(pg as unknown as Parameters<typeof infoOf>[0]);
    // 主動技（規格 §8.1／§8.2）：登記各槽戰法槽中標 activeSlot 的招，冷卻資料由戰場控制器唯一管理，這裡只讀
    type SlotsOf = { tacticSlots?: ReadonlyArray<{ tacticId?: string | null }> } | null;
    const slotsOf = (g: unknown): ReadonlyArray<{ tacticId?: string | null }> | undefined => (g as SlotsOf)?.tacticSlots;
    c.ctrl?.configureSupportActiveSkills({
      strategist: commander ? slotsOf(pg) : undefined,
      staff: support.strategist ? slotsOf(support.strategist) : undefined,
      logistics: support.deputy ? slotsOf(support.deputy) : undefined,
    }, row.defaultActiveCooldownTurns, {
      strategist: commander ? { id: pg.id, name: pg.name } : null,
      staff: support.strategist ? { id: support.strategist.id, name: support.strategist.name } : null,
      logistics: support.deputy ? { id: support.deputy.id, name: support.deputy.name } : null,
    });
    c.ctrl?.configureDeputyAutoCast({ staff: support.strategist, logistics: support.deputy });
    if (this._deputyCastOpen) c.ctrl?.runDeputyAutoCast();
    const activeOf = (role: SupportRole) => {
      const info = c.ctrl?.getSupportActiveInfo(role);
      return info ? { cooldown: info.cooldown, activeSkillName: info.name } : {};
    };
    if (!row.onActivate) row.onActivate = (role) => this._onSupportActivate(role);
    this._lastSupportEnv = environmentText;
    row.setSlots({
      strategist: { role: 'strategist', commander: true, general: commander ? { ...commander, buffs: [...this._leadBonusLabels(), ...this._generalBuffLabels('player')] } : null, environmentText, gaps: this._loadoutGaps.map((g) => counterTagLabel(g, hlTranslate)), ...activeOf('strategist') },
      staff: { role: 'staff', general: infoOf(support.strategist), tacticCapBonus: support.strategistBonus.maxTacticBonus, tacticStartBonus: support.strategistBonus.startTacticBonus, ...activeOf('staff') },
      logistics: { role: 'logistics', general: infoOf(support.deputy), foodCapBonus: support.deputyBonus.foodCapBonus, ...activeOf('logistics') },
      reserve: { role: 'reserve' },
    });
  }

  private _lastSupportEnv = '';

  /** 彈卡「發動」鈕：經戰場控制器唯一入口施放；成功寫戰報並收卡，失敗只提示（不扣冷卻）（規格 §8.2） */
  private _onSupportActivate(role: SupportRole): void {
    const c = this.ctx;
    const ctrl = c.ctrl;
    if (!ctrl) return;
    const t = (key: string, ...args: string[]) => services().i18n.t(key, ...args);
    const info = ctrl.getSupportActiveInfo(role);
    const who = this._supportNameOf(role);
    const result = ctrl.activateSupportSkill(role);
    if (result === 'ok') {
      this.appendLog(t('battle.support.activate.log', who, info?.name ?? ''));
      c.supportRow?.closeCard();
    } else if (result === 'failed') {
      c.deployRuntime?.showToast(t('battle.support.activate.failed'));
    } else if (result === 'locked') {
      c.deployRuntime?.showToast(t('battle.support.activate.locked'));
    } else if (result === 'cooling') {
      // 冷卻中：提示剩餘回合數；無剩餘（同回合已用同招）則給通用無法發動文案（PROG-2-11120）
      const remaining = info?.cooldown?.remaining ?? 0;
      c.deployRuntime?.showToast(remaining > 0
        ? t('battle.support.activate.cooling', String(remaining))
        : t('battle.support.activate.locked'));
    }
    this._syncSupportRow(this._lastSupportEnv);
  }

  private _supportNameOf(role: SupportRole): string {
    const pg = this.ctx.pg;
    if (!pg) return '';
    if (role === 'strategist') return pg.name;
    const support = services().session.getSortieSupportSummary(pg.id);
    return (role === 'staff' ? support.strategist?.name : support.deputy?.name) ?? '';
  }

  /** 落石擊破／火燒掠奪入帳：在該格飄金色字（戰法系統 §H-3，PROG-2-1852） */
  private _onStageSalvageGained(event: StageSalvageGainedEvent): void {
    const texts = salvageLootTexts(event.source, salvageGainItems(event.gain)).map(loot => loot.text);
    if (texts.length > 0) this.ctx.unitRenderer?.playLootTexts(event.lane, event.depth, texts);
  }

  private _poolEmptyNoticed = false;


  private _onTurnPhaseChanged(snap: { turn: number; playerFood: number; phase?: TurnPhase }): void {
    const c = this.ctx;
    this._hideTileBuffInfo();
    c.deployRuntime?.updateFood(snap.playerFood);
    // 軍師智謀能量（PROG-2-1577）：回合紀錄附上能量，觸發次數增加時另列一行
    const state = c.ctrl?.state;
    const wisdom = state ? hlTranslate('battle.log.morale_gauge', '，鼓舞 {0}', wisdomMeterValueText(state.wisdomMeter)) : '';
    this.appendLog(hlTranslate('battle.log.turn', '回合更新：第 {0} 回合，糧草 {1}{2}', snap.turn, snap.playerFood, wisdom));
    // 敗因診斷：記下奧義怒氣已滿卻沒放的回合
    const pg = state?.getGeneral(Faction.Player);
    if (pg && pg.maxSp > 0 && pg.currentSp >= pg.maxSp) this._defeatStats.spFullTurns.add(snap.turn);
    if (snap.playerFood <= 0 && !this._foodEmptyLogged) this.appendLog(FOOD_EMPTY_LINE);
    this._foodEmptyLogged = snap.playerFood <= 0;
    // 軍勢見底：第一次發生時跳提示並寫進戰報，玩家才知道是沒兵可派（PROG-2-9334）
    const sortie = c.ctrl?.getSortieState();
    const poolEmpty = !!sortie && isSortiePoolExhausted(sortie);
    if (poolEmpty && !this._poolEmptyNoticed) {
      this.appendLog(SORTIE_POOL_EXHAUSTED_LINE);
      // 換回合當下常同時跳「殘局爆發」等提示；提示元件會排隊依序播，不用自己延後（PROG-2-9341）
      c.deployRuntime?.showToast(fixedLineText(SORTIE_POOL_EXHAUSTED_LINE), 3);
    }
    this._poolEmptyNoticed = poolEmpty;
    if (state && state.wisdomTriggerCount < this._wisdomTriggersLogged) this._wisdomTriggersLogged = 0;
    if (state && state.wisdomTriggerCount > this._wisdomTriggersLogged) {
      this._wisdomTriggersLogged = state.wisdomTriggerCount;
      this.appendLog(hlTranslate('battle.log.morale_surge', `鼓舞滿格，全軍士氣 +${WISDOM_SURGE_MORALE}`, WISDOM_SURGE_MORALE));
      c.strategistHud?.playSurge();
    }
    if (c.encounterId && c.pg && this._loadoutCheckedFor !== c.encounterId) {
      this._loadoutCheckedFor = c.encounterId;
      this._loadoutGaps = [];
      void this._runLoadoutCheck(c.encounterId, c.pg.tacticSlots.map(slot => slot.tacticId));
    }
    // 軍師 HUD 摘要（關卡設計 §D-4，PROG-2-1744）：寫進戰場日誌，內容與上回合相同時略過；畫面同步見 syncStrategistHud
    const strategistLine = this.syncStrategistHud();
    if (strategistLine && strategistLine !== this._lastStrategistLine) this.appendLog(strategistLine);
    this._lastStrategistLine = strategistLine;
    // 若仍在回合推進或單挑面板開啟中，暫時不要顯示我方回合提示或切回 deployHint
    if (!c.isAdvancingTurn && !c.isDuelPanelActive) {
      c.boardRenderer?.setDeployHintFaction(Faction.Player);
      this.playTurnBanner(Faction.Player);
    }
    this.refreshBattleViews();
  }

  /** 部署扣完兵與糧：上方數字當下更新 */
  private _refreshFood(): void {
    const food = services().battle.getSnapshot().playerFood;
    this.ctx.hud?.setFood(food, services().battle.getMaxFood());
    this.ctx.deployRuntime?.updateFood(food);
  }

  private _onUnitDeployed(data: { unitId: string; faction: Faction; type: TroopType; lane: number; unitName?: string }): void {
    const c = this.ctx;
    this._hideTileBuffInfo();
    const side = sideLabelOf(data.faction);
    const unitName = battleUnitLabel(data.type, data.unitName, hlTranslate);
    this.appendLog(hlTranslate('battle.log.deploy', '{0}部署 {1}（路線 {2}）', side, unitName, data.lane + 1));
    this._noteDefeatStatsDeploy(data.faction, data.unitId, data.type, data.lane);
    if (data.faction === Faction.Player) {
      if (!this._deployNextTurnHintShown) {
        this._deployNextTurnHintShown = true;
        this.appendLog(hlTranslate('battle.log.deploy_wait', '剛部署的部隊下回合才行動'));
      }
      c.boardRenderer?.clearDeployHint();
      // 自動代打連續部署時戰報已有紀錄，不再跳橫幅遮戰場；手動部署縮短停留（PROG-2-10045）
      if (!this.autoPlay.active) c.deployRuntime?.showToast(hlTranslate('battle.toast.deployed', '我方已部署 {0}（路線 {1}）', unitName, data.lane + 1), DEPLOY_CONFIRM_TOAST_SEC);
    }
    this.refreshBattleViews();
    const unit = c.ctrl?.state.units.get(data.unitId) ?? null;
    c.unitRenderer?.playDeploy(unit);
    playBattleAudio(BATTLE_AUDIO_CUE.unitDeploy);
  }

  /** 陣亡部隊歸隊（奧義）：排在陣亡演出後面，收掉舊節點再重新出場 */
  private _onUnitRevived(data: { unitId: string; faction: Faction; type: TroopType; lane: number; unitName?: string }): void {
    const c = this.ctx;
    this.appendLog(hlTranslate('battle.log.rally', '{0}{1} 歸隊（路線 {2}）', sideLabelOf(data.faction), battleUnitLabel(data.type, data.unitName, hlTranslate), data.lane + 1));
    this._enqueueCombatVisual(`unit-revive:${data.unitId}`, () => {
      c.unitRenderer?.resetDeadUnitView?.(data.unitId);
      this.refreshBattleViews();
      c.unitRenderer?.playDeploy(c.ctrl?.state.units.get(data.unitId) ?? null);
      playBattleAudio(BATTLE_AUDIO_CUE.unitDeploy);
    });
  }

  /** 虎符劇本句走 i18n（PROG-2-1987） */
  private readonly _tallyTranslate: TallyTranslate = (key, ...args) => services().i18n.t(key, ...args);
  /** 結算明細翻譯（PROG-2-10612）：缺鍵或語系未載入時退回繁中模板 */
  private readonly _lineTranslate: LineTranslate = (key, zhTemplate, ...args) => {
    const text = services().i18n.t(key, ...args.map(String));
    return text && text !== key ? text : fillTemplate(zhTemplate, args);
  };
  private readonly _bannerTranslate: BannerTranslate = (key, zh) => this._lineTranslate(key, zh);

  private _onTallyDeployed(templateId: string): void {
    const spec = tallyLegendDeploySpec(templateId);
    if (spec) this.appendLog(formatTallyLine(spec, this._tallyTranslate));
  }

  private _onUnitDamaged(data: {
    unitId: string; damage: number; hp: number;
    attackerId: string | null; attackerLane: number | null; attackerDepth: number | null;
    defenderLane: number | null; defenderDepth: number | null; attackerFaction: Faction | null;
    damageSource?: string; isCrit?: boolean; shieldAbsorbed?: number;
  }): void {
    const c = this.ctx;
    this._observeSpecialActionHit(data);
    // PROG-2-9437：跳字只顯示真的扣掉的生命，護盾吸收的部分改飄「格擋」並播盾擊聲
    const shieldFb = shieldHitFeedback(data.damage, data.shieldAbsorbed);
    // PROG-2-9862：回合扣血 tick 改用專屬輕音；同單位在節流窗內已響過就靜音（事件同步到達，以到達時刻判定）
    // PROG-2-10760：盾全擋（一滴血都沒扣）時不播燃燒／中毒跳動聲，落到受擊分層的 blocked 音，且不吃節流窗
    const fullyBlocked = shieldFb.blocked && shieldFb.hpLoss <= 0;
    const dotTick = fullyBlocked ? null : resolveBattleDotTickSfx(data.damageSource);
    const dotTickSfx: DotTickSfx | 'none' | undefined = dotTick
      ? (this.dotTickSfxThrottle.shouldPlay(data.unitId, Date.now()) ? dotTick : 'none')
      : undefined;
    const unit = c.ctrl?.state.units.get(data.unitId);
    this.performance.observeUnitDamaged(data.damage, data.attackerFaction, unit?.faction ?? null);
    this._observeHighlightDamage(data, unit?.faction ?? null);
    if (unit) {
      const side = sideLabelOf(unit.faction);
      // 內部傷害來源代號換成中文說明，不認得的不顯示（PROG-2-9375）
      const sourceLabel = battleDamageSourceLabel(data.damageSource, hlTranslate);
      const suffix = sourceLabel ? `（${sourceLabel}）` : '';
      const critLabel = data.isCrit ? hlTranslate('battle.log.crit', '《暴擊》') : '';
      const shieldNote = shieldFb.blocked ? hlTranslate('battle.log.shield_absorb', '（護盾吸收 {0}）', data.damage - shieldFb.hpLoss) : '';
      this.appendLog(hlTranslate('battle.log.unit_damage', '{0}{1} {2}受到 {3} 傷害{4}{5}，剩餘生命 {6}', side, battleUnitLabel(unit.type, unit.name, hlTranslate), critLabel, data.damage, shieldNote, suffix, Math.max(0, data.hp)));
      this._enqueueCombatVisual(`unit-damage:${data.unitId}`, async () => {
        UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] unit-damage start unit=${data.unitId}`);
        const blast = this._ultBlast;
        const isRiverBoundaryDamage = typeof data.damageSource === 'string' && data.damageSource.startsWith('river-current:');
        const attackerUnit = data.attackerId ? c.ctrl?.state.units.get(data.attackerId) ?? null : null;
        // PROG-2-11072：這次出手只規劃一次（大戟士揮刺交替會推進狀態），動畫、特效、命中秒、出手音共用同一份
        const attackPlan: AttackPlan | null = attackerUnit && data.defenderLane !== null && data.defenderDepth !== null && !isRiverBoundaryDamage
          ? planUnitAttack(attackerUnit.id, attackerUnit.type, attackerUnit.tallyTemplateId, unit.type) : null;
        const attackPromise = data.attackerId && data.defenderLane !== null && data.defenderDepth !== null && !isRiverBoundaryDamage
          ? (UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] attacker-lunge attacker=${data.attackerId} target=${data.unitId}`), c.unitRenderer?.playAttackAnimationAsync(data.attackerId, data.defenderLane, data.defenderDepth, attackPlan ?? undefined) ?? Promise.resolve())
          : Promise.resolve();

        // PROG-2-9412：受擊閃白、傷害跳字、受擊音效與暴擊聲等攻擊方「打中」的那一刻才出現（依兵種命中秒數），
        // 揮刀聲維持在出手當下。沒有攻擊動作（河流邊界扣血等）就立刻播。
        const attackPlayed = !!data.attackerId && data.defenderLane !== null && data.defenderDepth !== null && !isRiverBoundaryDamage;
        const impactSec = attackPlayed && attackerUnit ? (attackPlan?.impactSec ?? ATTACK_IMPACT_SEC[attackStyleFor(attackerUnit.type)]) : 0;
        // PROG-2-9729：出手音改在揮動中段響（距命中不超過 maxGapToImpactSec），只動音效排程、不動畫
        ensureAudioLayersConfig();
        const attackSfxDelay = attackPlayed && attackerUnit ? attackSfxDelaySec(impactSec, attackPlan?.style ?? attackStyleFor(attackerUnit.type), battleAudioLayers) : 0;
        const attackAudioPromise = data.attackerId && attackerUnit && !isRiverBoundaryDamage
          ? this._scheduleAttackAudio(data.attackerId, attackerUnit.type, attackPlan, attackSfxDelay)
          : Promise.resolve();
        const heavy = isHeavyHit(shieldFb.hpLoss, unit.getEffectiveMaxHp(), data.isCrit ?? false);
        const impactPromise = (async () => {
          if (impactSec > 0) await new Promise<void>(resolve => this.scene.scheduleOnce(() => resolve(), impactSec));
          const hitPromise = isRiverBoundaryDamage
            ? (UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] boundary-spin unit=${data.unitId}`), c.unitRenderer?.playBoundaryDamageSpinAsync(data.unitId) ?? Promise.resolve())
            : (UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] defender-hit unit=${data.unitId}`), c.unitRenderer?.playHitAnimationAsync(data.unitId, data.attackerId, { heavy: heavy, lethal: data.hp <= 0, crit: data.isCrit === true, blocked: shieldFb.blocked && shieldFb.hpLoss <= 0 }) ?? Promise.resolve());

          const valuePromise = shieldFb.hpLoss > 0
            ? (UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] damage-float unit=${data.unitId} hp=${data.hp}`), c.unitRenderer?.playValueChangeAsync(unit, shieldFb.hpLoss, 'damage', data.isCrit ?? false, heavy || blast, data.damageSource, attackerUnit?.name) ?? Promise.resolve())
            : Promise.resolve();

          const hitLane = data.defenderLane ?? unit.lane;
          const hitDepth = data.defenderDepth ?? unit.depth;
          const lethal = data.hp <= 0;
          const hitTier = resolveHitTier({ damage: shieldFb.hpLoss, maxHp: unit.getEffectiveMaxHp(), isCrit: data.isCrit ?? false, lethal, blocked: shieldFb.blocked, defenderType: unit.type }, battleAudioLayers);
          if (shieldFb.blocked) {
            // 擋下的聲音由受擊分層的 block 層負責（原本另播 shield 再疊 hurt）
            c.unitRenderer?.playBuffConsumeValue(hitLane, hitDepth, blockFloatText('shield', hlTranslate));
          }
          // PROG-2-10134：小兵打出的傷害，輕擊受擊音依攻擊方式（刀劈／槍刺／箭／盾／騎兵）換檔；主將或無攻擊者維持原本輕擊池
          const hitAttackStyle = attackerUnit && !this._generalWeaponSfxOf(data.attackerId ?? '') ? (attackPlan?.style ?? attackStyleFor(attackerUnit.type)) : null;
          const hitFeedbackPromise = this._scheduleBattleUnitHitFeedback(hitLane, hitDepth, data.damageSource, impactSec > 0 ? 0 : undefined, hitTier, dotTickSfx, hitAttackStyle, data.isCrit === true);
          // 暴擊命中額外播 boom（與既有攻擊／受擊音效疊加）
          // 致命暴擊不再疊 boom（已有 hit_lethal＋die）；其餘 boom 與 die 由 playBattleAudio 錯開 80ms
          const critAudioPromise = data.isCrit && shouldPlayCritBoom(lethal, battleAudioLayers)
            ? this._scheduleBattleAudio(BATTLE_AUDIO_CUE.critHit)
            : Promise.resolve();
          await Promise.all([hitPromise, valuePromise, hitFeedbackPromise, critAudioPromise]);
          // 暴擊微頓幀：命中後多停一小段，金色暴擊光與跳字看得清楚（只影響演出節奏）
          // 總 PM 12/15 手感：重擊或爆擊額外頓格 0.06 秒（數值在 data/battle-hit-feel.json）
          const stopSec = (data.isCrit ? BATTLE_VISUAL_TIMING.critHitStopSec : 0) + heavyCritHitStopExtraSec(heavy || data.isCrit === true);
          if (stopSec > 0) await new Promise<void>(resolve => this.scene.scheduleOnce(() => resolve(), stopSec));
        })();

        await Promise.all([attackPromise, impactPromise, attackAudioPromise]);

        if (data.hp > 0) {
          UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] state-commit unit=${data.unitId}`);
          this.refreshBattleViews();
        }
        UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] unit-damage end unit=${data.unitId}`);
      });
    }
  }

  /** generals-index 名稱表（關係事件戰報用）；第一次觸發才載入，失敗時為空表 */
  private _generalNames: Promise<Map<string, string>> | null = null;

  /** 戰場關係事件（PROG-2-1421）：名將契合、義兄弟合攻寫一行戰報；我方主將用戰場名字，其餘查 generals-index */
  /** 殘局判斷器進入殘局（FORM-10）：浮一條 Toast 提示玩家戰況已切換 */
  private _onLastSpurtEntered(data?: { turn: number; reason: 'turn' | 'attrition' }): void {
    if (!data) return;
    this.ctx.deployRuntime?.showToast(services().i18n.t('ui.battle.last_spurt.entered', String(data.turn)), 2.5, { level: 'important' });
  }

  /** 主將體力耗盡（FORM-07）：浮一條 Toast 提示殘局爆發失效 */
  private _onStaminaExhausted(data?: { faction: Faction }): void {
    if (!data) return;
    const key = data.faction === Faction.Player ? 'ui.battle.stamina.exhausted_player' : 'ui.battle.stamina.exhausted_enemy';
    this.ctx.deployRuntime?.showToast(services().i18n.t(key), 2.5);
  }

  private _onRelationEventTriggered(data?: { hit: RelationEventHit }): void {
    if (!data?.hit) return;
    const hit = data.hit;
    if (!this._generalNames) {
      this._generalNames = services().resource.loadJson<unknown>('data/generals-index')
        .then(generalNameMapOf)
        .catch(() => new Map<string, string>());
    }
    void this._generalNames.then((names) => {
      const player = this.ctx.ctrl?.state.getGeneral(Faction.Player);
      const nameOf = (id: string): string | null => (player && player.id === id ? player.name : names.get(id) ?? null);
      const line = relationEventLogLine(hit, nameOf, (key, zh, ...args) => services().i18n.tr(key, zh, ...args));
      this.appendLog(line);
      // 觸發當下浮一條 Toast，玩家不必翻戰報也看得到（與回合開始橫幅同一套 deployRuntime）
      this.ctx.deployRuntime?.showToast(line, 2.5);
    });
  }

  /** 史實合攻觸發（KIN-09 演出）：記一行戰報，助攻方撲向目標 */
  private _onKinComboAttack(data?: { attackerId: string; helperId: string; targetId: string }): void {
    if (!data) return;
    const c = this.ctx;
    const attacker = c.ctrl?.state.units.get(data.attackerId);
    const helper = c.ctrl?.state.units.get(data.helperId);
    const target = c.ctrl?.state.units.get(data.targetId);
    if (!attacker || !helper || !target) return;
    const side = sideLabelOf(helper.faction);
    this.appendLog(hlTranslate('battle.log.combo_assist', '{0}{1} 與{2}史實合攻，追擊{3}', side, battleUnitLabel(helper.type, helper.name, hlTranslate), battleUnitLabel(attacker.type, attacker.name, hlTranslate), battleUnitLabel(target.type, target.name, hlTranslate)));
    this._enqueueCombatVisual(`kin-combo:${data.helperId}`, async () => {
      // 連攜字卡：助攻者頭上浮一句（沿用生死相隨的飄字，不新增美術；只是表現層）
      c.unitRenderer?.playBuffConsumeValue(helper.lane, helper.depth, services().i18n.t('ui.battle.kin_combo.float'));
      await (c.unitRenderer?.playAttackAnimationAsync(data.helperId, target.lane, target.depth) ?? Promise.resolve());
    });
  }

  /** 生死相隨（PROG-2-10204）：記一行戰報，援護者頭上浮「生死相隨！」字（現有飄字機制，不新增美術） */
  private _onKinRescue(data?: { rescuedId: string; helperId: string; rescuedName: string; helperName: string; sharedDamage: number; lane: number; depth: number }): void {
    if (!data) return;
    const c = this.ctx;
    const t = (key: string, ...args: Array<string | number>) => services().i18n.t(key, ...args.map(String));
    this.appendLog(t('ui.battle.kin_rescue.log', data.helperName, data.rescuedName, data.sharedDamage));
    this._enqueueCombatVisual(`kin-rescue:${data.helperId}`, async () => {
      c.unitRenderer?.playBuffConsumeValue(data.lane, data.depth, t('ui.battle.kin_rescue.float'));
    });
  }

  /** 適性命中落空：記一行戰報、攻方照樣撲上去（PROG-2-0080） */
  private _onUnitAttackMissed(data?: { attackerId: string; targetId: string; hitRate: number }): void {
    if (!data) return;
    const c = this.ctx;
    const attacker = c.ctrl?.state.units.get(data.attackerId);
    const target = c.ctrl?.state.units.get(data.targetId);
    if (!attacker || !target) return;
    const side = sideLabelOf(attacker.faction);
    this.appendLog(hlTranslate('battle.log.attack_miss', '{0}{1} 攻擊{2}落空（命中率 {3}%）', side, battleUnitLabel(attacker.type, attacker.name, hlTranslate), battleUnitLabel(target.type, target.name, hlTranslate), Math.round(data.hitRate * 100)));
    this._enqueueCombatVisual(`unit-miss:${data.attackerId}`, async () => {
      c.unitRenderer?.playDodgeAnimation?.(target.id);
      c.unitRenderer?.playMissFloat?.(target);
      playBattleAudio(BATTLE_AUDIO_CUE.unitDodge);
      const missPlan = planUnitAttack(attacker.id, attacker.type, attacker.tallyTemplateId, target.type);
      void this._scheduleAttackAudio(attacker.id, attacker.type, missPlan, 0);
      await (c.unitRenderer?.playAttackAnimationAsync(data.attackerId, target.lane, target.depth, missPlan) ?? Promise.resolve());
    });
  }

  /** 傷害被整個擋下（PROG-2-9437）：攻擊方照樣出手，命中那一刻播盾擊聲、在目標頭上飄「無敵」／「免戰」 */
  private _onUnitDamageBlocked(data?: { unitId: string; attackerId: string | null; damage: number; reason: DamageBlockReason }): void {
    if (!data) return;
    const c = this.ctx;
    const target = c.ctrl?.state.units.get(data.unitId);
    if (!target) return;
    const attacker = data.attackerId ? c.ctrl?.state.units.get(data.attackerId) ?? null : null;
    const side = sideLabelOf(target.faction);
    this.appendLog(hlTranslate('battle.log.blocked', '{0}{1} {2}，擋下 {3} 傷害', side, battleUnitLabel(target.type, target.name, hlTranslate), blockFloatText(data.reason, hlTranslate), data.damage));
    this._enqueueCombatVisual(`unit-blocked:${data.unitId}`, async () => {
      const blockedPlan = attacker ? planUnitAttack(attacker.id, attacker.type, attacker.tallyTemplateId, target.type) : null;
      const impactSec = attacker ? (blockedPlan?.impactSec ?? ATTACK_IMPACT_SEC[attackStyleFor(attacker.type)]) : 0;
      const attackPromise = attacker
        ? (void this._scheduleAttackAudio(attacker.id, attacker.type, blockedPlan, 0), c.unitRenderer?.playAttackAnimationAsync(attacker.id, target.lane, target.depth, blockedPlan ?? undefined) ?? Promise.resolve())
        : Promise.resolve();
      const impactPromise = (async () => {
        if (impactSec > 0) await new Promise<void>(resolve => this.scene.scheduleOnce(() => resolve(), impactSec));
        const live = c.ctrl?.state.units.get(data.unitId);
        if (!live || live.isDead()) return;
        playBattleAudio(BATTLE_AUDIO_CUE.shieldBlock);
        c.unitRenderer?.playBuffConsumeValue(live.lane, live.depth, blockFloatText(data.reason, hlTranslate));
      })();
      await Promise.all([attackPromise, impactPromise]);
    });
  }

  private _onUnitHealed(data: { unitId: string; amount: number; hp: number; teamRecover?: boolean }): void {
    const c = this.ctx;
    const unit = c.ctrl?.state.units.get(data.unitId);
    this.performance.observeHealed(data.amount, unit?.faction ?? null);
    if (unit && !data.teamRecover) {
      const side = sideLabelOf(unit.faction);
      this.appendLog(hlTranslate('battle.log.heal', '{0}{1} 回復 {2}，目前 HP {3}', side, battleUnitLabel(unit.type, unit.name, hlTranslate), data.amount, Math.max(0, data.hp)));
    }
    // PROG-2-9731：治療三步依序——治療光 → 綠字（＋治療聲）→ 血條增加。
    // 以前事件一到就同時跳字、播聲、刷新血條，比蓄力中的出招還早 0.4 秒；現在排進戰鬥動畫佇列，
    // 出招特效之後才開始。每個目標只佔佇列 queueStaggerSec，多目標治療的三步互相重疊、不會拖長回合。
    c.unitRenderer?.holdHealHp?.(data.unitId, Math.max(0, data.hp - data.amount));
    this._enqueueCombatVisual(`unit-heal:${data.unitId}`, () => {
      const cfg = getBattleUiFeedback().heal;
      const plan = planHealSteps(cfg);
      const live = c.ctrl?.state.units.get(data.unitId);
      c.unitRenderer?.releaseNameplateFade?.(); // 血條在名牌上，治療時先讓名牌回來
      if (live) c.unitRenderer?.playHealLight?.(live.id);
      if (live) c.unitRenderer?.playHealRing?.(live.lane, live.depth); // PROG-2-11720：治療綠環
      this.scene.scheduleOnce(() => {
        const u = c.ctrl?.state.units.get(data.unitId);
        if (u) c.unitRenderer?.playHealFloat?.(u, data.amount);
        playBattleAudio(BATTLE_AUDIO_CUE.unitHeal);
      }, plan.floatAtSec);
      this.scene.scheduleOnce(() => { c.unitRenderer?.releaseHealHp?.(data.unitId); this.refreshBattleViews(); }, plan.hpBarAtSec);
      return new Promise<void>((resolve) => this.scene.scheduleOnce(() => resolve(), cfg.queueStaggerSec));
    });
  }

  private _onUnitMoved(data: {
    unitId: string; lane: number; depth: number; fromLane: number; fromDepth: number;
    swapWithUnitId?: string; swapDuration?: number; isSwapPassenger?: boolean;
    swapPartnerId?: string; swapPassengerFromLane?: number; swapPassengerFromDepth?: number;
    swapPassengerToLane?: number; swapPassengerToDepth?: number;
    forcedMove?: boolean; forcedMoveReason?: string;
  }): void {
    const c = this.ctx;
    const unit = c.ctrl?.state.units.get(data.unitId);
    if (unit) {
      const side = sideLabelOf(unit.faction);
      if (data.swapWithUnitId) {
        this.appendLog(hlTranslate('battle.log.swap_advance', '{0}{1} 與友軍換位後推進到 {2}', side, battleUnitLabel(unit.type, unit.name, hlTranslate), battleCellLabel(data.lane, data.depth, hlTranslate)));
        c.unitRenderer?.playSwapAdvanceAnimation(unit, data.swapWithUnitId, data.fromLane, data.fromDepth, data.swapDuration ?? BATTLE_VISUAL_TIMING.swapAdvanceMinSec,
          data.swapPassengerFromLane, data.swapPassengerFromDepth, data.swapPassengerToLane, data.swapPassengerToDepth);
      } else if (data.forcedMove) {
        this.appendLog(hlTranslate('battle.log.forced_move', '{0}{1} 受地格影響位移到 {2}', side, battleUnitLabel(unit.type, unit.name, hlTranslate), battleCellLabel(data.lane, data.depth, hlTranslate)));
        if (data.forcedMoveReason === SKILL_PUSH_REASON && c.unitRenderer?.holdPush) {
          // 逼退事件比放招事件早到；排進佇列，演出卡插到最前面，才會先出招再逼退
          c.unitRenderer.holdPush(unit, data.fromLane, data.fromDepth, data.forcedMoveReason);
          this._enqueueCombatVisual('skill-push', () => this._playHeldPushes());
        } else {
          c.unitRenderer?.animateMove(unit, data.fromLane, data.fromDepth, data.forcedMoveReason);
          playBattleFlowEffectAtCell(services().effect, c.boardRenderer, BATTLE_FLOW_FX.forcedMove, data.lane, data.depth, 0.95, 0.1);
        }
      } else if (!data.isSwapPassenger) {
        this.appendLog(hlTranslate('battle.log.advance', '{0}{1} 前進到 {2}', side, battleUnitLabel(unit.type, unit.name, hlTranslate), battleCellLabel(data.lane, data.depth, hlTranslate)));
        c.unitRenderer?.animateMove(unit, data.fromLane, data.fromDepth, data.forcedMoveReason);
      }
      this._showTerrainFeedback(unit.id, unit.faction, data);
    }
    this.refreshBattleViews();
  }

  /** 一次施放逼退多隊時每隊各排一筆；第一筆全部播完，其餘直接略過 */
  private async _playHeldPushes(): Promise<void> {
    const c = this.ctx;
    const cells = c.unitRenderer?.releaseHeldPushes() ?? [];
    if (cells.length === 0) return;
    for (const cell of cells) playBattleFlowEffectAtCell(services().effect, c.boardRenderer, BATTLE_FLOW_FX.forcedMove, cell.lane, cell.depth, 0.95, 0.1);
    await c.unitRenderer?.waitForMovementIdle?.(BATTLE_VISUAL_TIMING.movementIdleMaxWaitMs);
  }

  /**
   * 部隊踏上所屬主將適性 S、A 或 D 的地形時飄字（戰場適性 §E-10，PROG-2-1850）。
   * PROG-2-10803：敵方部隊也依敵方主將適性判斷。PROG-2-10839：敵方改為名牌旁小標（只 S、D），不再飄字；我方維持飄字，同一部隊同一地形每場一次。
   */
  private _showTerrainFeedback(unitId: string, faction: Faction, data: { lane: number; depth: number; fromLane: number; fromDepth: number }): void {
    const c = this.ctx;
    const state = c.ctrl?.state;
    const from = state?.getCell(data.fromLane, data.fromDepth)?.terrain;
    const to = state?.getCell(data.lane, data.depth)?.terrain;
    if (!state || !from || !to) return;
    const grade = terrainGradeOf(battleAptitudeProfileOf(state.getGeneral(faction)), to);
    // 敵方（PROG-2-10839）：不飄字，改在名牌旁顯示極強／極差小標；站在其他地形就收起來
    if (faction === Faction.Enemy) {
      c.unitRenderer?.setTerrainAptitudeTag(unitId, terrainTagGradeOf(grade));
      return;
    }
    const text = this.terrainFeedback.onMoved(unitId, from, to, grade, terrainLabelText(TERRAIN_LABEL[to]), aptitudeGradeText);
    if (text) c.unitRenderer?.playBuffConsumeValue(data.lane, data.depth, text);
  }

  private _onUnitDied(data: { unitId: string; name?: string; lane: number; depth: number; faction: Faction; type: TroopType }): void {
    if (this.duelCapture) { this.duelCapture.deaths.push(data); return; }
    const c = this.ctx;
    this.performance.observeUnitDied(data.faction);
    // 陣亡時單位可能已從狀態移除，名稱優先取事件帶來的
    const side = sideLabelOf(data.faction);
    const deadName = battleUnitLabel(data.type, data.name ?? c.ctrl?.state.units.get(data.unitId)?.name ?? data.unitId, hlTranslate);
    this.appendLog(hlTranslate('battle.log.death', '{0}{1} 陣亡', side, deadName));
    c.unitRenderer?.markDyingUnit?.(data.unitId);
    this._enqueueCombatVisual(`unit-death:${data.unitId}`, async () => {
      UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] death start unit=${data.unitId}`);
      playBattleAudio(BATTLE_AUDIO_CUE.unitDie);
      playBattleFlowEffectAtCell(services().effect, c.boardRenderer, BATTLE_FLOW_FX.deathBurst, data.lane, data.depth, 1.0, 0.16);
      playBattleFlowEffectAtCell(services().effect, c.boardRenderer, BATTLE_FLOW_FX.deathSmoke, data.lane, data.depth, 1.8, 0.05);
      const extraBlock = deathExtraBlockOf(data.unitId);
      if (extraBlock) playBattleFlowEffectAtCell(services().effect, c.boardRenderer, extraBlock, data.lane, data.depth, 1.0, DEATH_GENERAL_EXTRA_YOFFSET);
      await c.unitRenderer?.playDeathAsync(data.unitId);
      const killerFaction = data.faction === Faction.Player ? Faction.Enemy : Faction.Player;
      const isPlayerKiller = killerFaction === Faction.Player;
      const targetSpNode = isPlayerKiller ? c.hud?.playerSpBarNode ?? null : c.hud?.enemySpBarNode ?? null;
      c.unitRenderer?.playSpGainAnimation(data.lane, data.depth, SP_PER_KILL, isPlayerKiller, targetSpNode);
      this.refreshBattleViews();
      UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] death end unit=${data.unitId}`);
    });
  }

  /** 攻擊方是主將化身時回傳其武器（刀／槍／劍／弓／法術）；小兵或未知回 null */
  private _generalWeaponSfxOf(attackerId: string | null | undefined): string | null {
    const ctrl = this.ctx.ctrl;
    const state = ctrl?.state;
    if (!attackerId || !state) return null;
    const faction = attackerId === ctrl?.playerGeneralUnitId ? Faction.Player : attackerId === ctrl?.enemyGeneralUnitId ? Faction.Enemy : null;
    if (faction === null) return null;
    const g = state.getGeneral(faction);
    const weapon = faction === Faction.Player && g ? playerShownWeapon(g.id)?.weapon : null;
    return g ? generalWeaponOf({ id: g.id, role: g.role ?? undefined, troopAptitude: g.troopAptitude, ...(weapon ? { weapon } : {}) }) : null;
  }

  /** 攻擊音效鍵：主將化身依武器選，小兵依兵種選 */
  private _attackSfxKeyOf(attackerId: string, troopType: Parameters<typeof resolveBattleUnitAttackSfxKey>[0]): ReturnType<typeof resolveBattleUnitAttackSfxKey> {
    const weapon = this._generalWeaponSfxOf(attackerId);
    return weapon !== null ? resolveBattleGeneralAttackSfxKey(weapon) : resolveBattleUnitAttackSfxKey(troopType);
  }

  private _onGeneralDamaged(data: { faction: Faction; hp: number; damage?: number; attackerId?: string | null; isCrit?: boolean; wasDodged?: boolean; damageSource?: string }): void {
    if (this.duelCapture) { this.duelCapture.hits.push(data); return; }
    const c = this.ctx;
    const target = generalSideLabelOf(data.faction);
    const maxHp = c.ctrl?.state.getGeneral(data.faction)?.maxHp ?? 0;
    if (!data.wasDodged) this.performance.observeGeneralDamaged(data.damage ?? 0, data.faction);
    this.specialActions.observeGeneralHp({ faction: data.faction, hp: data.hp, maxHp });
    if (data.wasDodged) {
      this.appendLog(hlTranslate('battle.log.general_dodge', '{0} 閃躲攻擊！', target));
      this._enqueueCombatVisual(`general-dodge:${data.faction}`, async () => {
        c.unitRenderer?.playGeneralDodge?.(data.faction);
        c.unitRenderer?.playGeneralMissFloat?.(data.faction);
        // 主將閃避也要有閃避音（小兵落空已有，這裡原本是無聲）
        playBattleAudio(BATTLE_AUDIO_CUE.unitDodge);
        UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] general-dodge start faction=${data.faction}`);
        // 閃避：只借 recoil 的等待節奏，不閃白、不抖
        await c.unitRenderer?.playGeneralHitAnimationAsync(data.faction, data.attackerId || null, { silent: true });
        UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] hud-commit faction=${data.faction} hp=${data.hp}`);
        services().event.emit(EVENT_NAMES.GeneralDamagedVisualCommitted, {
          faction: data.faction,
          hp: data.hp,
          maxHp,
        });
        this.refreshBattleViews();
        UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] general-dodge end faction=${data.faction}`);
      });
      return;
    }
    const critLabel = data.isCrit ? hlTranslate('battle.log.crit_general', '《暴擊》 ') : '';
    this.appendLog(hlTranslate('battle.log.general_damage', '{0} {1}受到攻擊，剩餘生命 {2}', target, critLabel, Math.max(0, data.hp)));
    this._enqueueCombatVisual(`general-damage:${data.faction}`, async () => {
      UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] general-damage start faction=${data.faction}`);
      // 血量歸零由 UnitRenderer 改播陣亡
      if (data.hp > 0) c.unitRenderer?.playGeneralKnockback(data.faction);
      const attackerUnit = data.attackerId ? c.ctrl?.state.units.get(data.attackerId) ?? null : null;
      const attackPromise = data.attackerId
        ? (UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] attacker-lunge-general attacker=${data.attackerId} targetFaction=${data.faction}`), c.unitRenderer?.playAttackGeneralAnimationAsync(data.attackerId, data.faction) ?? Promise.resolve())
        : Promise.resolve();
      const hitPromise = (UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] general-hit faction=${data.faction}`), c.unitRenderer?.playGeneralHitAnimationAsync(data.faction, data.attackerId || null, { heavy: isHeavyHit(data.damage ?? 0, maxHp, data.isCrit ?? false), lethal: data.hp <= 0, crit: data.isCrit === true }) ?? Promise.resolve());
      const valuePromise = data.damage && data.damage > 0
        ? (UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] general-damage-float faction=${data.faction} hp=${data.hp}`), c.unitRenderer?.playGeneralValueChangeAsync(data.faction, data.damage, data.isCrit ?? false, isHeavyHit(data.damage ?? 0, maxHp, data.isCrit ?? false), data.damageSource) ?? Promise.resolve())
        : Promise.resolve();

      const attackAudioPromise = data.attackerId && attackerUnit
        ? this._scheduleBattleAudio(resolveBattleGeneralAttackSfxKey(this._generalWeaponSfxOf(data.attackerId)))
        : Promise.resolve();
      const hitAudioPromise = this._scheduleBattleAudio(resolveBattleGeneralHitSfxKey(), BATTLE_VISUAL_TIMING.recoilStartDelaySec);
      // 主將受擊特效：照單位受擊的 battle_hit_default，位置用主將化身單位所在格
      const generalAvatarId = data.faction === Faction.Player ? c.ctrl?.playerGeneralUnitId : c.ctrl?.enemyGeneralUnitId;
      const generalAvatar = generalAvatarId ? c.ctrl?.state.units.get(generalAvatarId) ?? null : null;
      if (generalAvatar) {
        playBattleFlowEffectAtCell(services().effect, c.boardRenderer, BATTLE_FLOW_FX.hitDefault, generalAvatar.lane, generalAvatar.depth, 0.9, 0.12);
      }

      await Promise.all([attackPromise, hitPromise, valuePromise, attackAudioPromise, hitAudioPromise]);
      UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] hud-commit faction=${data.faction} hp=${data.hp}`);
      services().event.emit(EVENT_NAMES.GeneralDamagedVisualCommitted, {
        faction: data.faction,
        hp: data.hp,
        maxHp,
      });
      this.refreshBattleViews();
      UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] general-damage end faction=${data.faction}`);
    });
  }

  /** 火計／水計格子 hook（PROG-2-9960）：在命中格播 vfx-block 組合；計數供探針驗證出現次數 */
  private _onTacticGridVfx(data: { kind: TacticGridHookKind; lane: number; depth: number }): void {
    const blocks = TACTIC_GRID_VFX_BLOCKS[data.kind];
    if (!blocks) return;
    tacticGridVfxStats[data.kind] += 1;
    for (const blockId of blocks) {
      playBattleFlowEffectAtCell(services().effect, this.ctx.boardRenderer, blockId, data.lane, data.depth, 1.0, 0.08);
    }
  }

  /** 戰報重點：我方打出的傷害記給攻擊單位；技能傷害（無攻擊者）等技能事件再歸戶 */
  private _observeHighlightDamage(data: { damage: number; attackerId: string | null; attackerFaction: Faction | null }, targetFaction: Faction | null): void {
    if (data.attackerFaction !== Faction.Player || targetFaction === Faction.Player) return;
    const attacker = data.attackerId ? this.ctx.ctrl?.state.units.get(data.attackerId) : undefined;
    const name = attacker ? attacker.name : null;
    this.highlights.observePlayerDamage(data.damage, attacker ? data.attackerId : null, name);
  }

  /** 戰法分組特效命中格（PROG-2-10138）：先記下，等蓄力結束的 _presentGeneralSkillUsed 取走才播（只留最新一筆） */
  private _onTacticHitVfx(data: { skillId: string; group: TacticVfxGroup; cells: { lane: number; depth: number }[] }): void {
    setPendingTacticHit({ skillId: data.skillId, group: data.group, cells: data.cells });
  }

  /** 奧義附加效果的提示演出：伏兵先殺出再跳傷害、增援受限與被擋下的那幾路（只管畫面，不影響結算） */
  private _onOugiNotice(data: { kind: 'ambush' | 'reinforce-limit' | 'reinforce-blocked'; faction: Faction; cells: { lane: number; depth: number }[]; turns?: number }): void {
    const attacker = data.faction === Faction.Player ? Faction.Enemy : Faction.Player;
    this._enqueueCombatVisual(`ougi-notice:${data.kind}`, async () => {
      const view = this.ctx.unitRenderer;
      if (data.kind === 'reinforce-limit') {
        const text = data.faction === Faction.Enemy
          ? hlTranslate('battle.ougi.reinforce_limit_enemy', '敵軍增援受限：{0} 回合內每回合最多 1 隊', data.turns ?? 1)
          : hlTranslate('battle.ougi.reinforce_limit_player', '我軍出兵受限：{0} 回合內每回合最多 1 隊', data.turns ?? 1);
        this.ctx.deployRuntime?.showToast(text, 2.5, { level: 'important' });
        this.appendLog(text);
        return;
      }
      const ambush = data.kind === 'ambush';
      view?.playTacticHit(ambush ? 'fire' : 'stun', attacker, data.cells);
      const text = ambush ? hlTranslate('battle.ougi.ambush', '伏兵！') : hlTranslate('battle.ougi.reinforce_blocked', '增援受阻');
      for (const cell of data.cells) view?.playBuffConsumeValue(cell.lane, cell.depth, text);
      if (!ambush) return;
      await this._playUltReleaseBeat();
      await new Promise<void>(resolve => this.scene.scheduleOnce(() => resolve(), 0.35));
    });
  }

  private _onGeneralSkillUsed(data: { faction: Faction; skillId?: string; skillName?: string; sourceType?: SkillSourceType; generalName?: string; ultimateId?: string | null; casterGeneralId?: string; castBatchId?: number }): void {
    this._hideTileBuffInfo();
    if (data.faction === Faction.Player) {
      const skillId = data.skillId ?? data.skillName;
      this.highlights.observePlayerSkill(skillId ? this._castNameOf(skillId, data.ultimateId) : '');
    }
    if (data.faction === Faction.Player && data.sourceType === SkillSourceType.Ultimate) this._defeatStats.ultimates += 1;
    // 奧義：先播武將的漫畫分鏡 cut-in（戰場暫停；沒有專屬分鏡圖的武將播「暫代圖 待替換」），播完（或玩家點擊跳過）才接奧義特效。
    // 走戰鬥動畫佇列並插隊到最前：回合推進會等佇列清空，敵方奧義也走同一條（PROG-2-9352）
    if (data.sourceType === SkillSourceType.Ultimate) {
      const combo = takePendingComboUltimate(); // 組合奧義：全屏演出 ≤1.4 秒（PROG-2-11957）；不論有沒有播 cut-in 都取走，避免殘留
      const general = data.faction === Faction.Player ? this.ctx.pg : this.ctx.eg;
      const generalId = ultimateCutinGeneralId(data.casterGeneralId, general?.id);
      const hud = this.ctx.hud;
      if (hud?.node?.isValid && this.ultCutin.mayPlay(generalId)) {
        const parent = hud.node.parent?.isValid ? hud.node.parent : hud.node;
        const skillId = data.skillId ?? data.skillName;
        const skillName = skillId ? this._castNameOf(skillId, data.ultimateId) : undefined;
        this.ctx.isUltCutinActive = true;
        this._enqueueCombatVisual(`ult-cutin:${generalId}`, async () => {
          // 特寫到落地震波之間藏起整排介面，震波結束後淡回；中途丟錯也一定還原
          // 奧義前搖凍結其他單位（UltFreezeGate）：只奧義、開關關時名單為空，行為與原本相同
          const unitIds: string[] = this.ctx.ctrl ? Array.from(this.ctx.ctrl.state.units.keys()) : [];
          const frozen = frozenUnitIds(unitIds, generalId ?? '', 'ultimate');
          if (frozen.length > 0) this.ctx.unitRenderer?.setUltFreezeIds(frozen);
          try {
            this.ctx.unitRenderer?.clearCastWords?.();
            // 直拿鏡頭趁特寫壓暗時先移到落點那一側；橫拿沒掛鏡頭，不受影響
            const landing = this._ultLandingSide(data.faction, skillId);
            focusBoardCell(Math.floor(GAME_CONFIG.GRID_LANES / 2), landing === Faction.Player ? 0 : GAME_CONFIG.GRID_DEPTH - 1);
            const outcome = await this.ultCutin.play(generalId, parent, { generalName: data.generalName ?? general?.name, skillName, ultId: data.ultimateId ?? null, combo });
            // 玩家點掉特寫就直接看傷害，不再播落地
            if (outcome === 'played') await this._playUltLanding(parent, data.faction, skillId);
          } finally {
            // 連放時後面還排著特寫就不放旗標：放掉的話回合流程會在下一張特寫播放中往下推進
            this.ctx.isUltCutinActive = this.ctx.combatVisualQueue.some((t) => t.label.startsWith('ult-cutin:'));
            if (frozen.length > 0) this.ctx.unitRenderer?.setUltFreezeIds([]);
          }
          // cut-in 結束的第一幀：出手頓幀＋全場微震＋白閃，頓完才放傷害飄字（只延後畫面演出，不影響結算）
          await this._playUltReleaseBeat();
          this._presentGeneralSkillUsed(data);
          await this._playUltBurstHits(data.faction, skillId);
        }, true, data.castBatchId);
        this._enqueueEnemyUltTelegraph(data);
        return;
      }
    }
    this._castGeneralSkill(data);
    this._enqueueEnemyUltTelegraph(data);
  }

  /**
   * 敵方奧義預告圈（戰場 UX 第 3 項）：敵方放奧義前在敵將 HUD 旁播一次紅色預告圈，約 0.5 秒。
   * 排在最前面（front），所以播在這次施放的分鏡或出招之前；只是表現層，不改奧義結算。
   * 呼叫時機：cut-in 或一般出招已排入佇列之後呼叫，預告才會排在它們前面。
   */
  private _enqueueEnemyUltTelegraph(data: { faction: Faction; sourceType?: SkillSourceType }): void {
    if (data.faction !== Faction.Enemy || data.sourceType !== SkillSourceType.Ultimate) return;
    const hud = this.ctx.hud;
    const hudNode = hud?.node;
    if (!hudNode?.isValid) return;
    const parent = hudNode.parent?.isValid ? hudNode.parent : hudNode;
    const reduceMotion = loadReduceMotionPref();
    // 對準施放的敵將在棋盤上的單位位置（取不到才用棋盤右上比例）；位置在播放當下才取，視窗縮放後仍準
    this._enqueueCombatVisual('enemy-ult-telegraph', () => this.enemyUltTelegraph.play(
      parent, reduceMotion, this.ctx.unitRenderer?.getGeneralUiWorldPosition?.(Faction.Enemy) ?? null), true);
  }

  /**
   * PROG-2-9410：沒有漫畫分鏡的放招（戰法、沒有分鏡圖的奧義）先蓄力 0.4 秒再出招。
   * 事件到這裡時，同一次施放的命中與傷害演出已經在戰鬥動畫佇列裡了，所以蓄力也插到佇列最前面，
   * 命中與跳字才會等出招特效之後才播（和奧義分鏡同一個做法）。招式名橫幅在蓄力開始時出現。
   * SSR／UR 戰法已有立繪閃現帶招式名，不再疊橫幅。
   */
  private _castGeneralSkill(data: { faction: Faction; skillId?: string; skillName?: string; sourceType?: SkillSourceType; generalName?: string; ultimateId?: string | null; castBatchId?: number }): void {
    const skillId = data.skillId ?? data.skillName ?? null;
    if (!skillId) { this._presentGeneralSkillUsed(data); return; }
    const side = data.faction === Faction.Player ? 'player' : 'enemy';
    const plan = planSkillCast({ ultCutin: false, tacticFlash: !!tacticFlashOf(skillId, side) });
    const caster = data.faction === Faction.Player ? this.ctx.pg : this.ctx.eg;
    this._enqueueCombatVisual(`skill-cast:${skillId}`, async () => {
      // 前面標「戰法」或「奧義」：奧義放完常接著放名字相近的戰法，不標會以為招名顯示錯
      if (plan.banner) {
        this.skillBanner.push({ side, caster: data.generalName ?? caster?.name ?? '', names: [`${battleSkillSourceLabel(data.sourceType)}・${this._castNameOf(skillId, data.ultimateId)}`] });
      }
      if (plan.chargeSec > 0) {
        // PROG-2-9438：蓄力有聲（漸強），出手有重音；奧義走立繪分鏡另有音效，不經過這裡
        playBattleAudio(SKILL_CAST_SFX.charge.cue, SKILL_CAST_SFX.charge.volume);
        this.ctx.unitRenderer?.playGeneralCharge(data.faction, plan.chargeSec);
        // PROG-2-10317：蓄力光環收束（單體／範圍／輔助各有外觀），時間與蓄力同長
        // 純表現層：渲染器沒有這個方法（舊版／測試替身）就略過，不能擋住後面的蓄力音效與出手時序
        // 總 PM 12/15：蓄力光只在出招前最後 gatherLightSec（0.15）秒亮起，總蓄力時間不變
        const gatherWin = castGatherWindow(plan.chargeSec);
        const gatherProfile = this._castProfileOf(skillId);
        if (gatherWin.delaySec > 0) {
          this.scene.scheduleOnce(() => { this.ctx.unitRenderer?.playCastGather?.(data.faction, gatherWin.durSec, gatherProfile); }, gatherWin.delaySec);
        } else this.ctx.unitRenderer?.playCastGather?.(data.faction, gatherWin.durSec, gatherProfile);
        // PROG-2-10138：戰法依效果分組的前搖（施放者身上匯聚），時間與蓄力同長，不增加總時長
        const fxGroup = data.sourceType === SkillSourceType.Ultimate ? null : tacticVfxGroupOf(skillId);
        if (fxGroup) this.ctx.unitRenderer?.playTacticWindup(fxGroup, data.faction, plan.chargeSec);
        await new Promise<void>(resolve => this.scene.scheduleOnce(() => resolve(), plan.chargeSec));
        playBattleAudio(SKILL_CAST_SFX.release.cue, SKILL_CAST_SFX.release.volume);
      }
      this._presentGeneralSkillUsed(data);
    }, true, data.castBatchId);
  }

  /** 奧義落在哪一邊：輔助類落自己，其餘落對方 */
  private _ultLandingSide(caster: Faction, skillId: string | undefined): Faction {
    if (skillId && this._castProfileOf(skillId) === 'support') return caster;
    return caster === Faction.Player ? Faction.Enemy : Faction.Player;
  }

  /** 奧義落地：攻擊類落在對方主將腳下，輔助類落在自己這邊 */
  private async _playUltLanding(parent: Node, caster: Faction, skillId: string | undefined): Promise<void> {
    const side = this._ultLandingSide(caster, skillId);
    const at = this.ctx.unitRenderer?.getGeneralUiWorldPosition?.(side) ?? null;
    if (at && parent.isValid) await this.ultLanding.play(parent, at, loadReduceMotionPref());
  }

  /** 奧義 cut-in 結束後的出手頓幀：頻率與震動、白閃參數由 battle-juice.json 的 cast.ultRelease 決定（UltReleaseBeat）。 */
  private async _playUltReleaseBeat(): Promise<void> {
    const beat = planUltReleaseBeat(getBattleJuice(), loadReduceMotionPref());
    this.ctx.unitRenderer?.playUltReleaseBeat(beat);
    if (beat.hitStopSec > 0) await new Promise<void>(resolve => this.scene.scheduleOnce(() => resolve(), beat.hitStopSec));
  }

  /**
   * 奧義命中爆發：緊接著的命中任務一次取出、不同目標同時播（敵軍一起被震飛、傷害數字一起跳）。
   * 只改演出順序；輔助類沒有傷害時不動佇列。
   */
  private async _playUltBurstHits(caster: Faction, skillId: string | undefined): Promise<void> {
    const c = this.ctx;
    const hostile = this._ultLandingSide(caster, skillId) !== caster;
    const plan = planUltBurst(c.combatVisualQueue.map((t) => t.label), hostile);
    if (!plan.count) return;
    const tasks = c.combatVisualQueue.splice(0, plan.count);
    this._ultBlast = true;
    try {
      c.unitRenderer?.playUltImpact?.();
      const blasts = plan.units
        .filter((id) => c.ctrl?.state.units.get(id)?.faction !== caster)
        .map((id) => c.unitRenderer?.playUltBlast?.(id) ?? Promise.resolve());
      await Promise.all([...blasts, ...plan.groups.map(async (group) => { for (const i of group) await this._runCombatVisualTask(tasks[i]); })]);
    } finally {
      this._ultBlast = false;
    }
  }

  /** 放招時顯示的招名：奧義用奧義名（多個奧義會共用同一個戰法殼），戰法用戰法名 */
  private _castNameOf(skillId: string, ultimateId?: string | null): string {
    const ultName = ultimateId ? findUltimateDamageDef(ultimateId)?.name : undefined;
    return ultimateId && ultName ? ultimateDisplayName(ultimateId, ultName, hlTranslate) : getBattleSkillPresentation(skillId).name;
  }

  /** 招式 → 放招演出類型（單體／範圍／輔助）；查不到戰法資料時當單體。 */
  private _castProfileOf(skillId: string): ReturnType<typeof castProfileOf> {
    const p = resolveBattleSkillProfile(skillId);
    return castProfileOf(p?.targetMode, p?.effectKind);
  }

  /**
   * 僅供 ?qaBattle=1 掛鉤（PROG-2-11842）：以指定武將代號播奧義表現（放招姿勢、爆發、奧義特效），不動 SP／血量／回合。
   * effectKey 缺省時照正式規則依武將代號挑 battle_ult_<代號>，沒有專屬就用通用奧義特效。回傳實際播的特效鍵。
   */
  public qaPlayUltimate(generalId: string, faction: Faction, effectKey?: string): string | null {
    const c = this.ctx;
    const key = effectKey ?? resolveBattleGeneralSkillEffectKey(SkillSourceType.Ultimate, [generalId], k => !!services().effect.getEffectDef(k));
    c.unitRenderer?.playGeneralAttackPose(faction);
    c.unitRenderer?.playCastRelease?.({ faction, profile: this._castProfileOf(''), ultimate: true, skillName: generalId });
    playBattleGeneralSkillEffect(services().effect, c.boardRenderer, c.unitRenderer?.getGeneralSidelineWorldPosition(faction) ?? null, key, 1.35);
    return key;
  }

  /**
   * 僅供 ?qaBattle=1 掛鉤（PROG-2-11842）：讓指定單位以指定攻擊風格受擊（受擊動作＋命中特效＋受擊音），不扣血。
   * style 為 generic 時走預設命中特效。找不到單位回 false。
   */
  public qaPlayUnitHit(unitId: string, style: string): boolean {
    const unit = this.ctx.ctrl?.state.units.get(unitId);
    if (!unit) return false;
    this.ctx.unitRenderer?.playHitAnimation(unitId, null, {});
    void this._scheduleBattleUnitHitFeedback(unit.lane, unit.depth, undefined, 0, 'light', undefined, style === 'generic' ? null : style);
    return true;
  }

  /**
   * 僅供 ?qaBattle=1 掛鉤（PROG-2-11842）：只播陣亡演出（不改單位狀態），用於武將化身；
   * 單位在狀態裡就用它的格子與陣營，否則依 id 前綴推陣營、放在 lane 2／depth 1。
   */
  public qaPlayUnitDeath(unitId: string): boolean {
    const unit = this.ctx.ctrl?.state.units.get(unitId);
    const faction = unit?.faction ?? (unitId.startsWith('enemy-') ? Faction.Enemy : Faction.Player);
    this._onUnitDied({ unitId, name: unit?.name, lane: unit?.lane ?? 2, depth: unit?.depth ?? 1, faction, type: (unit?.type ?? TroopType.Infantry) as TroopType });
    return true;
  }

  private _presentGeneralSkillUsed(data: { faction: Faction; skillId?: string; skillName?: string; sourceType?: SkillSourceType; generalName?: string; ultimateId?: string | null }): void {
    // PROG-2-10239：奧義發動後一小段時間內的命中算「奧義命中」，頓格與鏡頭震動用較重的一級（只影響表現）
    if (data.sourceType === SkillSourceType.Ultimate) battleUltimateWindow.mark(juiceNowSec(), getBattleJuice().hitStop.ultimateWindowSec);
    this.refreshBattleViews();
    this.ctx.unitRenderer?.playGeneralAttackPose(data.faction);
    const skillId = data.skillId ?? data.skillName ?? null;
    if (!skillId) return;
    this.appendLog(buildBattleSkillUsedMessage(skillId, data.faction, data.sourceType, data.generalName,
      data.ultimateId ? this._castNameOf(skillId, data.ultimateId) : undefined));

    const caster = data.faction === Faction.Player ? this.ctx.pg : this.ctx.eg;
    const effectKey = resolveBattleGeneralSkillEffectKey(data.sourceType, [caster?.templateId, caster?.id],
      key => !!services().effect.getEffectDef(key));
    // PROG-2-10138：非奧義戰法有歸類就播分組特效（命中格＋餘韻），不再疊通用光效；沒歸類或播不出來退回通用光效
    const fxGroup = data.sourceType === SkillSourceType.Ultimate ? null : tacticVfxGroupOf(skillId);
    const pending = fxGroup ? takePendingTacticHit(skillId) : null;
    const grouped = fxGroup ? (this.ctx.unitRenderer?.playTacticHit(fxGroup, data.faction, pending?.cells ?? []) ?? 0) > 0 : false;
    // PROG-2-10317：放招瞬間——爆發、鏡頭震、頓格、受影響單位反應；奧義再加衝擊波／速度線／暗幕／命中大字（立繪分鏡已播完才會走到這裡，不會互蓋）
    this.ctx.unitRenderer?.playCastRelease?.({
      faction: data.faction, profile: this._castProfileOf(skillId), ultimate: data.sourceType === SkillSourceType.Ultimate,
      skillName: this._castNameOf(skillId, data.ultimateId), cells: pending?.cells,
    });
    // PROG-2-11008：奧義頓幀命中重音＋全場震動低頻（資料在 data/battle-ult-sfx.json；暫代音見該檔）
    // PROG-2-11069：依事件的 ultimateId（奧義 id，非戰法 id）套 battle-ult-sfx-by-ult.json 的覆蓋，沒有就用通用節點
    if (data.sourceType === SkillSourceType.Ultimate) {
      void ensureUltSfxConfig();
      noteUltSfxUlt(data.ultimateId);
      playUltSfx('impact', data.ultimateId ?? null);
      playUltSfx('shake', data.ultimateId ?? null);
    }
    // PROG-2-10190：分組特效播出就配一聲對應音效（一次施放一聲）
    if (grouped && fxGroup) playTacticSfx(fxGroup);
    if (!grouped) {
      playBattleGeneralSkillEffect(services().effect, this.ctx.boardRenderer,
        this.ctx.unitRenderer?.getGeneralSidelineWorldPosition(data.faction) ?? null, effectKey, 1.35);
    }

    // SSR／UR 戰法：施放方主將半身立繪閃現（戰法系統 §H-2，PROG-2-1861）
    const flash = tacticFlashOf(skillId, data.faction === Faction.Player ? 'player' : 'enemy');
    if (flash) void this.ctx.hud?.playTacticFlash?.(flash, TACTIC_FLASH_TIMING);
  }

  /** 自身爆發開始／結束寫進戰報（SYS-SKILL-ULT-0001）；爆發 icon 待美術 */
  /** 團隊回復結算寫進戰報並刷新血條與狀態 icon（SYS-SKILL-ULT-0003） */
  private _onTeamRecovered(data: TeamRecoveredEvent): void {
    const text = teamRecoverNoticeText(data, data.faction === Faction.Player, hlTranslate);
    if (text) this.appendLog(text);
    this.refreshBattleViews();
  }

  /** 敵方全體減益開始／結束寫進戰報（SYS-SKILL-ULT-0004） */
  private _onMassDebuffChanged(data: EnemyMassDebuffChangedEvent): void {
    this.appendLog(enemyMassDebuffNoticeText(data, data.faction === Faction.Player, hlTranslate));
    this.refreshBattleViews();
  }

  /** 全隊增益開始／結束寫進戰報（SYS-SKILL-ULT-0002） */
  private _onTeamAuraChanged(data: TeamAuraChangedEvent): void {
    this.appendLog(teamAuraNoticeText(data, data.faction === Faction.Player, hlTranslate));
    this.refreshBattleViews();
  }

  private _onSelfBurstChanged(data: SelfBurstChangedEvent): void {
    this.appendLog(selfBurstNoticeText(data, data.faction === Faction.Player, hlTranslate));
    this.refreshBattleViews();
  }

  /** 每格生成都進來；同一拍內的多格合併成一批（PROG-2-10770） */
  private _onTileBuffSpawned(data: TileBuffSpawnCell): void {
    this.pendingTileBuffSpawns.push({ lane: data.lane, depth: data.depth, rarity: data.rarity });
    if (this.tileBuffSpawnFlushQueued) return;
    this.tileBuffSpawnFlushQueued = true;
    this._tileBuffFlushTimer = setTimeout(() => {
      this._tileBuffFlushTimer = null;
      this._flushTileBuffSpawns();
    }, 0);
  }

  /** 取消待合批的磚格 buff 生成（離場用）：清計時器、清待處理佇列、重設旗標 */
  private _cancelTileBuffSpawnFlush(): void {
    if (this._tileBuffFlushTimer !== null) {
      clearTimeout(this._tileBuffFlushTimer);
      this._tileBuffFlushTimer = null;
    }
    this.pendingTileBuffSpawns.length = 0;
    this.tileBuffSpawnFlushQueued = false;
  }

  private _flushTileBuffSpawns(): void {
    this.tileBuffSpawnFlushQueued = false;
    const batch = coalesceTileBuffSpawns(this.pendingTileBuffSpawns.splice(0));
    if (batch.count === 0) return;
    this.refreshBattleViews();
    this.ctx.unitRenderer?.playTileBuffSpawnFx(batch.cells);
    if (this.tileBuffSpawnCueThrottle.shouldPlay(BATTLE_AUDIO_CUE.tileBuffSpawned, Date.now())) {
      playBattleAudio(BATTLE_AUDIO_CUE.tileBuffSpawned, 0.35);
    }
    const log = tileBuffSpawnLogKey(batch.count, batch.rare);
    this.appendLog(services().i18n.t(log.key, log.count));
  }

  private _onTileBuffConsumed(data: { unitId: string; faction: Faction; lane: number; depth: number; buffText: string; ruleId?: string; stat?: string; op?: string; attackDelta: number; hpDelta: number; factor: number }): void {
    const c = this.ctx;
    const deltaText = tileBuffDeltaText(data.attackDelta, data.hpDelta, hlTranslate);
    const isDebuff = tileBuffPickupIsDebuff(data.attackDelta, data.hpDelta);
    const buffName = tileBuffNameOf(data.ruleId, data.factor, data.buffText, hlTranslate);
    // 減益格以前也寫「吃到增益」、播增益音效；PROG-2-9411 起分開
    this.appendLog(tileBuffPickupLogLine({ isPlayer: data.faction === Faction.Player, buffText: buffName, attackDelta: data.attackDelta, hpDelta: data.hpDelta, tr: hlTranslate }));
    c.boardRenderer?.playBuffConsumeBurst(data.lane, data.depth, isDebuff);
    playBattleAudio(isDebuff ? BATTLE_AUDIO_CUE.debuffGained : BATTLE_AUDIO_CUE.buffGained);
    c.unitRenderer?.playBuffConsumeValue(data.lane, data.depth, deltaText || buffName);
    if (data.attackDelta !== 0 || data.hpDelta !== 0) {
      c.unitRenderer?.playBuffEffect(data.unitId, data.lane, data.depth, data.attackDelta, data.hpDelta);
      // 格子上的同款圖示飛到頭頂，抵達時頭頂圖示列彈出＋腳下光環（要在刷新收起標記之前呼叫）
      // 事件到這裡時格子已被吃掉，由增減量反推是哪一種圖示；倍率由事件帶過來，決定腳下特效的層數
      const badge = tileBuffBadgeOf(tileBuffSourceFromDelta(data.attackDelta, data.hpDelta));
      c.unitRenderer?.playTileBuffPickup(data.unitId, data.lane, data.depth, badge, data.factor);
    }
    this.refreshBattleViews();
  }


  /** 年終守城：我方場上還沒部署任何部隊就不得手動開戰；自動代打由 AI 部署所以放行（PROG-2-10019／10023，使用者 11/25 裁決） */
  public isDefenseDeployBlocked(): boolean {
    const state = this.ctx.ctrl?.state;
    if (!state || this._defenseGateOpen) return false;
    let troops = 0;
    state.units.forEach(u => { if (u.faction === Faction.Player && u.currentHp > 0) troops += 1; });
    const rawBlocked = isDefenseDeployBlocked(state.siegeDefender === Faction.Player, troops, this.autoPlay.active);
    // 部署過一次就放行到本場結束：中途部隊全滅不能卡死自動代打與回合推進
    if (!rawBlocked) this._defenseGateOpen = true;
    // 現在派不出兵、主將也出不了陣時不擋（只是暫時出不了，不開放閘門）
    return rawBlocked && (this.ctx.ctrl?.canStillPlayerAct() ?? true);
  }

  /** 被閘門擋下時跳四語警告；回傳 true 表示已擋下 */
  public blockIfDefenseUndeployed(kind: 'end_turn'): boolean {
    if (!this.isDefenseDeployBlocked()) return false;
    const lookup = withDefenseGuideFallback((key, zh, ...args) => services().i18n.tr(key, zh, ...args));
    this.ctx.deployRuntime?.showToast(lookup(`ui.battle.defense.blocked_${kind}`), 3);
    return true;
  }
  /** 自動代打中（TurnFlowManager 據此在每回合開始後自動結束回合，PROG-2-9707） */
  public get isAutoPlayActive(): boolean { return this.autoPlay.active; }

  /**
   * 「代打」鈕（使用者 12/26 裁決：自動與委任併成一顆）：
   * 按一次＝AI 部署並自動結束回合；再按一次＝停止代打、換玩家指揮。跳過演出是另一顆鈕（_onAutoBattleSkip）。
   */
  private _onAutoBattleToggled(_pressed: boolean): void {
    const c = this.ctx;
    const state = c.ctrl?.state;
    if (!c.ctrl || !state || state.battleEndAnnounced) return;
    if (this.autoPlay.active) { this.takeOverFromAutoPlay(); return; }
    this.autoPlay.press();
    saveBattleControlPrefs({ autoPlay: true });
    // 有出征軍勢就靠委任機制讓 AI 部署；沒有（demo 戰鬥）仍可自動結束回合，只是不部署
    const canDelegate = c.ctrl.canDelegate();
    if (canDelegate) {
      c.ctrl.setDelegateEnabled(true);
    } else {
      this.appendLog(services().i18n.t('ui.battle.autoplay.no_sortie'));
    }
    const onLine = guideText(hlTranslate('battle.autoplay.on', AUTO_PLAY_ON_LINE));
    this.appendLog(onLine);
    c.deployRuntime?.showToast(canDelegate ? onLine : services().i18n.t('ui.battle.autoplay.no_sortie'));
    this._syncAutoButton();
    this.onAutoPlayStarted?.();
  }

  /** 「跳過演出」鈕：代打中才有作用；先過極速決戰可用條件（PROG-2-9709），不可用就提示原因、維持代打 */
  private _onAutoBattleSkip(): void {
    const c = this.ctx;
    const state = c.ctrl?.state;
    if (!state || state.battleEndAnnounced) return;
    // 沒開代打時這顆是灰的：按下去要說明為什麼沒作用
    if (!this.autoPlay.active) {
      c.deployRuntime?.showToast(hlTranslate('battle.autoplay.skip_need_auto', '開著代打才能跳過演出'));
      return;
    }
    // QA 略過戰鬥（?qa=skipbattle，預設關）：直接以勝結束，不計次、不檢查可用條件
    const qaSkip = isQaSkipBattleRequested((globalThis as any)?.window?.location?.search);
    const gate = this._quickResolveGate();
    if (!qaSkip && !gate.allowed) {
      const line = hlTranslate('battle.log.turbo_unavailable', '極速決戰不可用：{0}', gate.reason);
      this.appendLog(line);
      c.deployRuntime?.showToast(line);
      return;
    }
    this.autoPlay.press();
    saveBattleControlPrefs({ autoPlay: false });
    this._syncAutoButton();
    if (qaSkip) this._qaSkipBattle();
    else void this._skipToQuickResolve(gate.usesWrit);
  }

  /** 停止自動代打；原本沒開就什麼都不做 */
  private _stopAutoPlay(notify: boolean): void {
    if (!this.autoPlay.stop()) return;
    saveBattleControlPrefs({ autoPlay: false });
    this._syncAutoButton();
    this.appendLog(AUTO_PLAY_OFF_LINE);
    if (notify) this.ctx.deployRuntime?.showToast(AUTO_PLAY_OFF_LINE);
  }

  /** 暫停提示按「我來指揮」（PROG-2-11158）：停自動代打並收回委任，下一步全由玩家操作 */
  public takeOverFromAutoPlay(): void {
    this._stopAutoPlay(true);
    this.ctx.ctrl?.setDelegateEnabled(false);
    this.refreshBattleViews();
  }

  private _syncAutoButton(): void {
    this.ctx.battleLogPanel?.setAutoActive?.(this.autoPlay.active);
  }

  /**
   * 場內再戰（BattleSceneFlow.restartBattle）不經 bind()，這裡重置 bind 時才會清的本場狀態。
   * duelOutcomes／generalCaptures 一律指派新陣列、不就地清空：上一場的紀錄可能仍被 recordBattle 引用。
   * 戰功（performance／specialActions／highlights）與奧義 cut-in 一場一個：免費重打等不經結算的路徑不會先清，這裡一併清。
   */
  public resetForRematch(): void {
    if (this.autoPlay.stop()) this._syncAutoButton();
    this._defenseGateOpen = false;
    this.duelOutcomes = [];
    this.generalCaptures = [];
    this.specialActions.reset();
    this.performance.reset();
    this.highlights.reset();
    this.ultCutin.resetBattle();
    this._freeRetryActive = false;
    this._battleRewardSeed = BattleUIBridge._takeRewardSeed();
    this._victoryRewards = null;
    this._deployNextTurnHintShown = false;
    this._pendingSettle = null;
    this._battleEpoch += 1;
    this._cancelResultBeat();
  }

  /** 極速決戰可用條件（關卡條件＋每日次數＋軍令狀＋守城／單挑，PROG-2-9709）；守城以主將守方判定，不只看關卡資料 */
  private _quickResolveGate() {
    const c = this.ctx;
    const stage: QuickResolveStage = {
      id: c.encounterId,
      battleKind: c.ctrl?.state.siegeDefender === Faction.Player ? 'defense' : c.encounterStage?.battleKind,
      allowQuickResolve: c.encounterStage?.allowQuickResolve,
      enemyReserve: c.encounterStage?.enemyReserve,
    };
    const duelActive = c.isDuelPanelActive || this.duelCapture !== null || c.ctrl?.isWaitingDuelPlacement === true;
    return { stage, duelActive, ...services().session.checkQuickResolve(stage, Date.now(), duelActive) };
  }

  /** QA 略過戰鬥：直接以 QA_SKIP_BATTLE_RESULT 結束戰鬥，走既有 BattleEnded → 結算。不計極速決戰次數。 */
  private _qaSkipBattle(): void {
    const state = this.ctx.ctrl?.state;
    if (!state || state.battleEndAnnounced) return;
    this.appendLog(AUTO_PLAY_SKIP_LINE);
    state.battleEndAnnounced = true;
    services().event.emit(EVENT_NAMES.BattleEnded, { result: QA_SKIP_BATTLE_RESULT.result, cause: QA_SKIP_BATTLE_RESULT.cause });
  }

  /**
   * 跳過演出：依整支出征部隊（含尚未部署的預備兵力）直接算勝負，走既有 BattleEnded → 結算彈窗流程（cause 'auto'）。
   * 先計一次極速決戰（免費次數或軍令狀）；計次失敗不結算。
   */
  private async _skipToQuickResolve(usesWrit: boolean): Promise<void> {
    const state = this.ctx.ctrl?.state;
    if (!state || state.battleEndAnnounced) return;
    if (this.blockIfTakenOver()) return;
    // 上一次計次還沒做完：這一下什麼都不做（不提示失敗、不重開自動代打）
    if (services().session.isActionPending('spendQuickResolveUse')) return;
    const gate = this._quickResolveGate();
    if (!(await services().session.spendQuickResolveUse(gate.stage, Date.now(), gate.duelActive))) {
      this.ctx.deployRuntime?.showToast(hlTranslate('battle.log.turbo_unavailable', '極速決戰不可用：{0}', gate.reason || hlTranslate('battle.log.turbo_no_uses', '次數不足')));
      // 計次失敗：第二次按已把自動代打關掉，戰鬥還在進行就恢復自動代打，不讓玩家卡在無人指揮
      if (!state.battleEndAnnounced && !this.autoPlay.active) { this.autoPlay.press(); saveBattleControlPrefs({ autoPlay: true }); this._syncAutoButton(); }
      return;
    }
    // 計次期間戰鬥可能已結束（回合推進出勝負）；已計的次數不退，避免用重複點擊試探
    if (state.battleEndAnnounced) return;
    if (this.blockIfTakenOver()) return;
    const skipLine = usesWrit ? `${AUTO_PLAY_SKIP_LINE}（耗軍令狀 ×${quickResolveConfig().writCostPerUse}）` : AUTO_PLAY_SKIP_LINE;
    this.appendLog(skipLine);
    this.ctx.deployRuntime?.showToast(skipLine);
    const side = (faction: Faction, fortressHp: number, reserveTroops: number) => ({
      general: state.getGeneral(faction),
      troops: Array.from(state.units.values()).filter((u) => u.faction === faction && !u.isDead()),
      fortressHp,
      reserveTroops,
    });
    // 我方預備兵力＝出征帳本裡還沒派上場的兵；敵方沒有帳本：關卡 enemyReserve（缺省用設定預設）扣掉場上已有的兵
    const enemyDeployed = deployedTroopsOf(Array.from(state.units.values()).filter((u) => u.faction === Faction.Enemy && !u.isDead()).map((u) => u.type));
    const enemyReserve = resolveEnemyReserve(gate.stage, enemyDeployed);
    const playerReserve = this.ctx.ctrl?.getSortieState()?.poolCurrent ?? 0;
    const quick = quickResolveOutcome(
      side(Faction.Player, state.playerFortressHp, playerReserve),
      side(Faction.Enemy, state.enemyFortressHp, enemyReserve),
      Math.random,
    );
    const outcome = finalizeQuickResolve(quick, services().session.firstBattleCleared);
    // 公布勝負之前先記進中途暫存
    this.onQuickResolved?.({ result: outcome.result, reportLines: outcome.reportLines, playerPower: outcome.playerPower, enemyPower: outcome.enemyPower });
    this.applyQuickResult(outcome);
  }

  public blockIfTakenOver(): boolean {
    if (this.isStillOwner?.() !== false) return false;
    this.ctx.deployRuntime?.showToast(hlTranslate('ui.battle_resume.taken_over', '這一場已由另一個分頁接手，本頁不結算。'));
    return true;
  }

  /** 公布極速決戰結果並進結算；接著打時直接套上次決出的那一份（不再擲骰、不再扣次數） */
  public applyQuickResult(outcome: HeldQuickResult): void {
    const state = this.ctx.ctrl?.state;
    if (!state || state.battleEndAnnounced) return;
    for (const line of outcome.reportLines) this.appendLog(line);
    this._recordAutoBattleSnapshot(outcome.result, outcome.playerPower, outcome.enemyPower);
    state.battleEndAnnounced = true;
    // cause 'auto'（PROG-2-9703）：結算說明改講極速決戰，不落到預設的「敵方突破防線」
    services().event.emit(EVENT_NAMES.BattleEnded, { result: outcome.result, cause: 'auto' });
  }

  /** 暫存開著時種子由進度算出（重開抽不到別的）；關著照舊隨機 */
  private static _takeRewardSeed(): number {
    return battleResumeEnabled() ? services().session.nextBattleSeed() : newBattleRewardSeed();
  }

  /** 戰功目標表載完 */
  public featsReady(): Promise<void> {
    return this._feats?.whenReady() ?? Promise.resolve();
  }

  private static _emptyDefeatStats(): { deploys: number; enemyDeploys: number; ultimates: number; sortied: boolean; spFullTurns: Set<number>; playerRecs: AmiDeployRecord[]; enemyRecs: AmiDeployRecord[] } {
    return { deploys: 0, enemyDeploys: 0, ultimates: 0, sortied: false, spFullTurns: new Set<number>(), playerRecs: [], enemyRecs: [] };
  }

  private _noteDefeatStatsDeploy(faction: Faction, unitId: string, type: TroopType, lane: number): void {
    const stats = this._defeatStats;
    const generalUnitId = this.ctx.ctrl?.playerGeneralUnitId ?? null;
    if (faction === Faction.Enemy) { stats.enemyDeploys += 1; stats.enemyRecs.push({ type, lane }); return; }
    if (faction !== Faction.Player) return;
    if (generalUnitId && generalUnitId === unitId) stats.sortied = true;
    else { stats.deploys += 1; stats.playerRecs.push({ type, lane }); }
  }

  /**
   * 阿米敗戰小教學卡（PROG-2-10322，doc_spec_1508）：只限我方首敗，挑一個主要輸因講一句。
   * 文字在這裡翻好；名稱走 ui.guide.name。顯示當下就記存檔旗標並送一張免費重打券，之後不再出。
   */
  private _buildAmiDefeatCard(data: { result: string; retreated?: boolean; cause?: string }): { tag: string; line: string; name: string; retry: string } | null {
    const ctrl = this.ctx.ctrl;
    const session = services().session;
    if (!ctrl || !shouldShowAmiTutor({
      result: data.result, cause: data.cause, retreated: data.retreated,
      isDefenseBattle: ctrl.state.siegeDefender === Faction.Player || !!this.ctx.personalSortie, isPreview: ctrl.isPreviewSortie(),
    }, session.amiTutor)) return null;
    const player = ctrl.state.getGeneral(Faction.Player);
    const enemy = ctrl.state.getGeneral(Faction.Enemy);
    const statSum = (g: typeof player): number => (g ? g.str + g.int + g.lea : 0);
    const stats = this._defeatStats;
    const gender: AmiGender = player?.gender === '女' ? 'female' : player?.gender === '男' ? 'male' : 'any';
    const card = buildAmiCard({
      playerDeploys: stats.playerRecs, enemyDeploys: stats.enemyRecs,
      playerGeneralStats: statSum(player), enemyGeneralStats: statSum(enemy),
      playerRank: player?.generalRank ?? 0, enemyRank: enemy?.generalRank ?? 0,
      enemyGeneralName: enemy?.name ?? '',
    }, gender, services().battle.getSnapshot().turn + stats.deploys);
    const i18n = services().i18n;
    const name = i18n.t('ui.guide.name');
    const troopName = (type: string): string => {
      const key = `battle.troop.${type}`;
      const text = i18n.t(key);
      return text && text !== key ? text : this.toTroopName(type as TroopType);
    };
    const params = card.cause === 'counter' ? card.params.map(troopName) : card.params;
    session.setAmiTutor(grantAmiTutor(session.amiTutor));
    void session.save().catch((error) => UCUFLogger.warn(LogCategory.BATTLE, '[BattleUIBridge] 阿米教學旗標存檔失敗', error));
    return {
      name,
      tag: i18n.t(card.tagKey),
      line: i18n.t(card.lineKey, name, ...params),
      retry: i18n.t('ui.guide.defeat.retry'),
    };
  }

  /**
   * 戰敗才診斷（PROG-2-9712）：主動撤退是玩家自己的決定、極速決戰沒有打法可評，這兩種不給敗因；
   * 回合用盡也帶 retreated，但那是時限到，照常診斷。
   */
  private _diagnoseDefeat(data: { result: string; retreated?: boolean; cause?: string }): DefeatReason[] {
    if (data.result !== 'enemy-win' || data.cause === 'auto') return [];
    if (data.retreated === true && data.cause !== 'time-up') return [];
    const ctrl = this.ctx.ctrl;
    const state = ctrl?.state;
    if (!ctrl || !state) return [];
    const stats = this._defeatStats;
    const statSum = (faction: Faction): number => {
      const g = state.getGeneral(faction);
      return g ? g.str + g.int + g.lea : 0;
    };
    return diagnoseDefeat({
      playerTurns: services().battle.getSnapshot().turn,
      playerDeploys: stats.deploys,
      deployLimitPerTurn: ctrl.playerDeployLimitPerTurn,
      generalSortied: stats.sortied || ctrl.playerGeneralUnitId !== null,
      cause: data.cause,
      ultimatesUsed: stats.ultimates,
      spFullIdleTurns: stats.spFullTurns.size,
      enemyDeploys: stats.enemyDeploys,
      playerGeneralStats: statSum(Faction.Player),
      enemyGeneralStats: statSum(Faction.Enemy),
    }, hlTranslate);
  }

  /** 設定面板確認撤退（PROG-2-1890）：判定我方戰敗，走既有 BattleEnded → 結算彈窗流程 */
  private _onRetreatRequested(): void {
    const state = this.ctx.ctrl?.state;
    if (!state) return;
    if (state.battleEndAnnounced) {
      // 等待最後一擊中按撤退：立即結算（@spec A3）
      if (this._flushFinalBlowWait()) return;
      const popup = this.ctx.resultPopup;
      // 勝敗停頓中按撤退：直接把結算窗開出來，不再等（PROG-2-9427）
      if (this._flushResultBeat()) return;
      // 援兵或敵將遺言演出中按撤退：還沒結算，不可直接開窗；把演出快轉完，收尾會照常結算開窗
      if (this._pendingSettle) {
        this._lastWordsStage?.dispose();
        this._reinforceOverlay?.skip();
        return;
      }
      if (popup && !popup.node.active) {
        const last = this._lastEndedPayload ?? { result: 'enemy-win', retreated: true };
        void popup.showResult(last.result, undefined, this.ctx.pg?.id, last.retreated === true, last.cause);
      }
      return;
    }
    // 撤退要在戰報與 Toast 說清楚「是我方主動退」，否則玩家只看到戰敗結算會誤以為遊戲壞掉
    this.appendLog(retreatLogLine());
    services().event.emit(EVENT_NAMES.ShowToast, { text: retreatLogLine(), duration: 3, surviveOverlay: true });
    this.ctx.ctrl?.retreatBattle();
  }

  /** 自動鈕結算留 AUTO_RESOLVE 快照與日誌（doc_spec_0015 §F-4，PROG-2-1185）；在 BattleEnded 前寫入，由戰後存檔一併帶走 */
  private _recordAutoBattleSnapshot(result: 'player-win' | 'enemy-win' | 'draw', playerPower: number, enemyPower: number): void {
    const state = this.ctx.ctrl?.state;
    if (!state) return;
    const session = services().session;
    const clock = session.gameTime;
    const general = state.getGeneral(Faction.Player);
    const troops = Array.from(state.units.values())
      .filter((u) => u.faction === Faction.Player && !u.isDead())
      .map((u) => ({ type: u.type, currentHp: u.currentHp, attack: u.attack }));
    const kind = result === 'player-win' ? 'win' : result === 'enemy-win' ? 'lose' : 'draw';
    const pgId = this.ctx.pg?.id;
    session.recordAutoResolveBattle({
      battleType: 'AUTO_RESOLVE',
      seed: `${clock.currentYear}-${clock.currentSeason}-${this.ctx.encounterId ?? 'field'}`,
      lineup: [general ? { id: general.id, str: general.str, int: general.int, lea: general.lea, currentHp: general.currentHp, maxHp: general.maxHp } : null, ...troops],
      tileState: { playerFortressHp: state.playerFortressHp, enemyFortressHp: state.enemyFortressHp },
      tactics: [],
      win: result === 'player-win',
      playerStrength: playerPower,
      enemyStrength: enemyPower,
    }, FIELD_AUTO_BATTLE_JOURNAL[kind], pgId ? [pgId] : []);
  }

  /**
   * 分出勝負的入口（@spec A3，使用者 2026-12-22 裁定）：敵方回合內分勝負，先把最後一擊的演出播完再結算。
   * 以前這裡立刻清空演出佇列，最後一擊玩家看不到。玩家撤退、極速決戰／略過（cause 'auto'）照舊立即結算。
   */
  private _onBattleEnded(data: { result: string; retreated?: boolean; timeUp?: boolean; cause?: string; timeUpVerdict?: TimeUpVerdict }): void {
    this._defenseEntryPending = null; // 戰鬥結束後引導卡才關，不補進場 toast（issue 5462）
    this._hideTileBuffInfo();
    if (!this.duelCapture) {
      const c = this.ctx;
      const draining = c.isDrainingCombatVisual || c.combatVisualQueue.length > 0;
      if (shouldPlayOutFinalBlow(data, { enemyTurn: isEnemyTurnPlaybackActive(), draining })) {
        this._beginFinalBlowWait(data);
        return;
      }
    }
    this._continueBattleEnded(data);
  }

  /** 最後一擊演出收尾後的結算流程（援兵改判、敵將遺言、結算窗）；由 _onBattleEnded 或最後一擊等待結束呼叫 */
  private _continueBattleEnded(data: { result: string; retreated?: boolean; timeUp?: boolean; cause?: string; timeUpVerdict?: TimeUpVerdict }): void {
    // 新手首敗援兵（PROG-2-10408）：先播約 12 秒演出，結算改判為勝；不符合條件或失敗時照一般結算
    if (!this.duelCapture) {
      const reinforced = this._beginFirstDefeatReinforcement(data);
      if (reinforced) {
        const epoch = this._battleEpoch;
        this._pendingSettle = { result: data.result, cause: data.cause };
        void reinforced.then((relief) => {
          if (epoch !== this._battleEpoch) return;
          if (relief === null) this._presentBattleEnded(data, null);
          else this._presentBattleEnded({ ...data, result: 'player-win' }, relief);
        });
        return;
      }
    }
    this._presentBattleEnded(data, null);
  }

  /**
   * 敵方回合分勝負：等最後一擊演出播完（佇列清空）再結算；超過 FINAL_BLOW_WAIT.maxMs 一定結算（@spec A3）。
   * 用 setTimeout 不用 scene.scheduleOnce，因為戰場暫停時 scheduleOnce 不會走。
   */
  private _beginFinalBlowWait(data: { result: string; retreated?: boolean; timeUp?: boolean; cause?: string; timeUpVerdict?: TimeUpVerdict }): void {
    const c = this.ctx;
    this._finalBlowPending = data;
    // 擋住 TurnFlowManager 繼續跑敵方收尾與切回我方回合（finalizeAdvance 看這個旗標）
    c.isAdvancingTurn = false;
    // 等待期間不能再部署
    if (c.deployRuntime) c.deployRuntime.node.active = false;
    this._finalBlowStartedAt = Date.now();
    const poll = (): void => {
      this._finalBlowTimer = null;
      if (this._finalBlowPending !== data) return;
      const draining = c.isDrainingCombatVisual || c.combatVisualQueue.length > 0;
      if (!draining) { this._flushFinalBlowWait(); return; }
      if (Date.now() - this._finalBlowStartedAt >= FINAL_BLOW_WAIT.maxMs) {
        UCUFLogger.warn(LogCategory.BATTLE, `[BattleUIBridge] 最後一擊演出超過 ${FINAL_BLOW_WAIT.maxMs} 毫秒仍未播完，照常結算`);
        this._flushFinalBlowWait();
        return;
      }
      this._finalBlowTimer = setTimeout(poll, FINAL_BLOW_WAIT.pollMs);
    };
    this._finalBlowTimer = setTimeout(poll, FINAL_BLOW_WAIT.pollMs);
  }

  /**
   * 結束最後一擊等待；回傳是否真的有待結算的資料。
   * leaving=true（離開戰場）：跳過敵將遺言與援兵演出，但戰後結算仍寫入名冊與獎勵，不然玩家會漏掉獎勵。
   */
  private _flushFinalBlowWait(leaving = false): boolean {
    const data = this._finalBlowPending;
    if (!data) return false;
    if (this._finalBlowTimer !== null) clearTimeout(this._finalBlowTimer);
    this._finalBlowTimer = null;
    this._finalBlowPending = null;
    if (!leaving) {
      this._continueBattleEnded(data);
      return true;
    }
    try { this._presentBattleEnded(data, null, true); }
    catch (error) { UCUFLogger.error(LogCategory.BATTLE, '[BattleUIBridge] 離場時補做戰後結算失敗', error); }
    return true;
  }

  /** 條件成立才回傳 Promise：resolve 成結算呈現（援兵改判）；resolve null 表示沒走援兵（照一般結算） */
  private _beginFirstDefeatReinforcement(data: { result: string; retreated?: boolean; cause?: string }): Promise<ResultReliefView | null> | null {
    const ctrl = this.ctx.ctrl;
    if (!ctrl) return null;
    const session = services().session;
    const player = ctrl.state.getGeneral(Faction.Player);
    const enemy = ctrl.state.getGeneral(Faction.Enemy);
    const triggerCtx: FirstDefeatTriggerContext = {
      result: data.result, retreated: data.retreated, cause: data.cause,
      year: session.gameTime.currentYear,
      flagUsed: session.storyAuthority().meta().flags[FIRST_DEFEAT_FLAG_KEY] === true,
      isTutorial: ctrl.tutorialBattle, isPreview: ctrl.isPreviewSortie(),
      isDefense: ctrl.state.siegeDefender === Faction.Player || !!this.ctx.personalSortie,
      playerGeneralHp: player?.currentHp ?? 0, playerGeneralMaxHp: player?.maxHp ?? 0,
    };
    if (!shouldTriggerFirstDefeatReinforcement(triggerCtx)) return null;
    return this._runFirstDefeatReinforcement(player, enemy);
  }

  private async _runFirstDefeatReinforcement(player: GeneralUnit | null | undefined, enemy: GeneralUnit | null | undefined): Promise<ResultReliefView | null> {
    const session = services().session;
    const i18n = services().i18n;
    const t = (key: string, ...args: string[]): string => i18n.t(key, ...args);
    const epoch = this._battleEpoch;
    try {
      // 劇本設定（story-config）只在 loadBloodlineRuleTables 載入，戰場入口不會先載，這裡先補載（重複呼叫不重載）
      await services().loadBloodlineRuleTables();
      if (epoch !== this._battleEpoch) return null;
      // 先由劇情框架寫入旗標（只觸發一次）；失敗就不演出，照一般結算。
      // 此時旗標只在記憶體，演出後由戰後結算的存檔落盤：演出中斷重開不會留下半套；
      // 獎勵一律在旗標之後入帳，任何含獎勵的存檔都帶旗標，重播不會重複發放（PROG-2-10601）
      const res = await services().api.cmd<StoryTriggerResult>('story.trigger', { storyId: FIRST_DEFEAT_STORY_ID, refId: 'first-defeat' });
      if (!res.ok) {
        UCUFLogger.warn(LogCategory.BATTLE, '[BattleUIBridge] 首敗援兵劇情觸發失敗，照一般結算');
        return null;
      }
      // 等待期間已離場：不在離開的場景上建演出
      if (epoch !== this._battleEpoch) return null;
      const statSum = (g: GeneralUnit | null | undefined): number => (g ? g.str + g.int + g.lea : 0);
      const input: AmiDefeatInput = {
        playerDeploys: this._defeatStats.playerRecs, enemyDeploys: this._defeatStats.enemyRecs,
        playerGeneralStats: statSum(player), enemyGeneralStats: statSum(enemy),
        playerRank: player?.generalRank ?? 0, enemyRank: enemy?.generalRank ?? 0,
        enemyGeneralName: enemy?.name ?? '',
      };
      // 地形、補給兩條原因暫不顯示（PROG-2-11829，選項 B）：事實尚無來源，等糧草資料齊全後恢復（見 FAILURE_HINT_DISABLED）
      const hintIds = pickFailureHints(failureHintFlagsOf(input, { terrainWeak: false, supplyShort: false }));
      const standby = pickReinforcement(reinforcementCandidatesOf(session.roster, session.deck));
      const copy: FirstDefeatPresentCopy = {
        title: t('ui.reinforce.title'),
        narrDown: t('ui.reinforce.narr.down'),
        narrArrive: t('ui.reinforce.narr.arrive'),
        narrLine: t('ui.reinforce.narr.line'),
        arrive: t('ui.reinforce.arrive', standby ? standby.name : t('ui.reinforce.generic')),
        narrFinal: t('ui.reinforce.final'),
        hintHeading: t('ui.reinforce.hint.heading'),
        // 沒有實際原因時給一條通用白話文案（PROG-2-10408 補完），不留空
        hints: failureHintKeysOf(hintIds).map((key) => t(key)),
        skipLabel: t('battle.guide.skip'),
      };
      const overlay = new FirstDefeatReinforcementOverlay(this.scene.node);
      this._reinforceOverlay = overlay;
      const player2 = new StoryPlayer();
      // 全屏演出占用登記簿：演出期間回合橫幅與提示條讓路；收尾（含拋錯）一律釋放
      player2.registerCue(FIRST_DEFEAT_CUE, { play: async () => { await battleOverlayArbiter().holdOpen(FULLSCREEN_STORY_LAYER, () => overlay.play(copy)); return null; } });
      await player2.play(res.result);
      this._reinforceOverlay = null;
      return { title: t('ui.result.relief.title'), summary: t('ui.reinforce.final'), causeHeading: copy.hintHeading, causes: copy.hints };
    } catch (error) {
      this._reinforceOverlay = null;
      UCUFLogger.error(LogCategory.BATTLE, '[BattleUIBridge] 首敗援兵演出失敗，照一般結算', error);
      return null;
    }
  }

  /** 戰後敵將說幾句：劇情式大面板逐句顯示（點一下下一句、可跳過），說完才出結算；資料讀失敗就直接略過，不擋結算 */
  private async _playEnemyLastWords(enemy: GeneralUnit, outcome: EnemyLastWordsOutcome): Promise<void> {
    const epoch = this._battleEpoch;
    try {
      const book = await services().resource.loadJson(ENEMY_LAST_WORDS_JSON) as EnemyLastWordsBook;
      if (epoch !== this._battleEpoch) return;
      const lines = pickEnemyLastWords({
        book, generalId: enemy.id, outcome, gender: enemy.gender,
        personality: personalityTypeOf(enemy as unknown as Parameters<typeof personalityTypeOf>[0]),
        locale: services().i18n.currentLocale, random: () => services().session.randomSource(),
      });
      if (lines.length === 0) return;
      const i18n = services().i18n;
      // 全屏演出占用登記簿（演出期間橫幅與提示讓路；點完或拋錯都會釋放）
      await battleOverlayArbiter().holdOpen(FULLSCREEN_STORY_LAYER, () => {
        const stage = new EnemyLastWordsStage(this.scene.node);
        this._lastWordsStage?.dispose();
        this._lastWordsStage = stage;
        return stage.play({
          generalId: enemy.id, name: enemy.name, lines,
          skipLabel: i18n.t('battle.guide.skip'), tapLabel: i18n.t('ui.gacha.reveal.tap_continue'),
        });
      });
      this._lastWordsStage = null;
    } catch (error) {
      this._lastWordsStage = null;
      UCUFLogger.warn(LogCategory.BATTLE, '[BattleUIBridge] 戰後敵將台詞略過', error);
    }
  }

  /**
   * 勝利結算版面資料（PROG-2-11494）：只有真的勝利才組（非撤退、非極速決戰）；敗北、平手、撤退、極速決戰回 null 走舊版。
   * 必須在 highlights.reset() 之前呼叫（首功取自戰報重點）。組裝失敗就回 null，玩家仍看得到舊版結算。
   */
  private _buildVictoryView(data: { result: string; retreated?: boolean; cause?: string }, isFirstBattle: boolean): VictoryResultPresentation | null {
    this._victoryNextStep = null;
    if (data.result !== 'player-win' || data.retreated === true || data.cause === 'auto') return null;
    const rewards = this._victoryRewards;
    if (!rewards) return null;
    this._victoryNextStep = this._nextStepText(nextStepFactsFromRewards({ ...rewards, exp: rewards.exp.map((e) => ({ ...e, levelUp: false })) }, { isFirstBattle, retreated: false }));
    const ep = this._careerEpBefore;
    // 入帳是非同步：先放預估值（勝場 EP＋經驗折算），入帳回來由 _refreshVictoryView 換成實際值
    const after = ep === null ? null : Math.max(ep, Math.min(CAREER_EP_MAX, ep + CAREER_EP_PER_WIN + (this.ctx.teachingSpirit ? 0 : Math.floor((rewards.exp[0]?.gained ?? 0) / BATTLE_AFTERMATH_TUNING.generalExpPerEp))));
    return this._presentVictory(rewards, after, undefined);
  }

  /**
   * 本場勝利獎勵，開戰種子固定、一場只算一次；入帳與畫面都用這一份。非勝利、撤退、極速決戰回 null（走戰後獎懲預設值）。
   * 必須在 highlights.reset() 之前呼叫（首功取自戰報重點）。
   */
  /** 敵軍折損比例＝擊破隊數／（擊破＋場上還活著的敵隊） */
  private _enemyLossRatio(kills: number): number {
    const alive = Array.from(this.ctx.ctrl?.state.units.values() ?? []).filter((u) => u.faction === Faction.Enemy && !u.isDead()).length;
    return kills + alive > 0 ? kills / (kills + alive) : 0;
  }

  private _computeVictoryRewards(result: string, cause: string | undefined, sortie: SortieSummary | null): VictoryRewards | null {
    if (result !== 'player-win' || cause === 'auto') return null;
    try {
      const pg = this.ctx.pg;
      const eg = this.ctx.ctrl?.state?.getGeneral(Faction.Enemy) ?? this.ctx.eg;
      const top = this.highlights.topUnit();
      const battle = services().battle;
      const roster = services().session.roster.find((g) => g.id === pg?.id);
      this._careerEpBefore = typeof roster?.ep === 'number' ? roster.ep : null;
      // 結算三人區段：參謀官（strategist）、後勤官（deputy）；精力戰後值取自戰場副將寫回表，沒寫回就與戰前相同
      const support = pg ? services().session.getSortieSupportSummary(pg.id) : null;
      const deputyAfter = this.ctx.ctrl?.getDeputyVitalityAfterBattle() ?? {};
      this._sortieTrio = { staff: support?.strategist?.id ?? null, logistics: support?.deputy?.id ?? null, vitality: {} };
      for (const id of [this._sortieTrio.staff, this._sortieTrio.logistics]) {
        const before = id ? services().session.roster.find((g) => g.id === id)?.vitality : undefined;
        if (id && typeof before === 'number') this._sortieTrio.vitality[id] = { before, after: deputyAfter[id] ?? before };
      }
      const facts = buildVictoryBattleResult({
        outcome: 'win',
        commanderId: pg?.id,
        commanderAlive: pg ? !pg.isDead() : false,
        turn: battle.getSnapshot().turn,
        turnLimit: battle.getTurnLimit(),
        enemyCommandersSlain: eg && eg.isDead() ? 1 : 0,
        // 戰報首功只有武將名，對得上出戰主將才給首功加成
        mvpGeneralId: pg && top && top.name === pg.name ? pg.id : undefined,
        lostTroopsRate: lostTroopsRateOf(sortie),
        bossOrInvasionWin: false,
        cityCaptured: false,
      });
      const rewards = computeVictoryRewards(facts, victoryResultConfigJson as unknown as BattleVictoryResultConfig, { seed: this._battleRewardSeed });
      return payableRewards(rewards, { teaching: Boolean(this.ctx.teachingSpirit), commanderInRoster: roster !== undefined });
    } catch (error) {
      UCUFLogger.error(LogCategory.BATTLE, '[BattleUIBridge] 勝利獎勵計算失敗，改用戰後獎懲預設值', error);
      return null;
    }
  }

  /** 入帳回來：把已開或待開的勝利畫面換成實際入帳值；已換下一場就不動 */
  private _refreshVictoryView(rewards: VictoryRewards | null, settlement: BattleRecordResult, rankUpTitle?: string): void {
    if (!rewards || rewards !== this._victoryRewards) return;
    const granted = settlement.aftermath ? rewardsAsGranted(rewards, settlement.aftermath) : { rewards, capped: undefined };
    const ep = services().session.roster.find((g) => g.id === this.ctx.pg?.id)?.ep ?? null;
    const maxSlots = (victoryResultConfigJson as unknown as BattleVictoryResultConfig).loot.maxVisibleSlots;
    const shown = rewardsWithExtras(granted.rewards, settlement, this.ctx.pg?.id ?? null, maxSlots);
    const view = this._presentVictory(shown, ep, granted.capped, rankUpTitle);
    if (view) this.ctx.resultPopup?.updateVictoryView?.(view);
  }

  private _presentVictory(rewards: VictoryRewards, epAfter: number | null, capped: ReadonlySet<string> | undefined, rankUpTitle?: string): VictoryResultPresentation | null {
    try {
      const pg = this.ctx.pg;
      const config = victoryResultConfigJson as unknown as BattleVictoryResultConfig;
      const t = (key: string, params?: Record<string, string | number>): string => {
        let text = hlTranslate(key, VICTORY_TEXT_FALLBACK[key] ?? key);
        for (const [name, value] of Object.entries(params ?? {})) text = text.split(`{${name}}`).join(String(value));
        return text;
      };
      const names = {
        general: (id: string) => (pg && id === pg.id ? pg.name : id),
        item: (id: string) => resolveItemDisplayName(id, t, itemDefOf(id)?.name ?? (id === 'mentorTickets' ? services().i18n.tr('item.name.mentorTickets', '教官券') : null)),
      };
      // 沒有功業資料的武將沒有可入帳的成長，經驗列不顯示
      const before = this._careerEpBefore;
      const careerEp = pg && before !== null && epAfter !== null ? { [pg.id]: { before, after: epAfter } } : {};
      const trio: VictoryTrioInput[] = pg ? [{ generalId: pg.id, role: 'commander' }] : [];
      const sup = this._sortieTrio;
      if (sup.staff) trio.push({ generalId: sup.staff, role: 'staff', vitality: sup.vitality[sup.staff] });
      if (sup.logistics) trio.push({ generalId: sup.logistics, role: 'logistics', vitality: sup.vitality[sup.logistics] });
      return buildVictoryResultPresentation({ ...rewards, exp: rewards.exp.filter((e) => careerEp[e.generalId]) }, config, names, t, pg?.id ?? null, { careerEp, capped, rankUpTitle, trio });
    } catch (error) {
      UCUFLogger.error(LogCategory.BATTLE, '[BattleUIBridge] 勝利結算資料組裝失敗，改走舊版結算', error);
      return null;
    }
  }

  /**
   * 結算「下一步建議」文字（PROG-2-11603）：勝利、戰敗共用 VictoryNextStepHint 規則與 JSON；
   * 沒命中規則或翻譯缺鍵回 null（不顯示，不拿鍵名充數）。
   */
  private _nextStepText(facts: NextStepFacts): string | null {
    const key = resolveNextStepHint(facts);
    if (!key) return null;
    const text = hlTranslate(key, '');
    return text && text !== key ? text : null;
  }

  /** 依勝負挑出本場結算的下一步建議；勝利版面資料由 _buildVictoryView 先算好 */
  private _resolveNextStep(data: { result: string; retreated?: boolean }, diagnosis: readonly DefeatReason[], isFirstBattle: boolean): string | null {
    const retreated = data.retreated === true;
    if (data.result === 'player-win') return this._victoryNextStep;
    if (data.result === 'enemy-win') return this._nextStepText(nextStepFactsFromDefeat(diagnosis, { isFirstBattle, retreated }));
    return this._nextStepText({ isFirstBattle, outcome: 'draw', retreated, stars: 0, leveledUp: false, gainedNewItem: false });
  }

  private _presentBattleEnded(data: { result: string; retreated?: boolean; timeUp?: boolean; cause?: string; timeUpVerdict?: TimeUpVerdict }, relief: ResultReliefView | null, lastWordsDone = false): void {
    this._lastEndedPayload = { result: data.result, retreated: data.retreated, cause: data.cause };
    // 戰鬥結束：自動代打一併收掉並讓按鈕恢復（不提示，結算彈窗會接手）
    // 只有真的分出勝負才收（PROG-2-9712）：非終局的通知不該把自動代打靜默關掉
    if (data.result !== 'ongoing' && this.autoPlay.stop()) this._syncAutoButton();
    if (this.duelCapture) { this.duelCapture.ended = data; return; }
    // 戰後敵將台詞：敵將沒死就先說 2～3 句（點泡泡可跳過），說完才出結算視窗
    if (!lastWordsDone) {
      const enemy = this.ctx.ctrl?.state.getGeneral(Faction.Enemy);
      const outcome = enemyLastWordsOutcomeOf(data.result);
      if (enemy && outcome && !enemy.isDead()) {
        const epoch = this._battleEpoch;
        this._pendingSettle = { result: data.result, cause: data.cause, relieved: relief !== null };
        void this._playEnemyLastWords(enemy, outcome).then(() => {
          if (epoch === this._battleEpoch) this._presentBattleEnded(data, relief, true);
        });
        return;
      }
    }
    this._pendingSettle = null;
    const c = this.ctx;
    const effectKey = resolveBattleResultEffectKey(data.result);
    if (effectKey) {
      playBattleFlowEffectAtBoardCenter(services().effect, c.boardRenderer, effectKey, data.result === 'draw' ? 1.6 : 1.8);
    }
    // 勝敗音效（PROG-2-9357）：平手不播
    if (data.result === 'player-win') playBattleAudio(BATTLE_AUDIO_CUE.battleVictory);
    else if (data.result === 'enemy-win') playBattleAudio(BATTLE_AUDIO_CUE.battleDefeat);
    setBattleBgmResult(data.result); // PROG-2-10134：戰場 BGM 換勝利／敗北曲，平手淡出
    this.appendLog(battleEndLogLine(data.result, hlTranslate));
    // 援兵改判要在戰報留一筆，玩家事後翻戰報才知道這場為什麼贏（PROG-2-10593）
    if (relief) this.appendLog(relief.summary);
    this.hideEnemyThinkingPanel();
    // 結算寫回與結果彈窗互相隔離（PROG-2-9404）：寫回名冊丟錯、或彈窗掛載失敗（畫面規格下載 404）都不能讓玩家看不到結果
    // 首戰要在結算寫回（會把 firstBattleCleared 設成 true）之前判定
    const isFirstBattle = !services().session.firstBattleCleared;
    let details: string[] = [];
    try { details = this._settleRosterBattle(data.result as BattleResult, data.cause, relief !== null); }
    catch (error) { UCUFLogger.error(LogCategory.BATTLE, '[BattleUIBridge] 戰後結算寫回失敗，仍顯示結果彈窗', error); }
    // 回合用盡而獲勝（教學戰）：補一行說明，免得玩家不知道為什麼突然贏了
    // 依戰果判定（PROG-2-9423）：寫出雙方戰果百分比，玩家才知道差多少
    if (data.timeUpVerdict) details.unshift(timeUpVerdictLine(data.timeUpVerdict, services().battle.getTimeUpJudgement(), hlTranslate));
    else if (data.timeUp === true && data.result === 'player-win') {
      details.unshift(`${hlTranslate('battle.timeup.enemy_head', '敵軍久攻不下')}：${hlTranslate('battle.timeup.enemy_body', '鳴金退兵。')}`);
    }
    // 軍師敗因診斷（PROG-2-9712）：放在明細最前面；「再打」會帶著它的提醒
    const diagnosis = this._diagnoseDefeat(data);
    this._defeatAdvice = diagnosis[0] ?? null;
    details.unshift(...defeatDiagnosisLines(diagnosis, hlTranslate));
    c.resultPopup?.setAmiCard?.(this._buildAmiDefeatCard(data));
    this._freeRetryActive = false;
    this._defeatStats = BattleUIBridge._emptyDefeatStats();
    // 年終守城不可重打（PROG-2-9426）：守方是玩家時藏起「再戰一次」
    c.resultPopup?.setReplayAllowed?.(this.ctx.ctrl?.state.siegeDefender !== Faction.Player && !this.ctx.personalSortie);
    // 戰報重點（PROG-2-10137）：首功、最強技能、勝敗原因三行；完整明細收進「展開」
    const outcome = data.result === 'player-win' ? 'victory' : data.result === 'enemy-win' ? 'defeat' : 'stalemate';
    // 援兵救場：解圍標題、敗因直接展開，且不列勝因（PROG-2-10601）
    c.resultPopup?.setRelief?.(relief);
    // 勝利結算版面（PROG-2-11494）：勝利且資料齊才切新版，其餘 null 走舊版
    c.resultPopup?.setVictoryView?.(this._buildVictoryView(data, isFirstBattle));
    c.resultPopup?.setNextStep?.(this._resolveNextStep(data, diagnosis, isFirstBattle));
    const featRows = this._feats?.settle(data.result, relief !== null, data.cause) ?? [];
    c.resultPopup?.setHighlights?.([...featRows, ...buildBattleHighlights(this.highlights, this._lastPerformance, outcome, data.retreated === true, hlTranslate, relief !== null, data.cause === 'time-up')]);
    this.highlights.reset();
    const popup = c.resultPopup;
    const generalId = c.pg?.id;
    const showPopup = () => {
      void Promise.resolve(popup?.showResult(data.result as any, details.length > 0 ? details.join('\n') : undefined, generalId, data.retreated === true, data.cause))
        .then(() => { this._resultShown = true; this._presentGearOffer(); })
        .catch((error) => UCUFLogger.error(LogCategory.BATTLE, '[BattleUIBridge] 結果彈窗顯示失敗', error));
    };
    // 勝敗那一拍（PROG-2-9427）：先打全畫面勝敗橫幅停一拍再開結算窗，停頓期間預載主將頭像；玩家主動撤退照舊立即開
    if (shouldHoldBeforeResult(data)) {
      popup?.preloadAvatar?.(generalId);
      const banner = battleResultBannerOf(data.result, data.retreated === true, relief?.title, this._bannerTranslate);
      if (banner) {
        const [r, g, b, a] = banner.rgba;
        c.deployRuntime?.showTurnBanner?.(banner.text, new Color(r, g, b, a), BATTLE_RESULT_BEAT.bannerSec, 'result');
      }
      this._scheduleResultBeat(showPopup);
    } else {
      showPopup();
    }
    c.boardRenderer?.clearDeployHint();
    c.hud?.clearPersistentStatus();
    c.hud?.clearSceneGambitBadge();
    this.refreshBattleViews();
    c.combatVisualQueue.length = 0;
    c.isDrainingCombatVisual = false;
    c.isAdvancingTurn = false;
    // 敵方回合中分出勝負時 finalizeAdvance 會因 isAdvancingTurn=false 提早返回，這裡要自己還原 1.5 倍速（PROG-2-9414）
    setEnemyTurnPlayback(false);
    c.isDuelPanelActive = false;
    if (c.deployRuntime) c.deployRuntime.node.active = false;
  }

  /** 排定停頓後開結算窗；同一時間只留一個待開的結算窗 */
  private _scheduleResultBeat(show: () => void): void {
    this._cancelResultBeat();
    this._pendingResultShow = show;
    this._resultBeatTimer = setTimeout(() => { this._flushResultBeat(); }, BATTLE_RESULT_BEAT.popupDelayMs);
  }

  /** 有待開的結算窗就立即開出來；回傳是否真的開了 */
  private _flushResultBeat(): boolean {
    const show = this._pendingResultShow;
    this._cancelResultBeat();
    if (!show) return false;
    show();
    return true;
  }

  private _cancelResultBeat(): void {
    if (this._resultBeatTimer !== null) clearTimeout(this._resultBeatTimer);
    this._resultBeatTimer = null;
    this._pendingResultShow = null;
  }

  /** 把單位受傷事件餵給特定動作偵測；攻方兵種與站位地形從戰場狀態查 */
  private _observeSpecialActionHit(data: UnitDamagedPayload): void {
    const ctrl = this.ctx.ctrl;
    if (!ctrl) return;
    this.specialActions.observeUnitHit(toUnitHitObservation(data, {
      unitType: (unitId) => ctrl.state.units.get(unitId)?.type ?? null,
      isGeneralUnit: (unitId) => unitId === ctrl.playerGeneralUnitId || unitId === ctrl.enemyGeneralUnitId,
      terrainAt: (lane, depth) => ctrl.state.getCell(lane, depth)?.terrain ?? null,
    }));
  }

  /**
   * 戰後結算寫回名冊（精力、戰績、功勳、城市兵源與糧草）並擲覺醒；名冊裡沒有的內建武將會被略過。
   * 回傳給結果彈窗的結算摘要行（出征軍勢六項 + 本場戰績）；內建 demo 戰鬥只有本場戰績（擊殺、回合，PROG-2-1871）。
   */
  /** 撿到裝備的二選一：結算窗開好、入帳也回來了才彈（?gearDrop=1） */
  private _gearOffer: BattleRecordResult['gearOffer'] | null = null;
  private _resultShown = false;

  private _presentGearOffer(): void {
    const offer = this._gearOffer;
    const node = this.ctx.resultPopup?.node;
    const host = node?.parent ?? node;
    if (!offer || !this._resultShown || !host?.isValid) return;
    this._gearOffer = null;
    openGearDropChoice(host, offer, () => services().session.claimBattleGearSecond());
  }

  /** 上一場入帳還沒寫完的那一筆；null＝沒有要等的 */
  private _landing: Promise<void> | null = null;
  /** 再戰最多等這麼久（毫秒）；要比 GameSession.battleSaveHoldMs 長 */
  public replayWaitMs = 8000;

  /**
   * 再戰／免費重打之前呼叫：null＝不用等（照舊同步往下走）。
   * 否則開等待窗擋住按鈕，回 true 才可清暫存重開；逾時回 false 並留說明窗，暫存不動。
   */
  public replayGate(): Promise<boolean> | null {
    const landing = this._landing;
    const session = services().session;
    if (!battleResumeEnabled() || (!landing && !session.battleClaimUnsaved)) return null;
    const close = this._openReplayNotice('waiting');
    return new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (landed: boolean): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        close();
        if (!landed) this._openReplayNotice('timeout');
        resolve(landed);
      };
      // 結算還沒回來就一直等（超過時限由擋畫面提示接手）；只有寫不進去才回失敗
      const timer = setTimeout(() => { if (!session.battleSettling) finish(false); }, this.replayWaitMs);
      // 等結算跑完還不算：要確定寫進存檔，寫不進去就不可清暫存重開
      void (landing ?? Promise.resolve()).then(() => session.flushBattleClaim?.()).then(() => finish(true), () => finish(false));
    });
  }

  private _openReplayNotice(kind: 'waiting' | 'timeout'): () => void {
    const node = this.ctx.resultPopup?.node;
    const host = node?.parent ?? node;
    if (!host?.isValid) return () => undefined;
    const waiting = kind === 'waiting';
    const key = `battle.replay-${kind}.${++this._replayNotices}`;
    showConfirmModal(host, {
      touch: true,
      key,
      title: hlTranslate('ui.save', '儲存'),
      body: waiting ? hlTranslate('ui.battle_resume.saving', '正在記下上一場戰果，請稍候…') : hlTranslate('ui.battle_resume.failed', '剛才沒有成功，請再試一次。'),
      buttons: waiting ? [] : [{ label: hlTranslate('ui.close', '關閉'), primary: true }],
    });
    // 轉向會重建同名視窗，收的時候依名字找
    return () => { host.getChildByName(confirmModalNodeName(key))?.destroy(); };
  }
  private _replayNotices = 0;

  private _showRestartFailed(button: string, onClick?: () => void): void {
    const node = this.ctx.resultPopup?.node;
    const host = node?.parent ?? node;
    if (!host?.isValid) { onClick?.(); return; }
    showConfirmModal(host, {
      touch: true,
      key: `battle.restart-failed.${++this._replayNotices}`,
      title: hlTranslate('battle.restart.failed_title', '重新開戰失敗'),
      body: hlTranslate('ui.battle_resume.failed', '剛才沒有成功，請再試一次。'),
      buttons: [{ label: button, primary: true, onClick }],
    });
  }
  public stuckNoticeMs = BATTLE_STUCK_MS;

  /**
   * 戰鬥結束的寫回。沒走到入帳就離開（免費重打戰敗、缺主將、中途丟錯）時，這裡清掉中途暫存，
   * 否則大廳會一直問要不要接回；有入帳的那條等 recordBattle 完成才清。
   */
  private _settleRosterBattle(result: BattleResult, cause?: string, relieved = false): string[] {
    let handedOff = false;
    try {
      return this._writeBackBattle(result, cause, () => { handedOff = true; }, relieved);
    } finally {
      // 別的分頁接手時 onBattleSettling 回 false，不清
      if (!handedOff) { const done = this.onBattleSettling?.(); if (done) done(); }
    }
  }

  private _writeBackBattle(result: BattleResult, cause: string | undefined, onRecording: () => void, relieved: boolean): string[] {
    this._victoryRewards = null;
    this._careerEpBefore = null;
    this._gearOffer = null;
    this._resultShown = false;
    const actions = this.specialActions.finish(result);
    this.specialActions.reset();
    const performance = this.performance.snapshot();
    this._lastPerformance = performance;
    this.performance.reset();
    // 阿米免費重打戰敗（PROG-2-10322）：不寫回兵源糧草、體力與戰績統計；打贏照常結算獎勵
    if (skipSettlementForFreeRetry(this._freeRetryActive, result)) return [formatPerformance(performance, services().battle.getSnapshot().turn, this._lineTranslate)];
    const fieldSortie = this.ctx.ctrl?.finishSortie(services().session.military.cityTroops, services().session.military.recruitRegen) ?? null;
    // QA 預覽的模擬帳本（PROG-2-9711）只顯示戰況，不寫回存檔兵源糧草、不觸發擒將
    const previewSortie = this.ctx.ctrl?.isPreviewSortie() ?? false;
    const sortie = previewSortie ? null : fieldSortie;
    // 主戰場UI規格書 §4.2：結算一律顯示本場擊殺數與回合數（PROG-2-1871）
    const recap = formatPerformance(performance, services().battle.getSnapshot().turn, this._lineTranslate);
    // 第一年擋換季的劇情關輸了不扣兵源糧草（GameSession.recordBattle），不列消耗明細
    const freeRetry = services().session.isFreeRetryStoryLoss(this.ctx.encounterId ?? undefined, result);
    const details = freeRetry ? [this._lineTranslate('battle.log.season_gate_free_retry', '這一仗輸了不扣任何東西，可以馬上再打'), recap]
      : fieldSortie ? [...formatSortieSummary(fieldSortie, this._lineTranslate), recap] : [recap];
    // 戰後結算視窗的關卡回收摘要（關卡設計 §I-2，PROG-2-1857）；平手照常入帳
    details.push(...salvageSummaryLines(this.ctx.ctrl?.state.stageSalvage, result !== 'enemy-win'));
    for (const line of details) this.appendLog(line);
    const pgId = this.ctx.pg?.id;
    if (!pgId) return details;
    if (actions.length > 0) {
      this.appendLog(hlTranslate('battle.log.special_actions', '戰場特定動作：{0}', actions.map(specialActionDisplayName).join('、')));
    }
    const specialActions = actions.length > 0 ? { [pgId]: actions } : undefined;
    const stageId = this.ctx.encounterId ?? undefined;
    const deployedTallyIds = this.ctx.ctrl?.deployedTallyIds ?? [];
    // 戰鬥結束時主將的精力（已扣奧義成本）是結算的基準，戰後再扣 30（PM 裁定，2026-10-14）
    const battleVitality = this.ctx.ctrl?.state.playerGeneral?.vitality;
    // 副將放奧義扣的是自己的精力：一併寫回，但不收主將的出戰消耗（使用者裁決 2026-12-22）
    const vitalityAfterBattle = { ...(this.ctx.ctrl?.getDeputyVitalityAfterBattle() ?? {}), ...(battleVitality !== undefined ? { [pgId]: battleVitality } : {}) };
    const pgUnit = this.ctx.ctrl?.state.playerGeneral;
    const hpRatioAfterBattle = pgUnit && pgUnit.maxHp > 0 ? { [pgId]: pgUnit.currentHp / pgUnit.maxHp } : undefined;
    // inBattleFame：戰中入帳的名聲（不含單挑，戰後結算已有）；戰場外接好之前 recordBattle 不認這一欄，先用變數帶過去（PROG-2-9395）
    const inBattleFameGain = this.ctx.ctrl?.getInBattleFameForRecord(Faction.Player) ?? 0;
    const inBattleFame = inBattleFameGain > 0 ? { [pgId]: inBattleFameGain } : undefined;
    // encounterEnemyGeneralId：敵方君主（這一場的敵主將），被擒處置用他的數值（PROG-2-9140）
    // 守城戰（PROG-2-9425）：守方是玩家時，勝利另加民心、失敗走守城戰敗；我方主將倒下視為武將全滅（大敗）
    // 天下戰事守城戰：戰場照守城打，結算不算年終守城
    const lordWarId = this.ctx.lordWarId;
    const lordWar = lordWarId && this.ctx.ctrl ? {
      warId: lordWarId, enemyLossRatio: this._enemyLossRatio(performance.kills ?? 0),
      foodLossRatio: this.ctx.ctrl.defenseBattle.lordWarFoodLossRatio, foodLossMax: this.ctx.ctrl.defenseBattle.lordWarFoodLossMax,
    } : undefined;
    const defense = !lordWar && this.ctx.ctrl?.state.siegeDefender === Faction.Player
      ? { moraleOnVictory: this.ctx.ctrl.defenseBattle.moraleOnVictory, playerGeneralsDown: pgUnit?.isDead() ?? false, defeatMoraleDelta: this.ctx.ctrl.defenseBattle.defeatMoraleDelta, routPopulationLossRatio: this.ctx.ctrl.defenseBattle.routPopulationLossRatio }
      : null;
    const victoryRewards = this._computeVictoryRewards(result, cause, fieldSortie);
    this._victoryRewards = victoryRewards;
    const battleOptions = { victoryGrant: victoryRewards ? victoryGrantOf(victoryRewards) : null, battleClaimId: `battle-${this._battleRewardSeed}`, specialActions, sortie, performance: { [pgId]: performance }, stageId, deployedTallyIds, vitalityAfterBattle, hpRatioAfterBattle, stageSalvage: this.ctx.ctrl?.state.stageSalvage, teachingSpirit: this.ctx.teachingSpirit, duelOutcomes: this.duelOutcomes, generalCaptures: this.generalCaptures, encounterEnemyGeneralId: this.ctx.eg?.id ?? null, inBattleFame, defense, lordWar, ...(gearDropOn() ? { gearDrop: true } : {}), ...(prisonerGearOn() ? { prisonerGear: true } : {}),
      ...(this.ctx.personalSortie ? { personalSortie: { ...this.ctx.personalSortie, withdrawn: this._lastEndedPayload?.retreated === true } } : {}) };
    // 首敗援兵改判勝利（doc_spec_1544 §1）：我方主將只是撤下休整，戰中記下的被擒、單挑陣亡不入帳
    if (relieved) {
      battleOptions.generalCaptures = this.generalCaptures.filter((c) => c.capturedFaction !== Faction.Player);
      battleOptions.duelOutcomes = this.duelOutcomes.map((e) => (e.loser === Faction.Player ? { ...e, killed: false } : e));
    }
    // 另一個分頁已接走這一場：本頁不入帳（含盟軍結算）
    const settled = this.onBattleSettling?.();
    if (settled === false) {
      const taken = hlTranslate('ui.battle_resume.taken_over', '這一場已由另一個分頁接手，本頁不結算。');
      this.appendLog(taken);
      this.ctx.deployRuntime?.showToast(taken, 5);
      return [taken];
    }
    // 抓敵將會自己存檔：確認本頁可以結算才抓
    // 親自指揮出征：同一場重複回報不可再抓下一位
    const recaptured = !!this.ctx.personalSortie && services().session.lastBattleClaimId === battleOptions.battleClaimId;
    if (result === 'player-win' && sortie && !recaptured) this._captureEnemyGeneral();
    // 盟軍援兵戰後結算（doc_spec_1596 §6）：有邀請盟軍才結算，寫冷卻、休養與邦交變化
    const allyRef = this.ctx.ctrl?.getAllyAidRef();
    // 結算結果要回到結算彈窗（原本丟掉，周瑜等盟軍不會出現在彈窗）
    // 必須同步放進 details：結算窗在 recordBattle 之前就會開，之後才 appendDetails 會被開窗時的 details 蓋掉（QA 12/13 項2）
    const settleAlly = (): void => {
      if (!allyRef || !this.ctx.ctrl) return;
      const allySettled = services().session.settleAllyAidFromBattle(allyRef, this.ctx.ctrl.getAllyAidReport(), result === 'player-win' ? 'win' : 'lose');
      const allyAidSettleLine = formatAllyAidSettleLine(allyRef.generalName, allySettled, hlTranslate);
      this.appendLog(allyAidSettleLine);
      details.push(allyAidSettleLine);
    };
    // 盟軍結算自己會存檔：戰鬥接續開著時排到入帳開始之後，併進同一次落盤（否則接回重結算會套兩次）
    const holdAlly = battleResumeEnabled();
    if (!holdAlly) settleAlly();
    // 升將階提示：只讀結算途中發出的 GeneralRankPromoted（不改結算），結算回來時取本場最高一階
    const rankUp = new RankUpSubscription([pgId], `battle-${this._battleRewardSeed}`);
    rankUp.start();
    const offRankUp = services().event.on(GAME_SESSION_EVENTS.GeneralRankPromoted, (p: { generalId: string; rank: number }) => rankUp.feed(p));
    let rankUpTitle: string | undefined;
    const recording = services().session.recordBattle([pgId], result, battleOptions).finally(() => {
      offRankUp();
      rankUpTitle = rankUp.text((key) => hlTranslate(key, key));
      rankUp.stop();
    });
    onRecording();
    const landing = recording.then(() => undefined, () => undefined);
    this._landing = landing;
    watchBattleSettlement(recording, () => this.ctx.resultPopup?.node?.parent ?? this.ctx.resultPopup?.node ?? null, this.stuckNoticeMs);
    void landing.then(() => { if (this._landing === landing) this._landing = null; });
    if (holdAlly) settleAlly();
    void recording.then((settlement) => {
      // 結算已寫進存檔（含場次編號）才清暫存：中途關頁還接得回來，不會重複入帳
      if (!services().session.battleClaimUnsaved) settled?.();
      this._refreshVictoryView(victoryRewards, settlement, rankUpTitle);
      this._gearOffer = settlement.gearOffer ?? null;
      this._presentGearOffer();
      this._tellPrisonerGear();
      // 主將被擒的君主處置結果（PROG-2-9140）：寫進戰報並加進結算細項
      const captureLines = (settlement.captureNotices ?? []).map((line) => formatTallyLine(line, this._tallyTranslate));
      for (const line of captureLines) this.appendLog(line);
      if (captureLines.length > 0) this.ctx.resultPopup?.appendDetails?.(captureLines);
      const entry = settlement.entries[0];
      if (entry) {
        const epPart = entry.epGained > 0 ? hlTranslate('battle.log.vitality_settle_ep', '，EP +{0}', entry.epGained) : '';
        this.appendLog(hlTranslate('battle.log.vitality_settle', '{0} 精力 {1}→{2}，功勳 +{3}{4}', this.ctx.pg?.name ?? pgId, entry.vitalityBefore, entry.vitalityAfter, entry.meritGained, epPart));
        const milestoneLines = entry.newMilestones.flatMap((milestone) =>
          milestoneAnnouncementLines(milestone, this.ctx.pg?.name ?? pgId, key => services().i18n.t(key)));
        for (const line of milestoneLines) this.appendLog(line);
        if (milestoneLines.length > 0) this.ctx.resultPopup?.appendDetails?.(milestoneLines);
      }
      // 救治傷兵、陣亡兩列（PROG-2-11831）：用實際入帳值，接在兵力列之後、獎懲之前
      if (settlement.sortieLossApplied) {
        const lossLines = formatSortieLossLines(settlement.sortieLossApplied, this._lineTranslate);
        for (const line of lossLines) this.appendLog(line);
        this.ctx.resultPopup?.appendDetails?.(lossLines);
      }
      // 第一場仗教官券（PROG-2-12389）：與開局券湊成一次十連，告訴玩家可以去教官池
      if ((settlement.firstBattleTickets ?? 0) > 0) {
        const ticketLine = hlTranslate('battle.result.firstBattleTickets', '教官券 ×{0}，可以去教官池十連', settlement.firstBattleTickets ?? 0);
        this.appendLog(ticketLine);
        this.ctx.resultPopup?.appendDetails?.([ticketLine]);
      }
      // 戰後獎懲（PROG-2-9149）：糧草／黃金／武將經驗／戰利品／兵源回扣／民心，寫日誌並加進結算細項
      const aftermathLines = [...(settlement.aftermath ? formatAftermathLines(settlement.aftermath, this._lineTranslate) : (settlement.aftermathLines ?? [])), ...lordDefenseLines(settlement.lordDefense, this._lineTranslate), ...personalSortieLines(settlement.personalSortie, hlTranslate)];
      for (const line of aftermathLines) this.appendLog(line);
      if (aftermathLines.length > 0) this.ctx.resultPopup?.appendDetails?.(aftermathLines);
      // 因子爆發系統 §G 覺醒提示（PROG-2-1783）
      const awakeningLines = settlement.awakenings.flatMap(factorAwakeningLines);
      for (const line of awakeningLines) this.appendLog(line);
      this.ctx.resultPopup?.appendDetails?.([...formatAwakeningReveal(settlement.awakenings, awakeningTr), ...awakeningLines]);
      if (settlement.awakenings.length > 0) {
        void this.ctx.resultPopup?.playAwakeningFreeze?.(awakeningFreezeTitles(settlement.awakenings, awakeningTr), AWAKENING_FREEZE_TIMING);
      }
      // 因子階段解鎖（因子解鎖系統 §H，PROG-2-1779）
      const phaseLines = settlement.discovery ? discoveryPhaseUnlockLines(settlement.discovery) : [];
      for (const line of phaseLines) this.appendLog(line);
      if (phaseLines.length > 0) this.ctx.resultPopup?.appendDetails?.(phaseLines);
      const tallyNotices = services().session.consumeTallyNotices(this._tallyTranslate);
      for (const line of tallyNotices) this.appendLog(line);
      if (tallyNotices.length > 0) this.ctx.resultPopup?.appendDetails?.(tallyNotices);
      // 雙卡結算（SPI-12，PROG-2-2084）：名將陣亡時英靈卡定格數值與虎符適性，接在虎符提示後
      const dualCardLines = services().session.consumeDualCardSettlementLines(this._tallyTranslate);
      for (const line of dualCardLines) this.appendLog(line);
      if (dualCardLines.length > 0) this.ctx.resultPopup?.appendDetails?.(dualCardLines);
      // 地窖保護（ECO-06，PROG-2-1342）：戰敗時糧草被保底，寫日誌並加進結算細項
      const cellar = cellarProtectionText(services().session.lastCellarProtectedFood);
      if (cellar) {
        this.appendLog(cellar);
        this.ctx.resultPopup?.appendDetails?.([cellar]);
      }
    }).catch((error) => {
      UCUFLogger.warn(LogCategory.BATTLE, '[BattleUIBridge] 戰後結算寫回名冊失敗', error);
    });
    return details;
  }

  /** 戰勝後俘虜敵將，進待處置清單（四選一在大廳處置；試用傭兵豁免）（PROG-2-0073） */
  private _captureEnemyGeneral(): void {
    const egId = this.ctx.eg?.id;
    const encounterId = this.ctx.encounterId;
    if (!egId && !encounterId) return;
    // 關卡資料有指定俘虜名單就照名單遞補（敵方主將撤走不被俘），沒指定維持俘虜敵方主將（PROG-2-12381）
    // 哪種戰鬥抓得到敵將由 data/capture-rules 決定；讀不到用同值的預設
    const rules = services().resource.loadJson<unknown>('data/capture-rules', { tags: ['battle'] })
      .then((raw) => ({ kinds: parseCaptureRules(raw), chance: parseCaptureChance(raw) }), () => ({ kinds: DEFAULT_CAPTURE_RULES, chance: DEFAULT_CAPTURE_CHANCE_PERCENT }));
    // 親自指揮：打贏不一定抓得到；戰場上已經生擒的敵主將照抓（畫面講過他被擒了）
    const claimId = this.ctx.personalSortie ? `battle-${this._battleRewardSeed}` : null;
    const takenOnField = claimId !== null && this.generalCaptures.some((c) => c.capturedFaction !== Faction.Player && !c.tutorial);
    void Promise.all([encounterId ? loadEncounter(encounterId) : Promise.resolve(null), rules])
      .then(([encounter, captureRules]) => {
        if (!captureRules.kinds[captureBattleKindOf(encounter, !!encounterId && isExtremeStage(encounterId))]) {
          // 抓不到的戰鬥：原本會抓到人的話，改給替代獎勵（虎符、回大廳問頓悟）
          this._settleBlockedCapture(captiveCandidateIds(encounter, egId ?? null));
          return null;
        }
        if (claimId !== null && !takenOnField && !rollCapture(services().session.clanUuid, claimId, captureRules.chance)) {
          if (captiveCandidateIds(encounter, egId ?? null).length > 0) {
            const line = hlTranslate('battle.pow.escaped', '敵將脫身走了，這一仗沒抓到人');
            this.appendLog(line);
            this.ctx.resultPopup?.appendDetails?.([line]);
          }
          return null;
        }
        return captureFirstAvailable(captiveCandidateIds(encounter, egId ?? null), async (id) => {
          const config = await loadGeneralConfig(id);
          return config ? services().session.capturePrisoner(config, undefined, prisonerGearOn()) : null;
        });
      })
      .then((captured) => captured?.result ?? null)
      .then((record) => {
        if (!record) return;
        this._tellPrisonerGear();
        // 四選項文字在 View 層依語系組裝（核心 powOptionLabels 只有繁中）
        const opts = record.options;
        const labels = [
          hlTranslate('battle.pow.persuade', '勸降（成功率 {0}%）', opts.persuadeRate),
          hlTranslate('battle.pow.recruit', '招募（消耗 {0} 黃金 + {1} 城市兵源）', opts.recruitCost.gold, opts.recruitCost.troops),
          hlTranslate('battle.pow.imprison', '無期徒刑（每季獲得情報）'),
          hlTranslate('battle.pow.release', '放走（獲得 {0} 名聲）', opts.releaseFame),
        ];
        this.appendLog(hlTranslate('battle.log.prisoner_line', '俘虜 {0}：{1}、{2}、{3}、{4}', record.targetName, ...labels));
      })
      .catch((error) => {
        UCUFLogger.warn(LogCategory.BATTLE, '[BattleUIBridge] 俘虜敵將失敗', error);
      });
  }

  /** 抓到人繳獲裝備：跳一句提示並寫進戰報（?prisonerGear=1） */
  private _tellPrisonerGear(): void {
    const lines = [...showPrisonerGearNotices(services().session.consumePrisonerGearNotices()), ...services().session.takeGearReleaseNotices()];
    for (const line of lines) this.appendLog(line);
    // 戰場上的提示條不一定看得到、戰報又被結算窗蓋住：結算窗裡也列一行
    if (lines.length > 0) this.ctx.resultPopup?.appendDetails?.(lines);
  }

  private _settleBlockedCapture(candidateIds: readonly string[]): void {
    // 舊地新戰沿用原關重打的獎勵：敵將換人也不另發天生虎符
    const grantTally = !parseRematchId(this.ctx.encounterId ?? '');
    void captureFirstAvailable(candidateIds, async (id) => {
      const config = await loadGeneralConfig(id);
      return config ? services().session.onBlockedCapture(config, grantTally) : null;
    })
      .then((blocked) => {
        const tallyName = blocked?.result.tallyName;
        if (tallyName) this.appendLog(hlTranslate('battle.log.defeat_tally', '擊敗敵將，繳得虎符「{0}」', tallyName));
      })
      .catch((error) => {
        UCUFLogger.warn(LogCategory.BATTLE, '[BattleUIBridge] 俘虜替代獎勵失敗', error);
      });
  }

  /** 長按計謀鈕／奧義列（PROG-2-11160）：只估算與顯示，不施放、不扣資源 */
  private _onSkillPreviewRequested(data: { sourceType: 'tactic' | 'ultimate'; skillId?: string | null; ultimateId?: string | null }): void {
    const ctrl = this.ctx.ctrl;
    if (!ctrl || this.ctx.isAdvancingTurn || isUltCutinPlaying()) return;
    const isTactic = data.sourceType === 'tactic';
    const skillId = isTactic ? ctrl.getPlayerSeedTacticDescriptor()?.skillId : data.skillId;
    if (!skillId) return;
    const entries = ctrl.previewPlayerSkill(skillId, isTactic ? SkillSourceType.SeedTactic : SkillSourceType.Ultimate, data.ultimateId ?? undefined);
    if (!entries?.length) {
      const label = services().i18n.t(isTactic ? 'ui.battle.skill.source_tactic' : 'ui.ultimate.label');
      this.ctx.deployRuntime?.showToast(services().i18n.t('ui.battle.preview.none', label), 1.5);
      return;
    }
    this.ctx.unitRenderer?.showSkillPreview?.(entries);
    if (isTactic) this._showTacticTooltip(ctrl.getTacticTooltipSource(ctrl.getPlayerSeedTacticDescriptor()?.tacticId ?? null));
  }

  /** 長按戰法補充說明：消耗、冷卻、命中範圍形狀、目標陣營，全從戰法庫讀（PROG-2-12025） */
  private _showTacticTooltip(source: { def: CanonicalTacticDefinition; cost: number } | null): void {
    if (!source) return;
    const rows = buildTacticTooltipRows({ def: source.def, cost: source.cost, defaultCooldownTurns: DEFAULT_BATTLE_SUPPORT_ROW.defaultActiveCooldownTurns });
    if (!rows.length) return;
    const i18n = services().i18n;
    this.ctx.deployRuntime?.showToast(formatTacticTooltip(rows, (key, ...args) => i18n.t(key, ...args.map(String))), 3);
  }

  private _onUltimateSkillSelected(data: { skillId?: string | null; ultimateId?: string | null }): void {
    this._hideTileBuffInfo();
    if (!this.ctx.ctrl) return;
    if (this.ctx.isAdvancingTurn) {
      this.ctx.deployRuntime?.showToast(services().i18n.t('ui.battle.skill.flow_locked', services().i18n.t('ui.ultimate.label')), 1.8);
      return;
    }
    const skillId = data.skillId ?? null;
    if (!skillId) {
      this.ctx.deployRuntime?.showToast(services().i18n.t('ui.ultimate.unassigned_toast'), 1.5);
      return;
    }

    this.ctx.skillTargetingFlow?.beginPlayerSkillFlow(skillId, SkillSourceType.Ultimate, services().i18n.t('ui.ultimate.label'), data.ultimateId ?? undefined);
  }

  /** 點天氣小標：顯示該天氣程式實際生效的效果（一行，走 toast） */
  private showWeatherHint(weather: string | null): void {
    const text = weatherBattleHint((key, ...args) => services().i18n.t(key, ...args), weather);
    if (text) this.ctx.deployRuntime?.showToast(text, 3);
  }

  private _onGlobalBoardTouchEnd(ev: EventTouch): void {
    const loc = ev.getLocation();
    const press = this._pressAt;
    this.handleTileBuffTap(loc.x, loc.y);
    this.handleNewbieTapDeploy(press, loc.x, loc.y);
    this.handleBoardRelease(loc.x, loc.y);
  }

  /** 瞄準戰法時游標／手指移動：預覽實際命中範圍（只有瞄準中才有動作） */
  private _onGlobalBoardPointerMove(ev: EventMouse | EventTouch): void {
    const flow = this.ctx.skillTargetingFlow;
    if (!flow?.isPending || isUltCutinPlaying()) return;
    const loc = ev.getLocation();
    flow.handleSkillTargetHover?.(loc.x, loc.y);
  }

  private _onGlobalBoardMouseUp(ev: EventMouse): void {
    const loc = ev.getLocation();
    const press = this._pressAt;
    this.handleTileBuffTap(loc.x, loc.y);
    this.handleNewbieTapDeploy(press, loc.x, loc.y);
    this.handleBoardRelease(loc.x, loc.y);
  }

  /**
   * 新手首戰：短按綠色可部署格直接用選中的兵種部署（PROG-2-11416）。
   * 判斷在 decideNewbieTapDeploy；這裡只蒐集輸入並呼叫部署列既有的 selectLane + deploySelected。
   * press 在 handleTileBuffTap 內已被消耗，所以由呼叫端先取出後傳入，相容的 mouse-up 會因 press 為 null 被忽略。
   */
  private handleNewbieTapDeploy(press: { x: number; y: number } | null, screenX: number, screenY: number): void {
    const c = this.ctx;
    const runtime = c.deployRuntime;
    const state = c.ctrl?.state;
    if (!runtime || !state || !press) return;
    const cell = c.raycastBoardCell?.(screenX, screenY) ?? null;
    const action = decideNewbieTapDeploy({
      enabled: !services().session.firstBattleCleared,
      press,
      release: { x: screenX, y: screenY },
      slopPx: TILE_BUFF_TAP_SLOP_PX,
      flowBusy: isUltCutinPlaying() || !!c.skillTargetingFlow?.isPending
        || !!c.ctrl?.isWaitingDuelPlacement || c.isAdvancingTurn || c.isDuelPanelActive,
      onUi: () => this._isOnInteractiveUi(screenX, screenY, c.unitRenderer?.node),
      cell,
      cellHint: cell ? deployCellHint(state, cell.lane, cell.depth) : null,
    });
    if (action !== 'deploy' || !cell) return;
    runtime.selectLane(cell.lane);
    runtime.deploySelected();
  }

  /** 按下位置（TOUCH_START／MOUSE_DOWN）：用來分辨「點一下」與拖曳部署（PROG-2-10858） */
  private _onGlobalBoardPress(ev: EventTouch | EventMouse): void {
    const loc = ev.getLocation();
    this._pressAt = { x: loc.x, y: loc.y };
  }

  /**
   * 場景內可互動 UI（active 的 Button 與 BlockInputEvents 節點），不含棋盤的祖先節點
   * （整個場景的根容器本來就包住棋盤，不算遮擋）（PROG-2-10858）。
   */
  private _collectInteractiveUi(anchor: Node | null | undefined): Node[] {
    if (!anchor) return [];
    let root: Node = anchor;
    while (root.parent) root = root.parent;
    const found: Node[] = [];
    const stack: Node[] = [root];
    while (stack.length > 0) {
      const n = stack.pop()!;
      if (!n.activeInHierarchy) continue;
      if (!anchor.isChildOf(n) && (n.getComponent(Button) || n.getComponent(BlockInputEvents))) found.push(n);
      for (const child of n.children) stack.push(child);
    }
    return found;
  }

  /** 點到的螢幕位置是否落在可互動 UI 上；只在短點擊時才呼叫（PROG-2-10858） */
  private _isOnInteractiveUi(screenX: number, screenY: number, anchor: Node | null | undefined): boolean {
    // 觸控座標是螢幕實體像素，介面外框是設計座標；手機高解析度螢幕兩者差好幾倍，要先換算
    const vp = view.getViewportRect?.();
    const x = (screenX - (vp?.x ?? 0)) / (view.getScaleX?.() || 1);
    const y = (screenY - (vp?.y ?? 0)) / (view.getScaleY?.() || 1);
    return this._collectInteractiveUi(anchor).some((n) => {
      const box = n.getComponent(UITransform)?.getBoundingBoxToWorld();
      return !!box && pointInRect(x, y, box);
    });
  }

  /** 小卡顯示期間監看 UI 點擊的取消函式（PROG-2-11116） */
  private _stopTileBuffUiWatch: (() => void) | null = null;

  private _unwatchTileBuffUiTaps(): void {
    this._stopTileBuffUiWatch?.();
    this._stopTileBuffUiWatch = null;
  }

  /** 收起 buff 格說明小卡（PROG-2-11116：回合推進、部署、放招、奧義選擇、戰鬥結束時呼叫）；供 TurnFlowManager 在推進開始時呼叫 */
  public hideTileBuffInfo(): void {
    this._hideTileBuffInfo();
  }

  private _hideTileBuffInfo(): void {
    this._unwatchTileBuffUiTaps();
    // 測試用的部分 mock 可能沒有此方法，故用可選呼叫
    this.ctx.unitRenderer?.hideTileBuffInfo?.();
  }

  /**
   * 點空格子看 buff 格說明（PROG-2-10858）。只在不衝突的情境觸發：
   * 放置／選目標／回合推進／單挑／奧義演出中都不處理；位移超過點擊範圍視為拖曳，不處理；
   * 格子上有單位（已吃到或站著）或沒有 buff 格時收起小卡。
   */
  private handleTileBuffTap(screenX: number, screenY: number): void {
    const press = this._pressAt;
    this._pressAt = null;
    const renderer = this.ctx.unitRenderer;
    if (!renderer) return;
    const cell = this.ctx.raycastBoardCell?.(screenX, screenY) ?? null;
    const state = this.ctx.ctrl?.state;
    const buff = cell && state ? state.getTileBuff(cell.lane, cell.depth) : null;
    const cellOccupied = !!cell && !!state?.getCell(cell.lane, cell.depth)?.occupantId;
    const action = decideTileBuffTap({
      press,
      release: { x: screenX, y: screenY },
      slopPx: TILE_BUFF_TAP_SLOP_PX,
      flowBusy: isUltCutinPlaying() || !!this.ctx.skillTargetingFlow?.isPending
        || !!this.ctx.ctrl?.isWaitingDuelPlacement || !!this.ctx.isAdvancingTurn || this.ctx.isDuelPanelActive,
      onBoardCell: !!cell,
      cellHasBuff: !!buff,
      cellOccupied,
      onUi: () => this._isOnInteractiveUi(screenX, screenY, renderer.node),
    });
    if (action === 'ignore') return;
    if (action === 'hide' && cell && isEmptyTerrainTap({ onBoardCell: true, cellHasBuff: !!buff, cellOccupied })) {
      // 點空地格（沒有 buff）：顯示該地形程式實際生效的效果（一行，走 toast）
      renderer.hideTileBuffInfo();
      const terrain = state?.getCell(cell.lane, cell.depth)?.terrain ?? null;
      const text = terrainBattleHint((key, ...args) => services().i18n.t(key, ...args), terrain);
      if (text) this.ctx.deployRuntime?.showToast(text, 3);
      return;
    }
    if (action === 'hide' || !cell || !buff) {
      this._hideTileBuffInfo();
      return;
    }
    const t = (key: string, ...args: string[]) => services().i18n.t(key, ...args);
    const badge = tileBuffBadgeOf(buff);
    const statName = t(`ui.battle.tile_buff.card.stat.${buff.stat}`);
    const title = badge.rare
      ? t(badge.isDebuff ? 'ui.battle.tile_buff.card.title.rare_debuff' : 'ui.battle.tile_buff.card.title.rare_gain')
      : t(badge.isDebuff ? 'ui.battle.tile_buff.card.title.debuff' : 'ui.battle.tile_buff.card.title.gain');
    renderer.showTileBuffInfo(cell, {
      title,
      amount: t('ui.battle.tile_buff.card.amount', statName, badge.amountText),
      effect: t(buff.op === 'mul' ? 'ui.battle.tile_buff.card.effect_mul' : 'ui.battle.tile_buff.card.effect_div', statName, String(badge.amountText.slice(1))),
      source: t('ui.battle.tile_buff.card.source'),
      isDebuff: badge.isDebuff,
    });
    // 之後點任何 UI 鈕都收起：那些點擊被 UI 吃掉，不會進到這個全域處理（PROG-2-11116）
    this._unwatchTileBuffUiTaps();
    this._stopTileBuffUiWatch = watchUiTaps(
      this._collectInteractiveUi(renderer.node), Node.EventType.TOUCH_END, () => this._hideTileBuffInfo());
  }

  private handleBoardRelease(screenX: number, screenY: number): void {
    // cut-in 播放中：這次點擊只用來跳過，不能點穿到棋盤落子或選目標
    if (isUltCutinPlaying()) return;
    // 手機直拿拖曳戰場後的放手，不算點格子
    if (isBoardPanning()) return;
    if (this.ctx.skillTargetingFlow?.isPending) {
      this.ctx.skillTargetingFlow.handleSkillTargetClick(screenX, screenY);
      return;
    }
    if (!this.ctx.ctrl?.isWaitingDuelPlacement || this.ctx.isAdvancingTurn || this.ctx.isDuelPanelActive) return;
    // 沿用 TurnFlowManager 的射線與格子驗證；觸控後的相容 mouse-up 會因放置狀態已清除而被忽略。
    this.onBoardPlacement?.(screenX, screenY);
  }

  private _onGlobalKeyUp(ev: EventKeyboard): void {
    if (ev.keyCode !== KeyCode.ESCAPE) return;
    if (this.ctx.skillTargetingFlow?.isPending) {
      this.ctx.skillTargetingFlow.cancelPendingSkillTargeting(true);
      return;
    }
    this._cancelDeployModeByEsc();
  }

  /**
   * Esc 離開出陣放置模式（PROG-2-10927）：只在等玩家點綠格時生效；回合推進、單挑演出、cut-in 播放中不處理。
   * 走既有的 cancelGeneralDuelPlacement（與自動代打找不到空格時相同），出陣鈕可再次使用。
   */
  /** 出陣鈕在放置中再按一次＝取消放置（與 Esc 相同條件；回合推進、單挑演出、cut-in 中不取消） */
  public cancelDeployPlacement(): void {
    this._cancelDeployModeByEsc();
  }

  private _cancelDeployModeByEsc(): void {
    const c = this.ctx;
    if (isUltCutinPlaying()) return;
    if (!c.ctrl?.isWaitingDuelPlacement || c.isAdvancingTurn || c.isDuelPanelActive) return;
    c.ctrl.cancelGeneralDuelPlacement();
    // 出陣鈕鎖定文字在 refreshTacticSummary 內由 setDuelLocked 套用，取消後必須刷新，否則鈕會卡在鎖定（審查 12/07 必修）
    this.refreshTacticSummary();
    this.syncDeployModeHint();
  }

  /** 本場已發動過的敵方戰法 id；快覽只對這些顯示名稱（PROG-2-1756） */
  private readonly _revealedEnemySkills = new Set<string>();

  private _noteEnemySkillRevealed(data: { faction: Faction; skillId?: string; skillName?: string }): void {
    const skillId = data.skillId ?? data.skillName;
    if (data.faction === Faction.Enemy && skillId) this._revealedEnemySkills.add(skillId);
  }

  /**
   * 適性台詞（戰場適性系統 §G，APT-14；PROG-2-1866 接上畫面）：寫進戰報並浮一條 Toast。
   * 天氣轉變的台詞（風向突變）也走這條，所以天氣切換時玩家會看到提示。
   */
  private _onAptitudeDialogue(data: { turn: number; line: string }): void {
    if (!data?.line) return;
    this.appendLog(data.line);
    const toast = aptitudeToastPayload(data.line);
    this.ctx.deployRuntime?.showToast(toast.message, toast.duration, { key: toast.key });
  }

  /** 其他元件要求的短提示（如大招充能未滿，PROG-2-1866）：交給同一套 Toast 佇列 */
  /**
   * 狀態上身（PROG-2-9435）：排進戰鬥動畫佇列，不再事件一到就飄字。
   * 奧義的 BuffApplied 比漫畫分鏡早到，以前飄字整段被分鏡蓋住；排隊後會在分鏡與出招特效之後才播。
   * 控制／減益：目標縮一下＋減益聲；增益：增益聲。多個目標依遠近錯開，像震波掃過去。
   */
  private _onBuffApplied(data: { unitId: string; effect: string; turns: number; stacks?: number }): void {
    if (!data) return;
    const polarity = statusPolarityOf(data.effect);
    this._enqueueCombatVisual(`status-apply:${data.unitId}:${data.effect}`, () => {
      const unit = this.ctx.ctrl?.state.units.get(data.unitId);
      if (!unit || unit.isDead()) return;
      const delay = statusWaveDelaySec(polarity, unit.faction === Faction.Player, unit.depth);
      const show = () => {
        const live = this.ctx.ctrl?.state.units.get(data.unitId);
        if (!live || live.isDead()) return;
        const cue = polarity === 'buff' ? BATTLE_AUDIO_CUE.buffGained : BATTLE_AUDIO_CUE.debuffGained;
        if (this.statusCueThrottle.shouldPlay(cue, Date.now())) playBattleAudio(cue);
        if (statusMakesTargetFlinch(polarity)) this.ctx.unitRenderer?.playHitAnimation(live.id, null);
        // PROG-2-10240：減益上身（虛弱／封射／緩速）在目標格補一段分組特效，與施放當下的戰法特效分開（沒掛點的狀態不播）
        const debuffFx = STATUS_DEBUFF_VFX_GROUP[data.effect];
        // 減少動態：減益命中特效整段關掉（ReduceMotionGate.debuffHitFxAllowed）
        if (debuffFx && debuffHitFxAllowed(loadReduceMotionPref())) this.ctx.unitRenderer?.playTacticHit(debuffFx, live.faction === Faction.Player ? Faction.Enemy : Faction.Player, [{ lane: live.lane, depth: live.depth }]);
        if (data.effect === POISON_STATUS_ID) {
          // PROG-2-9731：毒箭命中要有上身回饋——紫綠光罩住受擊者＋紫綠「中毒」字（使用者選「毒紫綠」）
          this.ctx.unitRenderer?.playPoisonHit?.(live.id);
          this.ctx.unitRenderer?.playPoisonFloat?.(live.lane, live.depth, services().i18n.tr('battle.status.poison', getBattleUiFeedback().poisonHit.floatText));
          return;
        }
        const text = statusFloatWithStacks(statusEffectFloatText(data.effect, hlTranslate), data.stacks, getBattleUiFeedback().statusBadge.stackFloatSuffix);
        if (text) this.ctx.unitRenderer?.playBuffConsumeValue(live.lane, live.depth, text, statusFloatTypeOf(polarity));
      };
      if (delay > 0) this.scene.scheduleOnce(show, delay);
      else show();
    });
  }

  /** 護盾獲得：單位頭頂飄「護盾 +X」，排進戰鬥動畫佇列，與增益共用節流音（PROG-2-10760） */
  private _onShieldGranted(data: { unitId: string; amount: number; lane: number; depth: number }): void {
    if (!data || !(data.amount > 0)) return;
    this._enqueueCombatVisual(`shield-granted:${data.unitId}`, () => {
      const live = this.ctx.ctrl?.state.units.get(data.unitId);
      if (!live || live.isDead()) return;
      const text = shieldGrantedFloatText(data.amount, (key, zh, ...args) => services().i18n.tr(key, zh, ...args));
      if (text) this.ctx.unitRenderer?.playBuffConsumeValue(live.lane, live.depth, text, 'status_buff');
      if (this.statusCueThrottle.shouldPlay(BATTLE_AUDIO_CUE.buffGained, Date.now())) playBattleAudio(BATTLE_AUDIO_CUE.buffGained);
    });
  }

  private _onBuffExpired(data: { unitId: string; effects: string[] }): void {
    if (!data) return;
    this._showStatusEnd(data.unitId, data.effects, 'expired');
  }

  private _onBuffCleansed(data: { unitId: string; effects: string[]; source: 'dispel' | 'team-recover' }): void {
    if (!data) return;
    this._showStatusEnd(data.unitId, data.effects, data.source === 'dispel' ? 'dispel' : 'cleanse');
  }

  /** 單位頭頂一則合併字（同單位同種類同刻只排一次）；陣亡或找不到單位就不飄 */
  private _showStatusEnd(unitId: string, effects: string[], kind: StatusEndKind): void {
    const labels = joinStatusLabels((effects ?? []).map((e) => statusEffectFloatText(e)));
    if (!labels) return;
    this._enqueueCombatVisual(`status-end:${unitId}:${kind}`, () => {
      const live = this.ctx.ctrl?.state.units.get(unitId);
      if (!live || live.isDead()) return;
      const text = statusEndFloatText(labels, kind, (key, ...args) => services().i18n.t(key, ...args));
      if (text) this.ctx.unitRenderer?.playBuffConsumeValue(live.lane, live.depth, text, 'status_buff');
      if (kind !== 'expired' && this.statusCueThrottle.shouldPlay(BATTLE_AUDIO_CUE.unitHeal, Date.now())) {
        playBattleAudio(BATTLE_AUDIO_CUE.unitHeal);
      }
    });
  }

  private _onFortressDamaged(data: { faction: Faction; hp: number }): void {
    if (!data) return;
    this.appendLog(fortressDamagedLogLine(data.faction, data.hp));
    playBattleAudio(BATTLE_AUDIO_CUE.fortressDamaged);
  }

  private _onShowToast(data: { text: string; duration?: number; laneBanner?: boolean; surviveOverlay?: boolean }): void {
    if (!data?.text) return;
    // 敵軍來襲等教學橫幅：教學浮窗展開時排隊，避免兩個提示同框
    if (data.laneBanner) {
      const step = stepLaneBannerQueue(this._laneBannerQueue, { type: 'banner', item: { text: data.text, duration: data.duration } });
      this._laneBannerQueue = step.state;
      if (step.show) this.ctx.deployRuntime?.showToast(step.show.text, step.show.duration);
      return;
    }
    this.ctx.deployRuntime?.showToast(data.text, data.duration, data.surviveOverlay ? { surviveOverlay: true } : undefined);
  }

  /** 守城引導卡建立時呼叫（issue 5462）：建立中先讓位；實際開合回報到了才定案（開了就一直讓，關了才放行） */
  public markDefenseGuideArmed(): void {
    this._defenseGuideArmed = true;
    this._defenseGuideSettled = false;
    this._defenseGuideUp = false;
    this._clearDefenseGuideTimer();
    this._defenseGuideTimer = defenseGuideClock.set(() => this._onDefenseGuideSettleTimeout(), DEFENSE_GUIDE_SETTLE_TIMEOUT_MS);
    this.onGuideCardChanged?.();
  }

  private _clearDefenseGuideTimer(): void {
    if (this._defenseGuideTimer == null) return;
    defenseGuideClock.clear(this._defenseGuideTimer);
    this._defenseGuideTimer = null;
  }

  /** 保底（issue 5462 r64）：時限內卡永遠沒定案就視為沒有卡，拖兵條放行、進場 toast 補出一次；卡遲到開啟照一般開合處理 */
  private _onDefenseGuideSettleTimeout(): void {
    this._defenseGuideTimer = null;
    if (this._defenseGuideArmed !== true || this._defenseGuideSettled === true) return;
    if (this._defenseEntryCancelled || this.ctx?.ctrl?.state?.battleEndAnnounced === true) return;
    this._defenseGuideSettled = true;
    this._defenseGuideUp = false;
    this.onGuideCardChanged?.();
    this._flushDefenseEntryToast();
  }

  /** 守城引導卡是否還在畫面上（含建立中）；非守城戰一律 false */
  public get isDefenseGuideUp(): boolean {
    if (this._defenseGuideArmed !== true) return false;
    return this._defenseGuideSettled !== true || this._defenseGuideUp === true;
  }

  private _onGuideCardOpenEvent(open: boolean): void {
    if (this._defenseGuideArmed !== true) return;
    this._clearDefenseGuideTimer();
    this._defenseGuideSettled = true;
    this._defenseGuideUp = open;
    this.onGuideCardChanged?.();
    if (!open) this._flushDefenseEntryToast();
  }

  /** 守城進場 toast 改為等引導卡關掉再出（issue 5462）；呼叫端已確認有引導卡 */
  public armDefenseEntryToast(text: string, duration: number): void {
    if (this._defenseEntryDone || this._defenseEntryCancelled) return;
    this._defenseEntryPending = { text, duration };
  }

  /** 戰場拆台（dispose）前呼叫：之後的卡片關閉不再補出進場 toast */
  public cancelDefenseEntryToast(): void {
    this._clearDefenseGuideTimer();
    this._defenseEntryCancelled = true;
    this._defenseEntryPending = null;
  }

  private _flushDefenseEntryToast(): void {
    const pending = this._defenseEntryPending;
    if (!pending) return;
    this._defenseEntryPending = null;
    if (this._defenseEntryDone || this._defenseEntryCancelled || this.ctx.ctrl?.state?.battleEndAnnounced === true) return;
    this._defenseEntryDone = true;
    this.ctx.deployRuntime?.showToast(pending.text, pending.duration);
  }

  private _onTutorialCardOpen(open: boolean): void {
    this._tutorialCardOpen = !!open;
    const step = stepLaneBannerQueue(this._laneBannerQueue, { type: 'card', open });
    this._laneBannerQueue = step.state;
    if (step.show) this.ctx.deployRuntime?.showToast(step.show.text, step.show.duration);
  }

  private _onRequestGeneralQuickView(req: { side: 'player' | 'enemy'; isEnemy: boolean }): void {
    const unit = req.side === 'player' ? this.ctx.pg : this.ctx.eg;
    if (!unit) { UCUFLogger.warn(LogCategory.LIFECYCLE, '[BattleUIBridge] _onRequestGeneralQuickView: 武將資料尚未備妥'); return; }
    const data = {
      name: unit.name, title: req.isEnemy ? services().i18n.tr('battle.log.general_enemy', '敵方主將') : services().i18n.tr('battle.log.general_player', '我方主將'), generalId: unit.id,
      faction: req.isEnemy ? services().i18n.tr('battle.log.side_enemy', '敵方') : services().i18n.tr('battle.hud.player_default', '玩家'),
      hp: unit.currentHp, maxHp: unit.maxHp,
      atk: Math.round(unit.str * 10), def: Math.round(unit.lea * 10), spd: quickViewSpeedFor(unit), int: unit.int,
      skills: quickViewSkillLines(unit.skillId ? [unit.skillId] : [], req.isEnemy, this._revealedEnemySkills), isEnemy: req.isEnemy,
      buffs: this._generalBuffLabels(req.side),
    };
    services().event.emit(EVENT_NAMES.ShowGeneralQuickView, data);
  }

  /** 主將在棋盤上的化身單位（player-general-*／enemy-general-*）身上的狀態，例「疾行(2)」（PROG-2-1872） */
  /** 主將快覽要看得出給小兵的加成（1227-b） */
  private _leadBonusLabels(): string[] {
    const bonus = this.ctx.ctrl?.playerLeadBonus;
    if (!bonus) return [];
    const out: string[] = [];
    if (bonus.percent !== 0) out.push(hlTranslate('battle.lead.bonus', '統率加成 {0}%', `${bonus.percent > 0 ? '+' : ''}${bonus.percent}`));
    if (bonus.morale > 0) out.push(hlTranslate('battle.lead.morale', '士氣+{0}', String(bonus.morale)));
    return out;
  }

  private _generalBuffLabels(side: 'player' | 'enemy'): string[] {
    const state = this.ctx.ctrl?.state;
    if (!state) return [];
    const avatar = Array.from(state.units.values()).find((u) => u.id.startsWith(`${side}-general-`) && !u.isDead());
    if (!avatar) return [];
    return services().buff.getBuffs(avatar.id)
      .map((b) => ({ label: statusEffectFloatText(b.effect, hlTranslate), turns: b.remainingTurns }))
      .filter((b) => b.label.length > 0)
      .map((b) => `${b.label}(${b.turns})`);
  }

  // ── 戰鬥動畫佇列（委託給 TurnFlowManager 共享 ctx）────────────────────────

  /** 同一段同步流程連放多招（副將自動放招）時，上一招特寫的歸屬；見 CastBatchOrder */
  private _castBatchMark: CastBatchMark | null = null;
  /** 奧義命中爆發進行中：傷害數字放大 */
  private _ultBlast = false;

  /**
   * front=true：插到佇列前面（奧義 cut-in 要在同一次施放產生的傷害演出之前）。
   * 帶 castBatchId 的連放多招：第一招插最前面，之後每招插在上一招特寫之後、自己的命中之前，演出照施放順序播。
   */
  private _enqueueCombatVisual(label: string, action: () => Promise<void> | void, front = false, castBatchId?: number): void {
    const c = this.ctx;
    const task: CombatVisualTask = {
      id: ++c.combatVisualTaskId,
      label,
      run: action,
    };
    if (front) {
      const at = batchedFrontInsertIndex(c.combatVisualQueue.map((t) => t.id), this._castBatchMark, castBatchId);
      c.combatVisualQueue.splice(at, 0, task);
      if (castBatchId != null) this._castBatchMark = { batchId: castBatchId, markTaskId: task.id };
    } else c.combatVisualQueue.push(task);
    UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] enqueue id=${task.id} label=${label} queue=${c.combatVisualQueue.length}`);
    this.syncActionVeil();
    if (c.isDrainingCombatVisual) return;
    c.isDrainingCombatVisual = true;
    void this._drainCombatVisualQueue();
  }

  // ── 行動演出藏操作介面（issue 5456）──────────────────────

  /**
   * 還原：先寫回攔過的節點，再請擁有者依目前狀態重畫（停掉半途的 tween、設終值）。
   * 擁有者以節點名找 component（與 BattleUIInitializer 同法，不 import ui/components，
   * 免得測試型別檢查把那批 UI 檔拉進來）；找不到就略過。
   */
  private restoreActionVeil(): void {
    this.hudVeil.show();
    const hud = this.ctx.hud?.node;
    const canvas = hud?.isValid ? hud.parent : null;
    if (!canvas?.isValid) return;
    const owner = <T>(name: string, component: string): T | null => (canvas.getChildByName(name)?.getComponent(component) as unknown as T | null) ?? null;
    runVeilOwnerSettles([
      () => owner<VeilSettleOwner>('BattleLogPanel', 'BattleLogComposite')?.settleAfterVeil?.(),
      () => owner<VeilSettleOwner>('ActionCommandPanel', 'ActionCommandComposite')?.settleAfterVeil?.(),
      () => owner<VeilSettleOwner>('BattleScenePanel', 'BattleScenePanel')?.syncActionCommandVisibility?.(),
      () => owner<VeilSettleOwner>('DeployPanelHost', 'DeployComposite')?.settleAfterVeil?.(),
      () => owner<VeilSettleOwner>('SupportRow', 'BattleSupportRowComposite')?.settleAfterVeil?.(),
      () => owner<VeilSettleOwner>('UnitInfoPanel', 'UnitInfoComposite')?.settleAfterVeil?.(),
      () => owner<VeilSettleOwner>('TigerTallyDetailPanel', 'TigerTallyDetailComposite')?.settleAfterVeil?.(),
      () => (canvas.getComponent('BattlePhoneHud') as unknown as VeilSettleOwner | null)?.settleAfterVeil?.(),
      () => {
        // 虎符列：只從外部呼叫既有方法（getCards／setCards 會整排重畫）；停掉旗標搖動的根節點縮放
        const tallyNode = canvas.getChildByName('TigerTallyPanel');
        const tally = owner<TallyOwner>('TigerTallyPanel', 'TigerTallyComposite');
        if (!tallyNode || !tally) return;
        const root = tallyNode.children[0] ?? tallyNode;
        Tween.stopAllByTarget(root);
        root.setScale(1, 1, 1);
        tally.setCards(tally.getCards());
      },
    ]);
  }

  /** 依旗標藏或還原（推進中或動畫佇列在播就藏；單挑邀請、教學、結算不藏）。每幀由遮罩呼叫，也可手動呼叫 */
  public syncActionVeil(): void {
    this._ensureActionVeilGate();
    const c = this.ctx;
    const hud = c.hud?.node;
    const canvas = hud?.isValid ? (hud.parent?.isValid ? hud.parent : null) : null;
    this.actionVeil.sync(canvas, {
      advancing: !!c.isAdvancingTurn,
      draining: !!c.isDrainingCombatVisual || c.combatVisualQueue.length > 0,
      duelInvitePending: !!c.isDuelPanelActive && !this.duelStage,
      tutorialOpen: this._tutorialCardOpen,
      battleEnded: !!c.ctrl?.state?.battleEndAnnounced,
    });
  }

  private _ensureActionVeilGate(): void {
    if (this._actionVeilSync?.node?.isValid) return;
    const hud = this.ctx.hud?.node;
    const canvas = hud?.isValid ? hud.parent : null;
    if (!canvas?.isValid) return;
    this._actionVeilSync = BattleActionVeilSync.attach(canvas);
    this._actionVeilSync.onFrame = () => this.syncActionVeil();
  }

  /** 立刻還原（重打、離場）：不淡、不擋 */
  private resetActionVeil(): void {
    this.actionVeil.reset();
  }

  private disposeActionVeil(): void {
    this.resetActionVeil();
    this._actionVeilSync?.release();
    this._actionVeilSync = null;
  }

  private async _drainCombatVisualQueue(): Promise<void> {
    const c = this.ctx;
    UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] drain-start queue=${c.combatVisualQueue.length}`);
    // 佇列的每一個 await 都加真實時間上限（PROG-2-9404）：任何一個演出的 Promise 永不回來，
    // 佇列就停在那裡，後面排隊的奧義 cut-in 永遠不播、isUltCutinActive 永遠不放，回合推進跟著卡死。
    await awaitWithTimeout(c.unitRenderer?.waitForMovementIdle?.(BATTLE_VISUAL_TIMING.movementIdleMaxWaitMs) ?? Promise.resolve(),
      BATTLE_VISUAL_TIMING.movementIdleMaxWaitMs + 1000, undefined, { label: 'combat-visual:movement-idle' });

    try {
      while (c.combatVisualQueue.length > 0) {
        const task = c.combatVisualQueue.shift();
        if (!task) {
          break;
        }

        UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] action-start id=${task.id} label=${task.label}`);
        await this._runCombatVisualTask(task);
        UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] action-end id=${task.id} label=${task.label} remaining=${c.combatVisualQueue.length}`);
      }
    } finally {
      // 任一演出丟錯也要放掉佇列旗標，行動遮罩才會還原（issue 5456）
      c.isDrainingCombatVisual = false;
      this.syncActionVeil();
    }
    c.unitRenderer?.releaseNameplateFade?.(); // 保底：任何一個演出沒成對結束，名牌也會淡回
    // 佇列已清空：不會再有排隊中的奧義 cut-in。任務逾時被略過時它的 finally 可能沒跑，旗標在這裡保底放掉。
    c.isUltCutinActive = false;
    UCUFLogger.debug(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] drain-end`);
  }

  /** 戰報顯示用單位名（經 battleUnitLabel：通用兵種走 battle.troop.<type>，專名走 TALLY_UNIT_NAME_KEYS） */
  private async _runCombatVisualTask(task: CombatVisualTask): Promise<void> {
    const c = this.ctx;
    // PROG-2-9731：攻擊、受擊演出期間名牌淡出（不擋打擊畫面），演出結束由 UnitRenderer 等一小段再淡回
    const fadesPlate = isPlateFadeTask(task.label);
    if (fadesPlate) c.unitRenderer?.beginCombatPresentation?.();
    try {
      // new Promise 讓 task.run 同步執行（維持原本時序），同步丟錯也會被接住
      await awaitWithTimeout(new Promise<void>((resolve) => resolve(task.run())), BATTLE_VISUAL_TIMING.combatVisualTaskMaxMs, undefined,
        { label: `combat-visual:${task.label}` });
    } catch (error) {
      UCUFLogger.error(LogCategory.LIFECYCLE, `[BattleUIBridge][CombatVisual] action-failed id=${task.id} label=${task.label}`, error);
    } finally {
      if (fadesPlate) c.unitRenderer?.endCombatPresentation?.();
    }
  }

  private unitNameOf(unit: { type: TroopType; name: string }): string {
    return battleUnitLabel(unit.type, unit.name, hlTranslate);
  }

  private toTroopName(type: TroopType): string {
    return hlTranslate(troopLabelKey(type), troopFallbackName(type));
  }
}

/** 堡壘受損戰報（PROG-2-1868）：faction 是被攻擊的一方；血量不低於 0；tr 由呼叫端注入（預設走 i18n） */
export function fortressDamagedLogLine(faction: Faction, hp: number, tr: typeof hlTranslate = hlTranslate): string {
  const remain = Math.max(0, Math.round(hp));
  return faction === Faction.Enemy
    ? tr('battle.log.fortress_damaged_enemy', '工兵攻城：敵方堡壘受損，剩餘 {0}', remain)
    : tr('battle.log.fortress_damaged_player', '我方堡壘遭敵軍工兵攻擊，剩餘 {0}', remain);
}
