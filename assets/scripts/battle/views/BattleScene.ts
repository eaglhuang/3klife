import { appendLogTr } from './BattleLogAppend';
import { battleResumeEnabled } from '../../core/config/BattleResumeSwitch';
import { firstYearStageProtection, FIRST_YEAR_WINTER_RAID_ID } from '../../core/systems/FirstYearFlow';
import { battleGeneralDisplayName } from '../shared/BattleLogLabel';
import { buildMilitiaHandCard } from '../../core/config/TallyCardCatalog';
import { setMatchDeployCost } from '../../core/systems/BasicTroopRules';
import { SceneLoadProgress } from '../../shared/SceneLoadProgress';
import { coverDeadline } from '../../shared/CoverDeadline';

// @spec-source → 見 docs/cross-reference-index.md
import { restartBattleStarted } from '../../core/systems/AmiDefeatTutor';
import { BattleResumeRecorder, continueResumedBattle } from './BattleResumeSession';
import { sceneLoadState } from '../../shared/SceneLoadProgress';
import type { TroopUnit } from '../../core/models/TroopUnit';
import { deputySupportLine } from '../../core/systems/SortieDeployScripts';
import { DEV } from 'cc/env';
import { _decorator, Component, Label, Node, Vec3, geometry, UIOpacity, UITransform } from "cc";
import {
  EVENT_NAMES,
  Faction,
  GAME_CONFIG,
  BattleTactic,
} from "../../core/config/Constants";
import { loadBattleControlPrefs } from "../../core/systems/BattleSettingsView";
import { UCUFLogger, LogCategory } from "../../core/utils/UCUFLogger";
import { services } from "../../core/managers/ServiceLoader";
import { BATTLE_ART_TAG } from "../../core/systems/GeneralArtPaths";
import { installBattleSfxGate, uninstallBattleSfxGate, startBattleBgm } from "../shared/BattleAudio";
import { bindBattleTallyInfo } from "../../core/systems/TigerTallyStar";
import type { TigerTallyCard } from "../../core/models/TigerTallyCard";
import { IBattleEntryParams, DEFAULT_BATTLE_ENTRY_PARAMS, formatBattleEntryLog, formatBattleStageTitle } from '../../shared/BattleEntryParams';
import { SceneName } from "../../shared/CommonEnums";
import { stageThemeVisionRadius } from "../shared/StageThemeSalvage";
import { GeneralUnit } from "../../core/models/GeneralUnit";
import { BattleController } from "../controllers/BattleController";
import { TerrainGrid } from "../models/BattleState";
import { IBattleHUDLike, IBattleLogLike, IDuelChallengeLike, IResultPopupLike, IDeployRuntimeLike, IBattleScenePanelLike } from "../../shared/interfaces/IBattleUIComponents";
import { BoardRenderer } from "./BoardRenderer";
import { UnitRenderer } from "./UnitRenderer";
import { SceneBackground } from "./SceneBackground";
import { Camera, view } from "cc";
import { BattleStartupInputGate } from './BattleStartupInputGate';
import { BattleRotateGate } from './BattleRotateGate';
import { isResultNodeOpen, setRotateOverlaySuppressor } from '../../ui/core/RotateOverlaySuppress';
import { PORTRAIT_BATTLE_CAMERA_SWITCH } from '../shared/PortraitBattleCamera';
import { setBattleFixedHeightPolicy } from '../../ui/core/AdaptiveResolution';
import { PortraitBattlePan, buildRecenterButton, isPointOnUi } from './PortraitBattlePan';
import { bigHeadViewEnabled, initialBattleViewMode, isQaBattleSearch, loadBigHeadViewPref, saveBigHeadViewPref, toggleBattleViewMode, type BattleViewMode } from '../shared/BigHeadViewMode';
import { buildBigHeadViewButton, setBigHeadViewButtonText } from './BigHeadViewButton';
import { BigHeadUnitRenderer, type BigHeadUnitInput } from './BigHeadUnitRenderer';
import { battleTr } from '../../core/managers/BattleTr';
import { lifespanCommandForBattleKind } from '../../core/systems/LifespanWiring';
import { peekOrientationManager } from '../../ui/core/OrientationManager';
import { loadDamageFonts, prewarmVfxPools, prewarmBattleAudioClips, loadEncounter, loadEnemyScale, createGeneral, loadGeneralConfig, buildUltimateSkills, buildTacticSummary, loadBattleSkillMetadata, buildBattleHandLoadout, delegateTallyHandOf, configureBondMorale, buildTallyCards, resolveBattleSortieInput, buildOrderLoyalty, playerPowerOfGeneral, neighborFoodLine } from './BattleSceneLoader';
import { warmBattleShaders } from './BattleShaderWarmup';
import { BattleSkillTargetingFlow } from './BattleSkillTargetingFlow';
import { BattleSceneFlow } from './BattleSceneFlow';
import { setBattleTimeScale } from '../../core/systems/BattleTimeScale';
import { validateBattleStateReadModel, validateSortieLoadoutReadModel } from '../../core/systems/ReadModelValidators';
import { getEliteDeployCap, scenePresetIdOf } from '../../core/systems/SortieDeploy';
import { BattleTutorialHint } from './BattleTutorialHint';
import { BattleFirstSightHint } from './BattleFirstSightHint';
import { AllyAidBar } from './AllyAidBar';
import { buildAllyAidBarText } from '../../core/systems/diplomacy/AllyAidBarModel';
import { loadAllyAidBattleTuning } from '../../core/systems/diplomacy/AllyAidArrival';
import { DefenseDeployGuide } from './DefenseDeployGuide';
import { endTurnShouldConfirm } from '../shared/EndTurnDeployGate';
import { BattlePhoneHud } from '../../ui/components/BattlePhoneHud';
import { battleUltimateHelp } from './BattleUltimateHelp';
import { activeBattlePhoneFrame } from '../../ui/core/BattlePhoneFrame';
import { PhonePortraitBoard } from './PhonePortraitBoard';
import { EnemyIntentView } from './EnemyIntentView';
import { TroopType } from '../../core/config/Constants';
import { AI_USABLE_TYPES } from '../controllers/EnemyAI';
import { battleTroopPreloadList } from '../shared/UnitPresentationConfig';
import { localizeTallyCardLabels } from '../shared/TallyCardLabels';
import { guardTicketJustUsed, withDefenseGuideFallback } from '../../core/systems/DefenseGuide';
import { BattleUIBridge, createBattleSceneContext } from './BattleUIBridge';
import { TurnFlowManager } from './TurnFlowManager';
import { BattleLabelBatcher } from './BattleLabelBatcher';
import { markReturnFromBattle } from '../../core/systems/PostBattleQuietGate';
import { setupCameraForBoard, applyBoardViewLayout, initSceneBackground, addBackgroundSwitchUI, resolveSceneBackgroundId } from './BattleSceneSetup';
import { resolveAiDifficulty } from '../../core/systems/AiSpCharge';
import { applyQaGeneralStartHp, applyQaPlayerUltimate, qaPlayerStartFame } from '../../core/systems/QaBattleEntry';
import { installQaBattleHooks, QA_BATTLE_HOOK_NAMES, QA_END_TURN_TRACE_LIMIT, releaseQaGlobals, snapshotQaGlobals } from '../../core/systems/QaBattleHooks';
import { isTrialMercenary } from '../../core/systems/PrisonerOfWar';
import { openingAiLogLinesOf } from '../../core/systems/AiEntranceLines';
import { ensureDeployPanelRuntime, ensureHUD, ensureBattleLogPanel, ensureStrategistHud, ensureSupportRow, ensureGeneralQuickView, ensureBattleScenePanel, ensureBoardRenderer, ensureUnitRenderer } from './BattleUIInitializer';
import { DeployLaneHintView } from './DeployLaneHintView';
import { ComboDeployHintView } from "./ComboDeployHintView";
import { installBattleButtonFeedback, uninstallBattleButtonFeedback } from './BattleButtonFeedback';
import { turnLimitIntroLine } from "../../core/systems/TimeUpJudgement";
import { buildQaMixedTallyCards, parseQaTallyMode, parseQaTallyPage } from "../../core/systems/QaTallyFixture";
import { resolveDefenseTurnLimit, siegeDefenderOf } from "../../core/systems/DefenseBattle";

const { ccclass, property } = _decorator;


/**
 * BattleScene — 戰鬥場景的入口元件。
 *
 * 職責：
 *   1. 初始化 ServiceLoader（DI 容器）
 *   2. 從 JSON 載入武將設定並建立 GeneralUnit
 *   3. 建立 BattleController 並啟動戰鬥
 *   4. 連結 IBattleHUDLike、Deploy runtime、IResultPopupLike
 *   5. 維護簡易文字化的棋盤格狀態（作為 Demo 視覺佔位）
 *
 * 使用方式：掛載於場景根節點，並在 Inspector 中綁定各 UI 元件。
 */
@ccclass("BattleScene")
export class BattleScene extends Component {
  // ─── UI 元件綁定 ──────────────────────────────────────────────────────────
  @property(Node)
  hud: IBattleHUDLike = null!;

  @property(Node)
  deployHost: Node = null!;

  @property(Node)
  resultPopup: IResultPopupLike = null!;

  /** 棋盤文字輸出節點（Debug 用 Label，可在 Inspector 中可選綁定） */
  @property(Label)
  gridDebugLabel: Label = null!;

  @property(Node)
  battleLogPanel: IBattleLogLike = null!;

  /** 戰場UI總調度器：統一管理 TigerTallyPanel / ActionCommandPanel / UnitInfoPanel */
  @property(Node)
  battleScenePanel: IBattleScenePanelLike = null!;

  @property(BoardRenderer)
  boardRenderer: BoardRenderer = null!;

  @property(Node)
  duelChallengePanel: IDuelChallengeLike = null!;

  @property(UnitRenderer)
  unitRenderer: UnitRenderer = null!;

  @property({ tooltip: "是否顯示中央 debug 棋盤文字" })
  showGridDebug = false;

  @property({ tooltip: "棋盤目標深度（格數較多時會自動縮小單格）" })
  boardTargetDepth = 6.8;

  @property({ tooltip: "棋盤格間距比例" })
  boardGapRatio = 0.1;

  @property({ tooltip: "2.5D 相機 FOV（度）" })
  cameraFov = 36;

  @property({ tooltip: "2.5D 相機俯角 Pitch（建議 -45 到 -60）" })
  cameraPitch = -50;

  @property({ tooltip: "2.5D 相機偏航 Yaw（左下到右上建議 -25 到 -40）" })
  cameraYaw = -36;

  @property({ tooltip: "依棋盤對角線縮放的相機距離係數" })
  cameraDistanceFactor = 1.06;

  @property({ tooltip: "相機注視點 X 偏移比例（相對棋盤寬）" })
  cameraLookOffsetXRatio = 0.08;

  @property({ tooltip: "相機注視點 Z 偏移比例（相對棋盤深）" })
  cameraLookOffsetZRatio = 0.18;

  // ─── 內部狀態 ─────────────────────────────────────────────────────────────
  private ctrl: BattleController | null = null;
  /** 開場布陣生成的敵兵（applyEnemyInitialDeployment 回傳），等單位渲染器就緒後補播出兵演出（PROG-2-10674） */
  private pendingInitialDeployUnits: readonly TroopUnit[] = [];
  /** 玩家方主將（事件轉接層查詢武將資料） */
  private _pg: GeneralUnit | null = null;
  /** 本實例掛到 globalThis 的 QA 掛鉤（離場時只刪仍屬於本實例的 key，PROG-2-12081 後續） */
  private _qaOwnedGlobals: Map<string, unknown> = new Map();
  /** 敵方主將（事件轉接層查詢武將資料） */
  private _eg: GeneralUnit | null = null;
  /** 當前遭遇戰 ID（用於重開時保持同一關卡） */
  private currentEncounterId = "encounter-001";
  /** 本次戰場入口參數（啟動後不變） */
  private _battleParams: IBattleEntryParams | null = null;
  private _resume: BattleResumeRecorder | null = null;
  /** 場景背景管理元件 */
  private sceneBackground: SceneBackground | null = null;
  private deployRuntime: IDeployRuntimeLike | null = null;
  private tutorialHint: BattleTutorialHint | null = null;
  private defenseGuide: DefenseDeployGuide | null = null;
  /** 敵方新兵種／敵將招式首見提示（PROG-2-11601）；教學戰與守城戰不建立 */
  private firstSightHint: BattleFirstSightHint | null = null;
  /** 底部盟軍列（PROG-2-12169）；本場沒有盟軍就不建 */
  private allyAidBar: AllyAidBar | null = null;
  private allyAidName: string | null = null;
  private enemyIntentView: EnemyIntentView | null = null;
  /** 守城保底券是否還在（用來偵測用券那一刻，PROG-2-10041） */
  private guardTicketHeld = false;
  private skillTargetingFlow: BattleSkillTargetingFlow | null = null;
  private readonly sceneContext = createBattleSceneContext();
  private battleUIBridge: BattleUIBridge | null = null;
  private turnFlowManager: TurnFlowManager | null = null;
  private sceneFlow: BattleSceneFlow | null = null;

  private get _deployPanelRuntime(): IDeployRuntimeLike | null {
    return this.deployRuntime;
  }

  // ─── 生命週期 ─────────────────────────────────────────────────────────────

  private _startupOpacity: UIOpacity | null = null;
  /** 載入期間擋住尚看不見、事件也還沒訂閱的 HUD 按鈕（PROG-2-11130） */
  private _startupGate: BattleStartupInputGate | null = null;

  /** 直拿手機時的「請轉橫」整頁提醒 */
  private _rotateGate: BattleRotateGate | null = null;

  onLoad(): void {
    // 戰場固定橫屏：方向管理器已啟用時鎖橫，離場在 onDestroy 解開
    // 直屏攝影機方案開啟時不鎖橫（見 PortraitBattleCamera.ts）
    if (!PORTRAIT_BATTLE_CAMERA_SWITCH.enabled) peekOrientationManager()?.pushLock('battle', 'landscape');
    if (PORTRAIT_BATTLE_CAMERA_SWITCH.enabled) setBattleFixedHeightPolicy(true);
    const canvas = this.getCanvasNode();
    if (!canvas) return;
    // 不停用 Canvas：子元件仍需初始化，但範例 HUD 不得先曝光或接受點擊。
    this._startupOpacity = canvas.getComponent(UIOpacity) ?? canvas.addComponent(UIOpacity);
    this._startupOpacity.opacity = 0;
    coverDeadline.arm();
    this._startupGate = BattleStartupInputGate.attach(canvas);
    this._rotateGate = BattleRotateGate.attach(canvas);
    const resultOpen = (): boolean => isResultNodeOpen(this.resultPopup?.node);
    const battleEnded = (): boolean => this.ctrl?.state?.battleEndAnnounced === true;
    this._rotateGate.setBattleProbe({ resultOpen, battleEnded });
    // 方向管理器另有一張「請把手機轉橫」遮罩（RotateToLandscapeHost），結算時也要讓位
    setRotateOverlaySuppressor(() => resultOpen() || battleEnded());
  }

  /** 直拿手機時停在這裡：載入、戰鬥計時與教學都等轉橫才開始。回傳 false＝玩家按了「先不打」，不要再往下開戰 */
  private async _waitForLandscape(): Promise<boolean> {
    if (!this._rotateGate?.blocking) return true;
    // 提醒頁等轉橫時先收起載入進度條（開場就 begin 了，會露出 0%）；轉橫後再接上
    SceneLoadProgress.complete();
    // 攻城戰進場前大廳已扣主將壽命（LobbyScene._enterBattle），離場不退，要先講清楚
    const params = this._resolveBattleParams();
    const encounter = await loadEncounter(params.encounterId).catch(() => null);
    const costText = lifespanCommandForBattleKind(encounter?.battleKind) && params.playerGeneralId
      ? battleTr('battle.rotate.siege_cost', '攻城已扣主將壽命，先不打也不會退回')
      : '';
    // 等待時間不算進載入閘門的存活上限，轉橫後重掛
    this._startupGate?.release();
    const shown = this._startupOpacity;
    if (shown) shown.opacity = 255;
    coverDeadline.hold(); // 停在請轉橫是等玩家，不算卡住
    // 按「先不打」就離場；這裡還沒開打，不算「戰後回大廳」
    let left = false;
    await this._rotateGate.waitForLandscape(() => {
      left = true;
      services().scene.switchScene(params.entrySource === 'qa' ? SceneName.Login : SceneName.Lobby);
    }, costText);
    // 「先不打」也會讓等待結束（遮罩收起），換場還沒完成前本節點仍有效，所以要另外記
    coverDeadline.resume(); // 離場也要恢復，下一個畫面的逾時保底才會啟動
    const hidden = this._startupOpacity;
    if (hidden) hidden.opacity = 0;
    if (left || !this.isValid) return false;
    const canvas = this.getCanvasNode();
    if (canvas) this._startupGate = BattleStartupInputGate.attach(canvas);
    SceneLoadProgress.begin(battleTr('battle.scene.preparing', '正在準備戰鬥'), 7);
    return true;
  }

  async start(): Promise<void> {
    SceneLoadProgress.begin(battleTr('battle.scene.preparing', '正在準備戰鬥'), 7);
    UCUFLogger.info(LogCategory.BATTLE, "[BattleScene] start() 開始執行");
    const isBattleCaptureMode = this._isBattleCaptureMode();
    // [UI-2-0026] 預設隱藏 gridDebugLabel，避免場景預設 active=true 時顯示 "label" 佔位符
    if (this.gridDebugLabel && !this.showGridDebug) {
      this.gridDebugLabel.node.active = false;
    }
    try {
      // 1. 初始化服務容器（必須在所有 services() 呼叫之前）
      // 傳入 this.node 作為 hostNode，讓 AudioSystem 得以掛載 AudioSource
      services().initialize(this.node);
      // 不經大廳直接進戰場（登入直進、試玩、直接載場景）時語系字串還沒載入，t(key) 會回傳鍵名（PROG-2-10124）；失敗只警告，與大廳一致
      await services().i18n.ensureLoaded().catch((e) => UCUFLogger.warn(LogCategory.BATTLE, "[BattleScene] 語系字串載入失敗", e));
      if (!(await this._waitForLandscape())) return;
      installBattleSfxGate(); // PROG-2-9481：所有音效走同一個節流閘門
      installBattleButtonFeedback(this.getCanvasNode()); // PROG-2-11206：全部按鈕的點擊音與按壓回饋只在這裡掛
      // ensureGlobalDevOverlay(); // 解耦移除
      UCUFLogger.info(LogCategory.BATTLE, "[BattleScene] ServiceLoader 初始化完成");

      // PROG-2-10156：VFX 池預熱只讀靜態登錄表、不依賴戰場資料，先送出與後面的資料載入並行；結果在開戰前（initBattle 之前）才等。
      // capture mode 只做靜態 UI / HUD 驗證，不需要把整批可選特效池都預熱進來，
      // 否則不存在的可選 prefab 會把 UI residual 報表洗成假噪音。
      const vfxWarm: Promise<void> = isBattleCaptureMode
        ? Promise.resolve()
        : prewarmVfxPools().then(
            () => UCUFLogger.info(LogCategory.BATTLE, "[BattleScene] VFX 池預熱完成"),
            (e) => UCUFLogger.warn(LogCategory.BATTLE, "[BattleScene] VFX 池預熱失敗，特效改為首次使用時載入", e),
          );

      // 2. 建立控制器，載入兵種表
      this.ctrl = new BattleController();
      this._exposeQaBattleReadout();
      // 虎符星級與模板 id 從玩家卡組的卡片實例讀取（PROG-2-0573、PROG-2-0574）；查不到卡時 1★、無模板
      bindBattleTallyInfo(this.ctrl, services().session);
      // 史實合攻（PROG-2-1065）：部隊來源武將的史實關係表；載入失敗時不觸發史實合攻
      await services().loadHistoricalPairs();
      this.ctrl.historicalPairs = services().historicalPairTable();
      // 結義效果（PROG-2-10204）：動態關係快照（義兄弟／戰友）供士氣、援護、合攻讀取
      this.ctrl.dynamicRelations = services().session.dynamicRelations.snapshot();
      await this.ctrl.loadData();
      SceneLoadProgress.step();
      UCUFLogger.info(LogCategory.BATTLE, "[BattleScene] BattleController 資料載入完成");

      // 2.5 載入技能定義至 ActionSystem（skills.json → action.registerSkills）
      // 並行載入 vfx-effects.json，兩者互不依賴，同時送出加速啟動
      await Promise.all([
          services().loadSkills(),
          services().loadVfxEffects(),
          services().loadSeasonModifiers(),
          loadBattleSkillMetadata().catch((e) => UCUFLogger.warn(LogCategory.BATTLE, "[BattleScene] 戰技定義載入失敗，下次重讀", e)),
          prewarmBattleAudioClips(),
      ]);
      UCUFLogger.info(LogCategory.BATTLE, "[BattleScene] ActionSystem + VFX 效果表載入完成");
      SceneLoadProgress.step();

      // 2.6 VFX 池預熱已在上方並行送出（PROG-2-10156）
      if (isBattleCaptureMode) UCUFLogger.info(LogCategory.BATTLE, "[BattleScene] capture mode 略過 VFX 池預熱");

      // 2.7 解析戰場入口參數（統一 Lobby / Preview / Replay 路徑）
      const battleParams = this._resolveBattleParams();
      SceneLoadProgress.step();
      this._battleParams = battleParams;
      this.currentEncounterId = battleParams.encounterId;
      this.sceneContext.encounterId = battleParams.encounterId;
      this.sceneContext.teachingSpirit = battleParams.teachingSpirit ?? null;
      this.sceneContext.lordWarId = battleParams.lordWarId;
      // 戰鬥中途暫存：要在任何用到亂數或折扣的開戰準備之前
      // 先比一次版本：落後的分頁不可清掉或接手另一個分頁的暫存
      if (battleResumeEnabled()) await services().checkStaleTab();
      const resume = new BattleResumeRecorder(battleParams, isBattleCaptureMode);
      this._resume = resume;
      // 接著打：重播在載入遮罩底下做，寫明在等什麼
      if (resume.resuming) sceneLoadState.phase = battleTr('ui.battle_resume.waiting', '正在回到戰場…');

      // 3. 從 encounters.json 讀取遭遇戰設定
      const encounter = await loadEncounter(this.currentEncounterId);
      // 極速決戰可用條件（PROG-2-9709）：關卡資料與設定檔先備好，戰場內再按自動才判得出能不能跳過
      this.sceneContext.encounterStage = encounter ? { id: encounter.id, battleKind: encounter.battleKind, allowQuickResolve: encounter.allowQuickResolve, enemyReserve: encounter.enemyReserve } : null;
      void services().loadQuickResolveConfig();
      const pgId = battleParams.playerGeneralId;
      const egId = battleParams.enemyGeneralId;
      const terrain: TerrainGrid | undefined = encounter?.terrain;
      const backgroundId = resolveSceneBackgroundId(
        battleParams.backgroundId,
        encounter?.backgroundId,
        battleParams.battleTactic ?? encounter?.battleTactic ?? BattleTactic.Normal,
      );

      // 4. 從 JSON 讀取武將設定（失敗時使用預設值）
      const difficulty = resolveAiDifficulty(battleParams.aiDifficulty, encounter?.difficulty);
      const pg = await createGeneral(pgId, Faction.Player);
      const enemyScale = await loadEnemyScale(this.currentEncounterId, difficulty, services().session.aiAdaptiveStreak, playerPowerOfGeneral(pg), egId);
      const eg = await createGeneral(egId, Faction.Enemy, enemyScale);
      // 存為類別欄位，供 RequestGeneralQuickView 事件轉接層查詢
      this._pg = pg;
      this._eg = eg;

      // 4.5 載入 BMFont 傷害數字與登錄 Shader
      await loadDamageFonts();
      services().material.registerShader('unit-base', 'effect:unit-base', 'critical');
      services().material.registerShader('heroine-toon', 'effect:heroine-toon', 'critical');
      await services().material.warmupCritical(this.node);
      SceneLoadProgress.step();

      await vfxWarm; // 開戰前 VFX 池要好（上面與資料載入並行；失敗已在 vfxWarm 內警告，不會丟出）
      // 5. 開始第一場戰鬥（含地形、天氣、戰法）
      // 戰場關係事件帳本（PROG-2-1415）：同一關只觸發一次，已播紀錄隨存檔保存
      this.ctrl.bindRelationEvents(`battle:${this.currentEncounterId}`, services().session.relationEvents);
      // 守城戰（PROG-2-9425）：攻城戰法的守方換成玩家，護城河與城牆加成鏡像到我方
      this.ctrl.configureSiegeDefender(siegeDefenderOf(encounter?.battleKind));
      if (this.ctrl.configureSiegeMorale(battleParams.defenderSiegeTurns) > 0) services().event.emit('SHOW_TOAST', { message: battleTr('battle.siege.morale_banner', '守軍被圍 {0} 回合，人心惶惶', battleParams.defenderSiegeTurns!), duration: 3 });
      this.ctrl.initBattle(
        pg,
        eg,
        terrain,
        battleParams.weather,
        battleParams.battleTactic,
        difficulty,
        enemyScale?.difficulty.difficultyBonus ?? 0,
      );
      // 基本兵種出兵成本＋統率士氣（1227-b）：正式對局開始時決定
      this.ctrl.applyBasicTroopRules();
      // QA 直進入口可指定主將開場生命（PROG-2-9391）；正式入口不帶參數，這行不會動任何東西
      applyQaGeneralStartHp(battleParams, pg, eg);
      // QA 直進入口可指定我方奧義並補滿 SP（拍片／實點用）；正式入口不帶參數
      applyQaPlayerUltimate(battleParams, pg);
      // QA 直進入口可指定我方主將進場名聲，驗證戰中升階（PROG-2-9394）；正式入口不帶參數
      const qaFame = qaPlayerStartFame(battleParams);
      if (qaFame !== null) this.ctrl.overrideBattleFame(Faction.Player, qaFame);
      // 夜襲視野（PROG-2-2132）：只看關卡主題；軍事任務觸發的夜襲戰法是我方優勢，不限視野
      this.ctrl.state.visionRadius = stageThemeVisionRadius(encounter?.stageThemeId);
      this.ctrl.tutorialBattle = battleParams.tutorial === true;
      // 第一年黃巾關（含重打）的穩贏數值；不動 tutorial，教學提示不會跟著出現
      this.ctrl.configureStageProtection(services().session.stageProtectionFor(encounter));
      // 試用傭兵當主將：戰敗必定安全撤退，不可被擒（PROG-2-9393）
      this.ctrl.captureExemptFactions.clear();
      const pgConfig = await loadGeneralConfig(pgId);
      if (pgConfig && isTrialMercenary(pgConfig)) this.ctrl.captureExemptFactions.add(Faction.Player);
      if (enemyScale) this.ctrl.configureAiDifficulty(enemyScale.difficulty);
      // QA 直進入口（PROG-2-9127）：指定敵軍兵種；正式入口不帶此欄位
      if (battleParams.enemyDeployTroops?.length) this.ctrl.overrideEnemyDeployTroops(battleParams.enemyDeployTroops);
      // 敵軍開場布陣（PROG-2-9420）：QA 指定敵兵種時不布陣，維持該入口只出指定兵種
      // 開場布陣的部隊在單位渲染器與事件監聽綁好前就生成，之後補播出兵演出（PROG-2-10674）
      if (!battleParams.enemyDeployTroops?.length) this.pendingInitialDeployUnits = this.ctrl.applyEnemyInitialDeployment(encounter?.enemyInitialDeployment);
      // 關卡回合時限（PROG-2-9423）：瓦口隘 15 回合，時限到依戰果判定
      await this.ctrl.loadTimeUpJudgement();
      // 守城戰（PROG-2-9425）：沒設回合上限時用 data/defense-battle 的上限，時限到判我方勝
      const turnLimitRule = resolveDefenseTurnLimit(encounter, await this.ctrl.loadDefenseBattleConfig());
      this.ctrl.configureEncounterTurnLimit(turnLimitRule.turnLimit, turnLimitRule.timeUpRule);
      // 守城戰我方城寨上限讀 data/defense-battle（PROG-2-9431）
      this.ctrl.applyDefenseFortress();
      // 天氣排程（PROG-2-0401）：入口參數優先，沒有才用 encounter 設定
      const weatherSchedule = battleParams.weatherSchedule ?? encounter?.weatherSchedule;
      if (weatherSchedule) this.ctrl.setWeatherSchedule(weatherSchedule);
      // 名冊武將出戰：部署改扣出征軍勢與糧草（PROG-2-0070）
      // QA 預覽／直進戰場沒有帳本時補模擬帳本，委任才出得了兵（PROG-2-9711）
      const sortie = resolveBattleSortieInput(pg, battleParams.entrySource, encounter);
      const scenePresetId = scenePresetIdOf(encounter?.battleKind);
      if (sortie) this.ctrl.configureSortie({ ...sortie.input, scenePresetId }, { preview: sortie.preview });
      // 戰前檢查出征編制 read model（DS-06）：只記錄，不擋戰鬥；實際生效的參謀／後勤已由 session 過濾
      const support = services().session.getSortieSupportSummary(pg.id);
      const sortieCheck = validateSortieLoadoutReadModel({ Commander_UID: pg.id, Strategist_UID: support.strategist?.id ?? null, Deputy_UID: support.deputy?.id ?? null });
      if (!sortieCheck.ok) UCUFLogger.warn(LogCategory.BATTLE, `[BattleScene] 出征編制 read model 不合法: ${sortieCheck.issues.join(', ')}`);
      // 戰場狀態 read model（DS-06）：糧草、計謀點、精銳上限與編制，開戰時只記錄不擋戰鬥
      const battleSnap = services().battle.getSnapshot();
      const tacticState = this.ctrl.getPlayerTacticPointState();
      const battleStateCheck = validateBattleStateReadModel({
        Current_Food: battleSnap.playerFood,
        Max_Food: services().battle.getMaxFood(),
        Current_Tactic_Points: tacticState.current ?? 0,
        Max_Tactic_Points: tacticState.max ?? 0,
        Elite_Deploy_Cap: getEliteDeployCap(scenePresetId),
        Active_Elite_Count: 0,
        Strategist_UID: support.strategist?.id ?? null,
        Deputy_UID: support.deputy?.id ?? null,
      });
      if (!battleStateCheck.ok) UCUFLogger.warn(LogCategory.BATTLE, `[BattleScene] 戰場狀態 read model 不合法: ${battleStateCheck.issues.join(', ')}`);
      this.ctrl.configureOrderLoyalty(buildOrderLoyalty(pg));

      UCUFLogger.info(LogCategory.BATTLE, "[BattleScene] 戰鬥已初始化");

      // 6. 連結 UI 元件（自動尋找，不依賴 Inspector 綁定）
      const canvas = this.getCanvasNode();
      this.deployRuntime = await ensureDeployPanelRuntime(this.deployHost);
      const hudResult    = ensureHUD(this.hud, this.resultPopup, canvas);
      this.hud           = (hudResult.hud          ?? this.hud)         as any;
      this.resultPopup   = (hudResult.resultPopup  ?? this.resultPopup) as any;
      this.battleLogPanel   = (ensureBattleLogPanel(this.battleLogPanel, canvas) ?? this.battleLogPanel) as any;
      this.battleScenePanel = (ensureBattleScenePanel(this.battleScenePanel, canvas) ?? this.battleScenePanel) as any;
      this.boardRenderer    = (ensureBoardRenderer(this.boardRenderer, this.node.scene, this.boardGapRatio, this.boardTargetDepth) ?? this.boardRenderer) as BoardRenderer;
      if (this.boardRenderer) {
          services().scene.registerBoardRenderer(this.boardRenderer);
      }

      // 6-1. 將已初始化的子面板注入 IBattleScenePanelLike（補足 Inspector 未綁定的引用）
      this.battleScenePanel?.wirePanels({
          battleHUD:      this.hud       ?? undefined,
          battleLogPanel: this.battleLogPanel ?? undefined,
      });

      // 6-2. 填入虎符卡片初始資料（手牌卡組）
      // 手牌綁到玩家持有的卡片實例（PROG-2-0579）：出陣 uid 才對得上星級與戰後經驗的鍵
      // 出戰名單：本場手牌虎符的來源武將 id + 主將，供義兄弟同陣士氣判定（PROG-2-10204）；與再戰共用同一函式（PROG-2-10490）
      await this._qaGrantTallyCards();
      const handLoadout = buildBattleHandLoadout(battleParams.selectedCardIds, pg.id, services().session.tallyCards);
      if (this.ctrl.hasMilitiaCard) handLoadout.cards.push(buildMilitiaHandCard(battleTr('battle.unit.militia', '鄉勇')));
      this.battleScenePanel?.setCards(localizeTallyCardLabels(handLoadout.cards, battleTr));
      this.ctrl.sortieLineupIds = handLoadout.sortieLineupIds;
      // 委任代打虎符手牌（PROG-2-1982）：只注入資料，開關預設關
      this.ctrl.delegateTallyHand = delegateTallyHandOf(handLoadout.cards);
      configureBondMorale(this.ctrl, encounter?.battleKind, pg.id);
      this.battleScenePanel?.setUltimateSkills(buildUltimateSkills(pg));
      SceneLoadProgress.step();
      this.battleScenePanel?.setTacticSummary(buildTacticSummary(pg).label, this.ctrl.getPlayerTacticPointState());
      this.sceneContext.hud = this.hud;
      this.sceneContext.deployRuntime = this._deployPanelRuntime;
      this.sceneContext.battleLogPanel = this.battleLogPanel;
      this.sceneContext.battleScenePanel = this.battleScenePanel;
      // 結束回合二次確認（PROG-2-10878）：還有未行動單位或可出陣名額時第一次按要先確認
      // 沒派兵上場（我方無存活單位）時第一次按就直接跳紅字，不出確認提示（裁決）
      this.battleScenePanel?.setEndTurnNeedsConfirm?.(() => {
        const units = this.ctrl?.state?.units;
        return endTurnShouldConfirm(this.turnFlowManager?.hasPendingPlayerActions() ?? false, units ? units.values() : [], Faction.Player);
      });
      this.sceneContext.strategistHud = ensureStrategistHud(canvas, (this.hud as any)?.node ?? null);
      // 底部輔助將領排（規格 §2.6）：疊在智謀條之上、提示層之下
      this.sceneContext.supportRow = ensureSupportRow(canvas, this.sceneContext.strategistHud?.node ?? null);
      // 點 HUD 頭像叫出的主將快覽小窗（PROG-2-1864）
      ensureGeneralQuickView(canvas);
      // 合攻組合與組合奧義提示（PROG-2-11201）：只顯示
      if (canvas) ComboDeployHintView.mount(canvas, { getController: () => this.ctrl });
      this.sceneContext.boardRenderer = this.boardRenderer;
      this.sceneContext.unitRenderer = this.unitRenderer;
      this.sceneContext.resultPopup = this.resultPopup;
      this.sceneContext.duelChallengePanel = this.duelChallengePanel;
      this.sceneContext.ctrl = this.ctrl;
      this.sceneContext.pg = pg;
      this.sceneContext.eg = eg;
      this.sceneContext.boardCamera = this.getMainCamera();
      this.sceneContext.raycastBoardCell = (screenX, screenY) => this._raycastBoardCell(screenX, screenY);
      this.skillTargetingFlow = new BattleSkillTargetingFlow({
        getCtrl: () => this.ctrl,
        clearBoardSkillPreview: () => this.boardRenderer?.clearSkillPreview(),
        setBoardSkillPreviewCells: (cells) => this.boardRenderer?.setSkillPreviewCells(cells),
        showToast: (msg, duration) => this._deployPanelRuntime?.showToast(msg, duration),
        appendBattleLog: (text) => this.battleLogPanel?.append(text),
        raycastBoardCell: (screenX, screenY) => this._raycastBoardCell(screenX, screenY),
        refreshBattleViews: () => this.refreshBattleViews(),
        setPlateFocus: (ids) => this.unitRenderer?.setPlateFocus(ids),
        showSkillPreviewEntries: (entries) => this.unitRenderer?.showSkillPreview(entries),
        hideSkillPreviewEntries: () => this.unitRenderer?.hideSkillPreview(),
      });
      this.sceneContext.skillTargetingFlow = this.skillTargetingFlow;
      this.battleUIBridge = new BattleUIBridge(this.sceneContext, this);
      this.battleUIBridge.syncStrategistHud();
      // 開場就顯示軍勢／糧草資源列與卡面費用章（doc_spec_1341）
      this.battleUIBridge.refreshResourceViews();
      this.turnFlowManager = new TurnFlowManager(this.sceneContext, this, this.battleUIBridge);
      // 敵方下一手預告（PROG-2-11205）：戰前設定都套完才推估第一回合
      if (canvas) this.enemyIntentView = new EnemyIntentView(canvas, this.sceneContext.strategistHud?.node ?? null, () => this.ctrl);
      // 手機版面（手機戰場版面規格-1222）：平板與電腦不受影響
      if (canvas) {
        BattlePhoneHud.mount(canvas, {
          featGoals: () => this.battleUIBridge?.featGoals() ?? [],
          campCapture: () => Array.from(this.ctrl?.state.tileEffects.values() ?? []).some((effect) => effect.state === 'scene-camp'),
          strategist: () => {
            const general = this.ctrl?.state.playerGeneral;
            const staff = general ? services().session.getSortieSupportSummary(general.id).strategist : null;
            return staff ? { generalId: staff.id, name: battleGeneralDisplayName(staff.id, staff.name, battleTr), int: staff.int ?? staff.stats?.int ?? 0 } : null;
          },
          intel: () => services().session.intel,
          intent: () => this.enemyIntentView?.texts ?? { short: '', full: '', compact: '' },
          atHome: () => this._phoneBoard?.atHome ?? true,
          goHome: () => this._phoneBoard?.goHome(),
          commander: () => {
            const general = this.ctrl?.state.playerGeneral;
            return general ? { generalId: general.id, name: general.name } : null;
          },
          generalLook: (id) => {
            const player = this.ctrl?.state.playerGeneral;
            const unit = [player, this.ctrl?.state.enemyGeneral].find((g) => g?.id === id);
            if (unit) return { rarityTier: unit.rarityTier, rank: unit.generalRank, gender: unit.gender };
            const support = player ? services().session.getSortieSupportSummary(player.id) : null;
            const config = [support?.strategist, support?.deputy].find((g) => g?.id === id);
            return config ? { rarityTier: config.rarityTier, rank: config.generalRank ?? 0, gender: config.gender } : null;
          },
          enemyCommander: () => {
            const general = this.ctrl?.state.enemyGeneral;
            return general ? { generalId: general.id, name: general.name, hpRatio: general.maxHp > 0 ? general.currentHp / general.maxHp : 0 } : null;
          },
          ultimateHelp: () => {
            const general = this.ctrl?.state.playerGeneral;
            return general ? battleUltimateHelp(general) : Promise.resolve(null);
          },
        });
      }
      this.ctrl.publishEnemyIntent();
      this.sceneFlow = new BattleSceneFlow({
        getCtrl: () => this.ctrl,
        getBattleParams: () => this._battleParams,
        getCurrentEncounterId: () => this.currentEncounterId,
        getDeployRuntime: () => this._deployPanelRuntime,
        getHUD: () => this.hud,
        getBattleLogPanel: () => this.battleLogPanel,
        getBattleScenePanel: () => this.battleScenePanel,
        getBoardRenderer: () => this.boardRenderer,
        setPlayerGeneral: (unit) => {
          this._pg = unit;
          this.sceneContext.pg = unit;
        },
        setEnemyGeneral: (unit) => {
          this._eg = unit;
          this.sceneContext.eg = unit;
        },
        refreshBattleViews: () => this.refreshBattleViews(),
        setIsAdvancingTurn: (next) => { this.sceneContext.isAdvancingTurn = next; },
        getIsAdvancingTurn: () => this.sceneContext.isAdvancingTurn,
        setIsDrainingCombatVisual: (next) => { this.sceneContext.isDrainingCombatVisual = next; },
        clearCombatVisualQueue: () => { this.sceneContext.combatVisualQueue.length = 0; },
        cancelPendingSkillTargeting: (showToast) => this.skillTargetingFlow?.cancelPendingSkillTargeting(showToast),
        resetBridgeForRematch: () => this.battleUIBridge?.resetForRematch(),
      });

      // 6-3. 印出正式入口 log（統一格式）
      const cardNames = handLoadout.cards.map(c => c.unitName);
      UCUFLogger.info(LogCategory.BATTLE, formatBattleEntryLog(battleParams, {
        playerName: pg.name,
        enemyName: eg.name,
        encounterName: encounter?.name ?? battleParams.encounterId,
        cardNames,
      }));
      this._deployPanelRuntime?.setTroopSlotButtonsVisible(false);
      UCUFLogger.info(LogCategory.BATTLE, `[BattleScene] 虎符卡片已設置：${handLoadout.cards.length} 張`);

      // 平常不畫格子：拖兵卡、等放主將、新手首戰還沒放出兵時，才畫可放的格
      if (this.boardRenderer) this.boardRenderer.deployRevealProbe = () => !this.sceneContext.isAdvancingTurn && (
        this._deployPanelRuntime?.dragging === true || this.ctrl?.isWaitingDuelPlacement === true
        || (!services().session.firstBattleCleared && !Array.from(this.ctrl?.state.units.values() ?? []).some((u) => u.faction === Faction.Player)));
      this.boardRenderer?.setDeployHintFaction(Faction.Player);
      setupCameraForBoard(this.node.scene!, this.getCanvasNode());
      if (PORTRAIT_BATTLE_CAMERA_SWITCH.enabled) this._attachPortraitPan();
      if (this._bigHeadViewGateOn()) this._attachBigHeadView();
      const labelCanvas = this.getCanvasNode();
      if (labelCanvas && !labelCanvas.getComponent(BattleLabelBatcher)) labelCanvas.addComponent(BattleLabelBatcher);
      this.unitRenderer =(ensureUnitRenderer(this.unitRenderer, this.node.scene, this.boardRenderer, this.getMainCamera(), canvas) ?? this.unitRenderer) as UnitRenderer;
      this.sceneContext.unitRenderer = this.unitRenderer;
      this.sceneContext.boardCamera = this.getMainCamera();
      this._ensureBigHeadRenderer();
      UCUFLogger.info(LogCategory.BATTLE, `[BattleScene] unitRenderer 已連結: ${!!this.unitRenderer}`);
      // 開場布陣的敵兵補播出兵演出：先在第一排落下，之後才會走（PROG-2-10674）
      for (const unit of this.pendingInitialDeployUnits) void this.unitRenderer?.playDeploy(unit);
      this.pendingInitialDeployUnits = [];
      // 戰前預載雙方兵種 Spine 與節點池（PROG-2-10078）：騎兵馬身骨架第一次載入要 2 秒多，不預載就會在戰場上出現得太晚
      // PROG-2-10156：預載先送出不等，與下面 HUD／虎符卡／背景建置並行；單位出現前（訂閱事件、refreshBattleViews 之前）才等。失敗只警告，單位上場時照舊現載。
      const spineWarm: Promise<void> = isBattleCaptureMode ? Promise.resolve()
        : (this.unitRenderer?.prewarmTroopSpines(battleTroopPreloadList(AI_USABLE_TYPES, handLoadout.cards)) ?? Promise.resolve()).then(
            () => UCUFLogger.info(LogCategory.BATTLE, "[BattleScene] 兵種 Spine 預載完成"),
            (e) => UCUFLogger.warn(LogCategory.BATTLE, "[BattleScene] 兵種 Spine 預載失敗，單位上場時現載", e),
          );

      this._deployPanelRuntime?.setController(this.ctrl);
      this._deployPanelRuntime?.registerDragDropCallback((screenX, screenY) => this.turnFlowManager?.doDeployRaycast(screenX, screenY));
      // 部署剋制與路線提示（PROG-2-11151）：只顯示
      if (canvas) {
        DeployLaneHintView.mount(canvas, {
          getController: () => this.ctrl,
          getCellWorldPosition: (lane, depth) => this.boardRenderer?.getCellWorldPosition(lane, depth) ?? null,
          getBoardCamera: () => this.getMainCamera(),
          raycastCell: (x, y) => this._raycastBoardCell(x, y),
          getInfoPanelSpan: () => this.battleScenePanel?.getUnitInfoSpan?.() ?? null,
          setInfoPanelBottomLimit: (y) => this.battleScenePanel?.setUnitInfoBottomLimit?.(y),
        });
      }
      this._deployPanelRuntime?.registerDragHoverCallback?.((point) => {
        this.boardRenderer?.setDeployHoverCell(point ? this._raycastBoardCell(point.x, point.y) : null);
        this._phoneBoard?.onDragPoint(point);
      });
      UCUFLogger.info(LogCategory.BATTLE, `[BattleScene] deployRuntime 已連結: ${!!this._deployPanelRuntime}`);

      const snap = services().battle.getSnapshot();
      // 初始化 DP 顯示（確保 deploy runtime 顯示正確的初始 DP）
      this._deployPanelRuntime?.updateDp(snap.playerFood);
      this.hud?.setPlayerGeneralId(pgId);
      this.hud?.setEnemyGeneralId(egId);
      this.hud?.setPlayerName(pg.name);
      this.hud?.setEnemyName(eg.name);
      // 關卡名優先取語系字串（battle.encounter.name.<id>）；查不到才退回資料表的中文名
      const stageKey = encounter?.nameKey ?? `battle.encounter.name.${encounter?.id ?? ''}`;
      const stageLoc = services().i18n.t(stageKey);
      this.hud?.setStageTitle(formatBattleStageTitle(encounter?.name, stageLoc !== stageKey ? stageLoc : undefined));
      this.hud?.setBattleEnvironment?.(this.ctrl.state.weather, services().session.gameTime.currentSeason);
      // 敵方軍師小 chip（規格 §2.1 3a）：關卡有指定敵方軍師才顯示
      const enemyStrategist = encounter?.enemyStrategistId ? await loadGeneralConfig(encounter.enemyStrategistId) : null;
      this.hud?.setEnemyStrategist?.(enemyStrategist ? { id: enemyStrategist.id, name: enemyStrategist.name } : null);
      // 第一年兩個劇情關（只有它們帶保護）：畫面寫明守到第幾回合，數字跟著 turnLimit
      this.hud?.setHoldTurns?.(firstYearStageProtection(encounter, services().session.isReworkSave())?.turnLimit ?? null, encounter?.id === FIRST_YEAR_WINTER_RAID_ID);
      // 守城戰與有城寨血量的劇情關顯示我方城寨血條（PROG-2-9430）
      this.hud?.setDefenseFortressBarVisible?.(this.ctrl.playerFortressAtRisk, this.ctrl.state.playerFortressMaxHp);
      this.hud?.setFortressHp(Faction.Player, this.ctrl.state.playerFortressHp);
      this.hud?.refresh(
        snap.turn,
        snap.playerFood,
        services().battle.getMaxFood(),
        pg.currentHp,
        pg.maxHp,
        eg.currentHp,
        eg.maxHp,
      );
      if (isBattleCaptureMode && this.hud) {
        const hudReady = await this.hud.waitUntilReady(5000);
        if (!hudReady) {
          UCUFLogger.warn(LogCategory.BATTLE, '[BattleScene] capture mode 等待 BattleHUD ready 逾時，將以目前畫面繼續截圖');
        }

        const [tallyReady, actionReady, logReady] = await Promise.all([
          Promise.resolve(true),
          Promise.resolve(true),
          this.battleLogPanel?.waitUntilReady?.(5000) ?? Promise.resolve(true),
        ]);

        if (!tallyReady || !actionReady || !logReady) {
          UCUFLogger.warn(LogCategory.BATTLE, 
            `[BattleScene] capture mode UI ready 狀態不足 tally:${tallyReady} action:${actionReady} log:${logReady}`,
          );
        }

          const latestSnap = services().battle.getSnapshot();
          this.hud.setPlayerGeneralId(pgId);
          this.hud.setEnemyGeneralId(egId);
        this.hud.setPlayerName(pg.name);
        this.hud.setEnemyName(eg.name);
        this.hud.refresh(
          latestSnap.turn,
          latestSnap.playerFood,
          services().battle.getMaxFood(),
          pg.currentHp,
          pg.maxHp,
          eg.currentHp,
          eg.maxHp,
        );
      }
      UCUFLogger.info(LogCategory.BATTLE, `[BattleScene] HUD 已刷新: ${!!this.hud}`);
      this.battleLogPanel?.clear();
      appendLogTr(this.battleLogPanel, 'battle.log.turn_start', '第 {0} 回合開始，糧草 {1}', snap.turn, snap.playerFood);
      const turnLimitLine = battleParams.tutorial ? null : turnLimitIntroLine(turnLimitRule.turnLimit, turnLimitRule.timeUpRule);
      if (turnLimitLine) this.battleLogPanel?.append(turnLimitLine);
      if (battleParams.tutorial) appendLogTr(this.battleLogPanel, 'battle.tutorial.turn_limit', '首戰教學最多 {0} 回合；守到最後敵軍會自行退兵，算我方獲勝。也可隨時從「退」確認撤退。', GAME_CONFIG.TUTORIAL_TURN_LIMIT);
      if (sortie?.neighborFood) {
        this.battleLogPanel?.append(neighborFoodLine());
        this._deployPanelRuntime?.showToast(neighborFoodLine());
      }
      const deputyLine = deputySupportLine(support.deputy?.name, support.deputyBonus.foodCapBonus);
      if (deputyLine) this.battleLogPanel?.append(deputyLine);
      if (enemyScale?.adaptiveHint) this.battleLogPanel?.append(enemyScale.adaptiveHint);
      for (const line of openingAiLogLinesOf(egId, eg.name, difficulty)) this.battleLogPanel?.append(line);
      this.presentSceneGambitFeedback();
      this.turnFlowManager?.resetAutoPause();
      this.playTurnBanner(Faction.Player);
      this.turnFlowManager?.onPlanningStart();

      // 8. 初始背景與切換功能（Debug UI）
      this.sceneBackground = await initSceneBackground(this.node.scene!, backgroundId);
      // 棋盤上移讓位：棋盤與底圖同一個相似變換，最下排綠格不被底排蓋住（PROG-2-10567）
      await applyBoardViewLayout(this.node.scene!, this.boardRenderer, this.sceneBackground);
      if (canvas) this._mountPhoneBoard(canvas);
      SceneLoadProgress.step();
      // 切換背景是開發用按鈕，正式打包不顯示（PROG-2-1086）
      if (!isBattleCaptureMode && DEV) {
        addBackgroundSwitchUI(canvas, this.sceneBackground, this._deployPanelRuntime);
      }

      await spineWarm; // 單位出現前 Spine 要好（PROG-2-10078 的預載行為不變，只是不再擋住中間的 HUD 建置）

      // 7. 訂閱事件，驅動 UI 更新
      this.battleUIBridge?.subscribeEvents({
        onEndTurn: () => this._onEndTurn(),
        onPlayerDeployed: () => this._onPlayerDeployed(),
        onTactics: () => this._onTactics(),
        onGeneralDuelRequest: () => this._onGeneralDuelRequest(),
        onBoardPlacement: (x, y) => this.turnFlowManager?.doDeployRaycast(x, y),
        onReplay: () => this.onReplay(),
        onReplayAsync: () => this.restartBattle(),
        onBack: () => this._onBackToLobby(),
        onAutoPlayStarted: () => this.turnFlowManager?.scheduleAutoPlayEndTurn(),
      });
      this.refreshBattleViews();
      let autoPlayPref = false;
      // 首戰預設倍速（PROG-2-10072）：訂閱事件後才設，離場時 unsubscribeEvents 會還原為 x1
      if (battleParams.tutorial) {
        const speed = GAME_CONFIG.tutorialDefaultBattleSpeed;
        setBattleTimeScale(speed);
        this.battleLogPanel?.setSpeed?.(speed);
        if (speed === 2) {
          this.battleLogPanel?.append(services().i18n.t('ui.battle.tutorial.speed_x2'));
          this.deployRuntime?.showToast(services().i18n.t('ui.battle.tutorial.speed_x2_toast'), 3, { surviveOverlay: true });
        }
        // 開戰白話目標（PROG-2-11709）：守滿回合退兵算勝，只是說明，勝負規則不變
        this.deployRuntime?.showToast(services().i18n.t('ui.battle.tutorial.goal_toast', String(GAME_CONFIG.TUTORIAL_TURN_LIMIT)), 5, { surviveOverlay: true });
      } else {
        // 跨場保存的戰鬥控制（PROG-2-speed-remember）：上一場關戰前的 x2／自動代打，這一場開戰自動套用；首戰教學不套用，維持教學預設
        const controlPrefs = loadBattleControlPrefs();
        if (controlPrefs.speed === 2) {
          setBattleTimeScale(2);
          this.battleLogPanel?.setSpeed?.(2);
        }
        autoPlayPref = controlPrefs.autoPlay === true;
        // 開關關著：照舊在這裡就開
        if (autoPlayPref && !battleResumeEnabled()) services().event.emit(EVENT_NAMES.AutoBattleToggled, true);
      }
      if (battleParams.tutorial) {
        this.tutorialHint = new BattleTutorialHint(services().event,
          msg => this.deployRuntime?.showToast(msg, 5),
          hint => services().event.emit('first-battle-guide', hint),
          () => ({ current: this.ctrl!.state.playerGeneral?.currentSp ?? 0, max: this.ctrl!.state.playerGeneral?.maxSp ?? 0 }));
      }
      if (this.ctrl?.openingEngineerThreat) {
        const hint = battleTr('battle.stage.engineer_hint', '工兵在拆寨，先攔住他們！');
        this.battleLogPanel?.append(hint);
        this.deployRuntime?.showToast(hint, 5, { surviveOverlay: true });
      }
      // 年終守城玩家引導（PROG-2-10019）：進場提示＋部署階段橫幅；未部署的開戰閘門在 TurnFlowManager／BattleUIBridge
      if (!battleParams.tutorial && this.ctrl?.state.siegeDefender === Faction.Player) {
        const lookup = withDefenseGuideFallback((key, ...args) => services().i18n.t(key, ...args));
        this.deployRuntime?.showToast(lookup('ui.battle.defense.entry', String(this.ctrl.defenseBattle.turnLimit)), 5);
        // 保底兵（PROG-2-10023）：沒卡或糧草不足以部署任何兵種時發一張步兵卡，閘門才不會卡死
        if (this.ctrl.grantDefenseGuardInfantry()) {
          this.deployRuntime?.showToast(lookup('ui.battle.defense.guard_granted', services().i18n.t('ui.general.aptitude.troop_infantry')), 5);
          this.battleScenePanel?.setGuardTicket?.(TroopType.Infantry); // 能用券的卡面加「保」小標（PROG-2-10041）
          this.guardTicketHeld = true;
        }
        this.defenseGuide = new DefenseDeployGuide(services().event, lookup, hint => services().event.emit('first-battle-guide', hint), 0);
      }
      // 盟軍援軍（PROG-2-12169）：第 2 回合自動到場；底部盟軍列只顯示、不可拖
      if (battleParams.allyAid && !battleParams.tutorial) {
        this.ctrl?.configureAllyAid({ generalName: battleParams.allyAid.generalName, troop: battleParams.allyAid.troop as TroopType, ref: battleParams.allyAid.ref });
        this.allyAidName = battleParams.allyAid.generalName;
        if (this.ctrl) this.ctrl.onAllyAidChanged = () => this.refreshBattleViews();
        const canvas = this.getCanvasNode();
        if (canvas) {
          this.allyAidBar = new AllyAidBar();
          this.allyAidBar.mount(canvas);
        }
      }
      // 新鮮感提示（PROG-2-11601）：只在非教學、非守城戰；沿用教學浮窗，不新增版面
      if (!battleParams.tutorial && !this.defenseGuide) {
        this.firstSightHint = new BattleFirstSightHint(services().event, hint => services().event.emit('first-battle-guide', hint));
      }

      // 接著打的是再戰那一場：照原樣再走一次再戰流程
      if (resume.resumingRematch) {
        resume.rewindForRematch();
        await this.sceneFlow!.restartBattle();
        if (resume.resumingFreeRetry) this.battleUIBridge!.restoreFreeRetry();
      }
      if (resume.rewardSeed !== null) this.battleUIBridge!.battleRewardSeed = resume.rewardSeed;
      this.battleUIBridge!.onBattleSettling = () => {
        const recorder = this._resume;
        if (recorder?.takenOver) return false;
        return () => { recorder?.settle(); };
      };
      this.battleUIBridge!.onFreeRetryStarted = () => this._resume?.markFreeRetry();
      this.battleUIBridge!.isStillOwner = () => !this._resume?.takenOver;
      this.battleUIBridge!.onQuickResolved = (quick) => this._resume?.holdQuickResult(quick);
      // 副將開場放招要在掛紀錄器（與重播）之前，重開時照樣先做一次
      if (battleResumeEnabled()) this.battleUIBridge!.openDeputyAutoCast();
      // 接著打：戰功目標表載完才重播，否則重播的事件全漏掉
      if (resume.resuming) await this.battleUIBridge!.featsReady();
      if (!resume.ready(this.ctrl, this.battleUIBridge!.battleRewardSeed)) {
        coverDeadline.done();
        const refusedToast = resume.refusedMessage;
        if (refusedToast) services().event.emit('SHOW_TOAST', { message: services().i18n.tr(refusedToast.key, refusedToast.fallback), duration: 3 });
        services().scene.switchScene(SceneName.Lobby); // 大廳會說明接不回來的原因
        return;
      }
      if (resume.resuming) services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.battle_resume.continued', '接著打上一場'), duration: 3 });
      // 跨場記住的自動代打掛好紀錄器後才開，代打的回合才記得到
      if (battleResumeEnabled() && autoPlayPref && !resume.resuming) services().event.emit(EVENT_NAMES.AutoBattleToggled, true);

      if (this.hud && !(await this.hud.waitUntilReady(15000))) {
        throw new Error('戰鬥 HUD 初始化逾時');
      }
      await this.battleScenePanel?.actionCommandComposite?.waitUntilReady(15000);
      // 首次繪製才編譯的 GPU 著色器（單位網格、遮罩、3D 粒子）與手牌兵模在載入畫面蓋著時先備好（PROG-2-10590）；失敗只警告
      if (!isBattleCaptureMode) await warmBattleShaders(this.node, this.getCanvasNode(), pg.id, handLoadout.cards).catch(() => undefined);
      // 確保所有在非同步建構完成後才就緒的 HUD 與行動指令元件同步到初始戰鬥數值（Issue #2159）
      this.refreshBattleViews();
      SceneLoadProgress.step();
      SceneLoadProgress.complete();
      if (this._startupOpacity) this._startupOpacity.opacity = 255;
      coverDeadline.done();
      this._releaseStartupGate();
      if (!battleResumeEnabled()) this.battleUIBridge?.openDeputyAutoCast();
      if (resume.resuming) {
        continueResumedBattle(resume, this.turnFlowManager, this.battleUIBridge);
        // 接回的場揭幕、接續完才開代打，免得蓋著幕先打一回合
        if (autoPlayPref && resume.resuming.mode !== 'abandon' && !resume.heldQuickResult) services().event.emit(EVENT_NAMES.AutoBattleToggled, true);
      }
      // 開場就站在場上的敵軍（遭遇初始部署）不經過部署事件，畫面就緒後補一次首見判定（PROG-2-11601）
      this.firstSightHint?.noticeEnemyTroops(Array.from(this.ctrl?.state.units.values() ?? []).filter(u => u.faction === Faction.Enemy).map(u => u.type));
      await this._signalCaptureReadyIfNeeded();
      // 戰場 BGM（PROG-2-10134）：UI 就緒、玩家看得到戰場時才開始，開戰段淡入後交叉淡入緊張段；截圖模式不播
      if (!isBattleCaptureMode) startBattleBgm();

      UCUFLogger.info(LogCategory.BATTLE, "[BattleScene] ✅ start() 全部完成");
    } catch (e) {
      // 場景已經離開（銷毀）：舊流程的失敗不可在下一個畫面跳出重載面板
      if (!this.isValid) return;
      SceneLoadProgress.fail();
      coverDeadline.fail(); // 不用等上限，直接給「重試／重新整理」
      UCUFLogger.error(LogCategory.BATTLE, "[BattleScene] ❌ start() 發生錯誤:", e);
      this._signalCaptureErrorIfNeeded(e);
      // 失敗也不曝光範例 HUD；顯示可理解的錯誤，避免永久黑畫面。
      const canvas = this.getCanvasNode();
      if (canvas) {
        for (const child of canvas.children) {
          const opacity = child.getComponent(UIOpacity) ?? child.addComponent(UIOpacity);
          opacity.opacity = 0;
        }
        const errorNode = new Node('BattleLoadError');
        errorNode.layer = canvas.layer;
        errorNode.parent = canvas;
        errorNode.addComponent(UITransform).setContentSize(1200, 160);
        const label = errorNode.addComponent(Label);
        label.string = battleTr('battle.error.load_failed', '戰鬥載入失敗，請重新整理頁面再試。');
        label.fontSize = 32;
        label.lineHeight = 44;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        if (this._startupOpacity) this._startupOpacity.opacity = 255;
      }

    } finally {
      // 任何失敗路徑都不可讓按鈕一直被擋住（PROG-2-11130）
      this._releaseStartupGate();
    }
  }

  private _releaseStartupGate(): void {
    this._startupGate?.release();
    this._startupGate = null;
  }

  /** 直屏攝影機方案：拖曳平移與「回到我方」鈕（開關開時才接） */
  private _portraitPan: PortraitBattlePan | null = null;

  private _attachPortraitPan(): void {
    const canvas = this.getCanvasNode();
    const cam3d = this.getMainCamera();
    const br = this.boardRenderer;
    if (!canvas || !cam3d || !br || this._portraitPan) return;
    const deployNode = (this._deployPanelRuntime as unknown as { node?: Node } | null)?.node ?? null;
    this._portraitPan = new PortraitBattlePan({
      canvas,
      camNode: cam3d.node,
      getCamera: () => this.getMainCamera(),
      boardWorldWidth: br.cols * (br.cellSize + br.cellGap),
      isOccupiedAt: (x, y) => isPointOnUi(canvas, x, y, deployNode ? [deployNode] : []) || this._raycastBoardCell(x, y) !== null,
    });
    this._portraitPan.attach();
    buildRecenterButton(canvas, battleTr('battle.portrait.recenter', '回到我方'), () => this._portraitPan?.recenterToOwnSide());
  }

  /** 大頭版視角鈕（段①）：開關開時才接；開場視角依裝置偏好（直屏預設正面，橫屏斜角） */
  private _bigHeadViewMode: BattleViewMode = 'angled';
  private _bigHeadViewBtn: Node | null = null;
  /** 視角鈕是否接上（開關預設關；QA 以 ?qaBattle=1 加已存的偏好啟用） */
  private _bigHeadViewOn = false;

  private _bigHeadViewGateOn(): boolean {
    const search = (globalThis as any)?.window?.location?.search;
    return bigHeadViewEnabled({ qaBattle: isQaBattleSearch(search), savedPref: loadBigHeadViewPref() });
  }

  private _attachBigHeadView(): void {
    const canvas = this.getCanvasNode();
    if (!canvas || this._bigHeadViewBtn) return;
    this._bigHeadViewOn = true;
    const vis = view.getVisibleSize();
    this._bigHeadViewMode = initialBattleViewMode(vis.height >= vis.width, loadBigHeadViewPref());
    this._bigHeadViewBtn = buildBigHeadViewButton(canvas, this._bigHeadViewLabel(), () => this._onBigHeadViewToggle());
  }

  private _bigHeadViewLabel(): string {
    const name = this._bigHeadViewMode === 'front'
      ? battleTr('battle.bighead.mode.front', '正面')
      : battleTr('battle.bighead.mode.angled', '斜角');
    return battleTr('battle.bighead.view', '視角 {0}', name);
  }

  private _onBigHeadViewToggle(): void {
    const c = this.sceneContext;
    const next = toggleBattleViewMode(this._bigHeadViewMode, {
      enabled: this._bigHeadViewOn,
      busy: c.isAdvancingTurn || c.isDrainingCombatVisual || c.combatVisualQueue.length > 0,
    });
    if (next === this._bigHeadViewMode) return;
    this._bigHeadViewMode = next;
    saveBigHeadViewPref(next);
    this._phoneBoard?.resetZoom();
    setBigHeadViewButtonText(this._bigHeadViewBtn, this._bigHeadViewLabel());
    this._applyBigHeadMode();
    if (this.ctrl && this.unitRenderer) this.unitRenderer.renderState(this.ctrl.state);
    this._syncBigHead();
  }

  /** 大頭版正面渲染器：閘控不成立就不建；掛在單位世界根下，跟攝影機 pan/zoom 一起動 */
  private _bigHeadRenderer: BigHeadUnitRenderer | null = null;

  private _ensureBigHeadRenderer(): void {
    if (!this._bigHeadViewOn || this._bigHeadRenderer || !this.unitRenderer) return;
    const parent = this.unitRenderer.getBigHeadParent();
    if (!parent) return;
    this._bigHeadRenderer = new BigHeadUnitRenderer(parent);
    this._bigHeadRenderer.setScheduler((cb, sec) => this.scheduleOnce(cb, sec));
    this.sceneContext.bigHeadStrike = (a, t, struck) => this._bigHeadRenderer?.strike(a, t, struck);
    this._applyBigHeadMode();
    this._syncBigHead();
  }

  /** 依目前視角設定造型隱藏與大頭顯示（切回斜角：造型 active 還原，大頭隱藏） */
  private _applyBigHeadMode(): void {
    const front = this._bigHeadViewMode === 'front';
    this.unitRenderer?.setFrontViewUnitsHidden(front);
    this._bigHeadRenderer?.setActive(front);
  }

  private _syncBigHead(): void {
    const r = this._bigHeadRenderer;
    if (!r || !this.ctrl || !this.unitRenderer) return;
    const units: BigHeadUnitInput[] = [];
    this.ctrl.state.units.forEach((u) => {
      if (u.currentHp <= 0) return;
      const worldPos = this.unitRenderer?.getBigHeadWorldPos(u.lane, u.depth);
      if (!worldPos) return;
      units.push({
        key: u.id,
        generalId: this.unitRenderer?.getBigHeadGeneralId(u),
        troopType: String(u.type),
        label: u.name,
        isEnemy: u.faction === Faction.Enemy,
        worldPos,
      });
    });
    r.sync(units);
  }

  onDestroy(): void {
    coverDeadline.done();
    setMatchDeployCost(null); // 離開戰場：畫面成本回到出貨旗標
    this.sceneContext.bigHeadStrike = null;
    this._bigHeadRenderer?.destroy();
    this._bigHeadRenderer = null;
    this._phoneBoard?.dispose();
    this._phoneBoard = null;
    this._portraitPan?.detach();
    this._portraitPan = null;
    peekOrientationManager()?.popLock('battle');
    setRotateOverlaySuppressor(null);
    if (PORTRAIT_BATTLE_CAMERA_SWITCH.enabled) setBattleFixedHeightPolicy(false);
    uninstallBattleSfxGate();
    releaseQaGlobals(globalThis as unknown as Record<string, unknown>, this._qaOwnedGlobals);
    uninstallBattleButtonFeedback();
    this.sceneContext.combatVisualQueue.length = 0;
    this.sceneContext.isDrainingCombatVisual = false;
    this.sceneContext.isAdvancingTurn = false;
    this.sceneContext.isDuelPanelActive = false;
    this.skillTargetingFlow?.cancelPendingSkillTargeting(false);
    this.battleUIBridge?.unsubscribeEvents();
    this.defenseGuide?.dispose();
    this.defenseGuide = null;
    this.enemyIntentView?.dispose();
    this.enemyIntentView = null;
    this.tutorialHint?.dispose();
    this.tutorialHint = null;
    this.firstSightHint?.dispose();
    this.firstSightHint = null;
    this.sceneContext.skillTargetingFlow = null;
    this.sceneContext.raycastBoardCell = null;
    this.battleUIBridge = null;
    this.turnFlowManager = null;
    this.sceneFlow = null;
    // 還掉戰鬥中借的立繪／半身像（只還帶 battle-art 標籤、且只扣自己借的次數；別的畫面持有的圖不受影響）
    try { services().resource.releaseByTag(BATTLE_ART_TAG); } catch { /* 服務已拆除就略過 */ }
  }

  /**
   * 僅限 `?qaBattle=1&qaTally=1`（PROG-2-10490 實跑用）：QA 存檔沒有持有虎符時，登記每個兵種各一張持有虎符，
   * 讓手牌綁到真實持有實例（uid 才有值）。templateId 留空，出陣名單仍只有主將。遊戲規則不變。
   */
  private async _qaGrantTallyCards(): Promise<void> {
    const mode = parseQaTallyMode((globalThis as any)?.window?.location?.search);
    if (mode === 'off') return;
    if (mode === 'mixed') {
      // 七階外框＋缺兵驗收資料（PROG-2-10881）：七張持有卡，手牌缺兵覆寫在 BattleUIBridge.refreshResourceViews
      // qaTallyPage=0／1 輪播七階（手牌只有 4 格）；兵種對齊預設手牌（PROG-2-11007）
      const search = (globalThis as any)?.window?.location?.search;
      await services().session.registerTallyCards(
        buildQaMixedTallyCards(buildTallyCards().map((card) => card.unitType), parseQaTallyPage(search)),
      );
      return;
    }
    const cards: TigerTallyCard[] = ['cavalry', 'infantry', 'shield', 'archer'].map((troopType) => ({
      uid: `qa-tally-${troopType}`,
      templateId: '',
      sourceGeneralUid: 'qa',
      quality: 'R',
      score: 0,
      source: 'reward',
      producedSeason: 0,
      troopType,
      stars: 1,
      battleExp: 0,
    }));
    await services().session.registerTallyCards(cards);
  }

  /**
   * 僅限 `?qaBattle=1`：掛 window.__qaBattleUnits()，唯讀回傳部隊的邏輯格（lane／depth）與血量，
   * 供 QA 腳本以真實路徑核對小兵前進與部署結果（不影響遊戲邏輯）。
   */
  private _exposeQaBattleReadout(): void {
    try {
      const g = globalThis as any;
      const q = new URLSearchParams(g?.window?.location?.search ?? '');
      const flag = q.get('qaBattle');
      if (flag !== '1' && flag !== 'true') return;
      // 再戰實跑掛鉤（PROG-2-10490）：強制我方勝利（走正式結算路徑）、讀出主將／虎符手牌實例／出征帳本
      g.__qaForceVictory = () => (this.ctrl ? this.ctrl.qaForcePlayerVictory() : null);
      g.__qaForceDefeat = () => (this.ctrl ? this.ctrl.qaForcePlayerDefeat() : null);
      // 精力提示實跑（PROG-2-11635）：設我方主將精力並發出精力變化事件
      g.__qaSetPlayerVitality = (v: number) => (this.ctrl ? this.ctrl.qaSetPlayerVitality(Number(v)) : null);
      g.__qaBattleState = () => {
        const sortie = this.ctrl?.getSortieState?.() ?? null;
        const cards = (((this.battleScenePanel as any)?.tigerTallyComposite?._cards) ?? []) as any[];
        return {
          mainId: this._pg?.id ?? null,
          enemyId: this._eg?.id ?? null,
          sortieLineupIds: [...(this.ctrl?.sortieLineupIds ?? [])],
          handCards: cards.map((c) => ({ unitType: c.unitType, instanceUid: c.instanceUid ?? null, qualityTier: c.qualityTier ?? null, starLevel: c.starLevel ?? null })),
          sortie: sortie ? { poolCurrent: sortie.poolCurrent, poolMax: sortie.poolMax, food: sortie.food, maxFood: sortie.maxFood, foodSpent: sortie.foodSpent, fieldUnitLimit: sortie.fieldUnitLimit, eliteCap: sortie.eliteCap } : null,
          turn: this.ctrl?.state?.turn ?? null,
          battleEndAnnounced: this.ctrl?.state?.battleEndAnnounced ?? null,
        };
      };
      // 無部隊時的表現層驗收（PROG-2-11842）：生成雙方部隊、放奧義、指定風格受擊、陣亡、騎兵放招；邏輯與開關在 QaBattleHooks
      installQaBattleHooks(g, g?.window?.location?.search, {
        spawnTroop: (faction, troop, lane, depth) => this.ctrl?.qaSpawnTroop(faction as Faction, troop, lane, depth) ?? null,
        listUnits: () => ({
          // generalId：武將單位的武將代號（GeneralUnit.templateId），小兵為 null，方便 QA 指定武將
          state: Array.from(this.ctrl?.state?.units?.values() ?? []).map((u: any) => ({ id: u.id, faction: u.faction, type: u.type, generalId: u.templateId ?? null, name: u.name ?? null, lane: u.lane, laneNo: (u.lane ?? -1) + 1, depth: u.depth, hp: u.currentHp })),
          views: this.unitRenderer?.qaViewUnitIds?.() ?? [],
        }),
        castUltimate: (generalId, faction, effectKey) => this.battleUIBridge?.qaPlayUltimate(generalId, faction as Faction, effectKey) ?? null,
        hitUnit: (unitId, style) => this.battleUIBridge?.qaPlayUnitHit(unitId, style) ?? false,
        killUnit: (unitId) => {
          if (/^(player|enemy)-general-/.test(unitId)) return this.battleUIBridge?.qaPlayUnitDeath(unitId) ?? false;
          return this.ctrl?.qaKillTroop(unitId) ?? false;
        },
        castUnit: (unitId) => this.unitRenderer?.qaPlayUnitCast(unitId) ?? false,
        forceDuel: () => this.ctrl?.startGeneralDuel() ?? 'no-controller',
        setFeatsOpen: (open) => this.battleUIBridge?.qaSetFeatsOpen(open) ?? false,
        appendLog: (text) => this.battleUIBridge?.qaAppendLog(text) ?? false,
        showTurnTip: (turn) => this.tutorialHint?.qaShowTurnTip(turn) ?? false,
        defeatGeneral: (unitId) => this.ctrl?.qaKillTroop(unitId) ?? false,
        applyBuffs: (unitId, count) => this.ctrl?.qaApplyStatusBurst(unitId, count) ?? 0,
        healAllies: (amount) => this.ctrl?.qaHealAllies(amount) ?? 0,
        critHit: (unitId, damage) => this.ctrl?.qaCritHit(unitId, damage) ?? false,
        spawnGeneral: async (side, generalId) => {
          // 沒指定武將時：我方趙雲、敵方呂布（資料表都有）；讀不到武將回 null，不拋錯
          const faction = side === 'enemy' ? Faction.Enemy : Faction.Player;
          const id = generalId ?? (faction === Faction.Player ? 'zhao-yun' : 'lu-bu');
          try {
            const general = await createGeneral(id, faction);
            return this.ctrl?.qaSpawnGeneralUnit(general) ?? null;
          } catch {
            return null;
          }
        },
        setMainGeneral: async (side, generalId) => {
          // 只換顯示用的主將物件（血量／SP 沿用）；讀不到武將回 false，不拋錯
          const faction = side === 'enemy' ? Faction.Enemy : Faction.Player;
          try {
            const general = await createGeneral(generalId, faction);
            const state = this.ctrl?.state;
            const old = state?.getGeneral(faction);
            if (!state || !old) return false;
            general.currentHp = old.currentHp; general.maxHp = old.maxHp; general.currentSp = old.currentSp;
            if (faction === Faction.Player) state.playerGeneral = general; else state.enemyGeneral = general;
            return true;
          } catch {
            return false;
          }
        },
        allyAidState: () => (this.ctrl && this.allyAidName ? { name: this.allyAidName, ...this.ctrl.getAllyAidReport(), debug: this.ctrl.getAllyAidDebug(), turn: services().battle.getSnapshot().turn, bar: this.allyAidBar?.debugState() ?? null } : null),
        useWeatherItem: (item) => {
          const r = this.ctrl?.useWeatherItem(item as any);
          return r ? (r.ok ? 'ok' : (r.reason ?? 'not-ok')) : 'no-controller';
        },
      });
      g.__qaBattleUnits = () => {
        const units = this.ctrl?.state?.units;
        if (!units) return [];
        return Array.from(units.values()).map((u: any) => ({
          id: u.id,
          faction: u.faction,
          lane: u.lane,
          depth: u.depth,
          currentHp: u.currentHp,
          alive: u.currentHp > 0,
        }));
      };
      // 記下本實例掛上的 QA 全域，離場時解除（只有 ?qaBattle=1 才會走到這裡）
      this._qaOwnedGlobals = snapshotQaGlobals(g, [
        '__qaForceVictory', '__qaForceDefeat', '__qaSetPlayerVitality', '__qaBattleState', '__qaBattleUnits',
        ...QA_BATTLE_HOOK_NAMES,
      ]);
    } catch {
      // 無 window 環境略過
    }
  }

  private _isBattleCaptureMode(): boolean {
    try {
      const globalScope = globalThis as any;
      const search = globalScope?.window?.location?.search as string | undefined;
      const query = new URLSearchParams(search ?? '');
      const queryMode = query.get('previewMode') ?? query.get('PREVIEW_MODE');
      const queryTarget = query.get('previewTarget') ?? query.get('PREVIEW_TARGET');

      let storedMode = '';
      let storedTarget = '';
      try {
        storedMode = globalScope?.window?.localStorage?.getItem('PREVIEW_MODE') ?? '';
        storedTarget = globalScope?.window?.localStorage?.getItem('PREVIEW_TARGET') ?? '';
      } catch {
        // localStorage 在部分 preview 環境可能不可用，不影響 query 判斷
      }

      const previewMode = queryMode === 'true' || queryMode === '1' || storedMode === 'true';
      const previewTarget = queryTarget ?? storedTarget;
      // target 5 = 直接 BattleScene preview；target 11 = BattleSceneFromLobby preview
      return previewMode && (previewTarget === '5' || previewTarget === '11');
    } catch {
      return false;
    }
  }

  /**
   * 統一解析戰場入口參數。
   * 優先讀 SceneManager 透傳的 data（Lobby 正式入口），
   * 若為空（Preview / capture / replay）則使用 DEFAULT_BATTLE_ENTRY_PARAMS。
   */
  private _resolveBattleParams(): IBattleEntryParams {
    try {
      const sceneData = services().scene.getTargetScene()?.data;
      if (sceneData && typeof sceneData === 'object' && 'entrySource' in sceneData) {
        return sceneData as IBattleEntryParams;
      }
    } catch {
      // SceneManager 可能尚未初始化（preview 直接 loadScene 場景時）
    }
    return { ...DEFAULT_BATTLE_ENTRY_PARAMS };
  }

  private _setBattleCaptureState(status: 'ready' | 'error', error?: unknown): void {
    const globalScope = globalThis as any;
    globalScope.__UI_CAPTURE_STATE__ = {
      status,
      screenId: 'battle-scene',
      timestamp: Date.now(),
      error: error ? String(error) : undefined,
    };

    try {
      globalScope?.window?.localStorage?.setItem(
        'UI_CAPTURE_STATE',
        JSON.stringify(globalScope.__UI_CAPTURE_STATE__),
      );
    } catch {
      // localStorage 不可用時略過，保留 window 全域訊號即可
    }
  }

  private async _signalCaptureReadyIfNeeded(): Promise<void> {
    if (!this._isBattleCaptureMode()) return;

    await new Promise<void>((resolve) => {
      this.scheduleOnce(() => resolve(), 0);
    });

    this._setBattleCaptureState('ready');
  }

  private _signalCaptureErrorIfNeeded(error: unknown): void {
    if (!this._isBattleCaptureMode()) return;
    this._setBattleCaptureState('error', error);
  }

  /** 戰鬥結果彈窗「返回」：回大廳，讓結緣→培育→戰場→傳承循環能接續。 */
  private _onBackToLobby(): void {
    UCUFLogger.info(LogCategory.LIFECYCLE, "[BattleScene] 結果彈窗返回大廳");
    // 戰後首次回大廳靜默閘：大廳只留俘虜處置，日報／季報／紅顏來信收進信箱
    if (this._battleParams?.entrySource !== 'qa') markReturnFromBattle();
    // QA 直進入口（PROG-2-9127）沒有走大廳，結算後回登入畫面
    services().scene.switchScene(this._battleParams?.entrySource === 'qa' ? SceneName.Login : SceneName.Lobby);
  }

  private onReplay(): void {
    if (!battleResumeEnabled()) { this.sceneFlow?.onReplay(); return; }
    void this.restartBattle();
  }

  private presentSceneGambitFeedback(): void {
    this.sceneFlow?.presentSceneGambitFeedback();
  }

  private _syncSceneGambitStatus(): void {
    this.sceneFlow?.syncSceneGambitStatus();
  }

  private playTurnBanner(faction: Faction): void {
    this.sceneFlow?.playTurnBanner(faction);
  }

  // ─── 重新開局 ─────────────────────────────────────────────────────────────

  private async restartBattle(): Promise<boolean> {
    if (this.battleUIBridge?.blockIfTakenOver()) return false;
    // 再戰那一場也要能暫存：亂數起點在再戰準備之前記
    if (battleResumeEnabled()) await services().checkStaleTab();
    this._resume?.settle();
    const resume = this._battleParams ? new BattleResumeRecorder(this._battleParams, this._isBattleCaptureMode(), true) : null;
    // 新紀錄器建立時就拿走分頁鎖：同時換上，載入中或載入失敗才不會被判成另一分頁接手
    if (resume) this._resume = resume;
    const started = await restartBattleStarted(this.sceneFlow);
    if (started && resume && this.ctrl && this.battleUIBridge) {
      resume.ready(this.ctrl, this.battleUIBridge.battleRewardSeed);
    }
    return started;
  }

  private getCanvasNode(): Node | null {
    return this.node.scene?.getChildByName("Canvas") ?? this.node.parent ?? null;
  }

  // ─── 回合推進（UI 事件驅動）──────────────────────────────────────────────

  private _onPlayerDeployed(): void {
    // 部署成功後收合兵種詳情小面板（PROG-2-10807）：812x375 下不蓋住敵方血條
    this.battleScenePanel?.collapseUnitInfoAfterDeploy?.();
    // 保底券用掉了：清卡面「保」小標並提示一句（PROG-2-10041）
    if (guardTicketJustUsed(this.guardTicketHeld, !!this.ctrl?.hasDefenseGuardInfantry)) {
      this.guardTicketHeld = false;
      this.battleScenePanel?.setGuardTicket?.(null);
      this.deployRuntime?.showToast(withDefenseGuideFallback((key, ...args) => services().i18n.t(key, ...args))('ui.battle.defense.guard_used'), 3);
    }
    this.turnFlowManager?.onPlayerDeployed();
  }

  private _onEndTurn(): void {
    this._traceQaEndTurn();
    this.turnFlowManager?.onManualEndTurn();
  }

  /** 僅限 ?qaBattle=1：記錄每次結束回合按鈕被呼叫時的閘門狀態（PROG-2-10478 實機查證用） */
  private _traceQaEndTurn(): void {
    try {
      const g = globalThis as any;
      if (!g.__qaBattleUnits) return;
      const trace = (g.__qaEndTurnTrace = g.__qaEndTurnTrace ?? []);
      this._qaOwnedGlobals.set('__qaEndTurnTrace', trace);
      if (trace.length >= QA_END_TURN_TRACE_LIMIT) trace.shift();
      const ctx = this.sceneContext as any;
      const units = this.ctrl?.state?.units;
      trace.push({
        t: Date.now(),
        canAdvance: this.ctrl ? this.ctrl.canAdvanceBattleTurn() : null,
        waitingDuel: this.ctrl ? this.ctrl.isWaitingDuelPlacement : null,
        isAdvancingTurn: ctx?.isAdvancingTurn ?? null,
        isDuelPanelActive: ctx?.isDuelPanelActive ?? null,
        aliveP: units ? Array.from(units.values()).filter((u: any) => u.faction === 'player' && u.currentHp > 0).length : null,
      });
    } catch {
      // 讀取失敗不影響遊戲
    }
  }

  private _onTactics(): void {
    this.turnFlowManager?.onTactics();
  }

  private _onGeneralDuelRequest(): void {
    this.turnFlowManager?.onGeneralDuelRequest();
  }

  /** 手機直拿的戰場鏡頭；其他裝置掛著但不作用 */
  private _phoneBoard: PhonePortraitBoard | null = null;

  private _mountPhoneBoard(canvas: Node): void {
    const c = this.sceneContext;
    this._phoneBoard = PhonePortraitBoard.mount(canvas, {
      camera: () => this.getMainCamera(),
      board: () => this.boardRenderer,
      background: () => this.sceneBackground,
      acting: () => c.isAdvancingTurn || c.isDrainingCombatVisual || c.combatVisualQueue.length > 0,
      dragging: () => this._deployPanelRuntime?.dragging === true,
      field: () => {
        const state = this.ctrl?.state;
        if (!state) return null;
        const units: Array<{ lane: number; depth: number; own: boolean }> = [];
        state.units.forEach((u) => { if (u.currentHp > 0) units.push({ lane: u.lane, depth: u.depth, own: u.faction === Faction.Player }); });
        return { turn: services().battle.getSnapshot().turn, units };
      },
      cancelDrag: () => this._deployPanelRuntime?.cancelDrag?.(),
      hover: (x, y) => this.boardRenderer?.setDeployHoverCell(this._raycastBoardCell(x, y)),
      restore: () => applyBoardViewLayout(this.node.scene!, this.boardRenderer, this.sceneBackground),
    });
  }

  private _raycastBoardCell(screenX: number, screenY: number): { lane: number; depth: number } | null {

    const cam = this.getMainCamera();
    if (!cam) {
      UCUFLogger.warn(LogCategory.BATTLE, '[BattleScene] _doDeployRaycast: boardCamera 為 null，請確認 setupCameraForBoard() 已執行');
      return null;
    }

    const corrected = this.normalizeGameCanvasPoint(screenX, screenY);
    const ray = new geometry.Ray();
    const raycastCell = (x: number, y: number): { lane: number; depth: number } | null => {
      cam.screenPointToRay(x, y, ray);

      if (Math.abs(ray.d.y) < 0.0001) return null;
      const t = -ray.o.y / ray.d.y;
      if (t < 0) return null;

      const hitPoint = new Vec3();
      Vec3.scaleAndAdd(hitPoint, ray.o, ray.d, t);
      return (this.boardRenderer as any)?.getCellFromWorldPos?.(hitPoint) ?? null;
    };

    const candidates: Array<{ lane: number; depth: number } | null> = [];
    candidates.push(raycastCell(screenX, screenY));
    // 手機直拿：棋盤有一部分在畫面外，換算過的備用點會打到看不見的格子，只信原始座標
    const portraitPhone = activeBattlePhoneFrame()?.layout.orientation === 'portrait';
    if (!portraitPhone && (Math.abs(corrected.x - screenX) > 0.01 || Math.abs(corrected.y - screenY) > 0.01)) {
      candidates.push(raycastCell(corrected.x, corrected.y));
    }

    return candidates.find((cell) => !!cell) ?? null;
  }

  private getMainCamera(): Camera | null {
    const camNode = this.node.scene?.getChildByName("Main Camera");
    return camNode?.getComponent(Camera) ?? null;
  }

  private normalizeGameCanvasPoint(screenX: number, screenY: number): { x: number; y: number } {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return { x: screenX, y: screenY };
    }

    const canvas = document.getElementById('GameCanvas') as HTMLCanvasElement | null;
    if (!canvas) {
      return { x: screenX, y: screenY };
    }

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: screenX, y: screenY };
    }

    const isCropped = rect.left < -0.5 || rect.top < -0.5;
    const isScaled = Math.abs(rect.width - canvas.width) > 0.5 || Math.abs(rect.height - canvas.height) > 0.5;
    if (!isCropped && !isScaled) {
      return { x: screenX, y: screenY };
    }

    const localX = (screenX - rect.left);
    const localY = (screenY - rect.top);
    const clampedX = Math.max(0, Math.min(localX, rect.width));
    const clampedY = Math.max(0, Math.min(localY, rect.height));

    const scaleX = rect.width > 0 ? (canvas.width / rect.width) : 1;
    const scaleY = rect.height > 0 ? (canvas.height / rect.height) : 1;
    const vp = view.getViewportRect();

    return {
      x: vp.x + clampedX * scaleX,
      y: vp.y + clampedY * scaleY,
    };
  }

  // ─── Debug 棋盤文字視覺化 ─────────────────────────────────────────────────

  /**
   * 將當前棋盤狀態以純文字格式輸出到 gridDebugLabel，
   * 可在 Inspector 中選填此 Label Node 以便開發期間觀察戰況。
   *
   * 格式：每列代表一條路線，每格顯示第一個占位單位的陣營縮寫（P/E/·）
   */
  private refreshBattleViews(): void {
    if (!this.ctrl) return;

    const currentGeneral = this.ctrl.state.playerGeneral;
    // 計謀鈕狀態交給 UI Bridge 的 Presenter 判定（含「待風」等施放條件）；只看計謀點會把灰掉的鈕蓋回可按（PROG-2-9989）
    if (currentGeneral) {
      if (this.battleUIBridge) this.battleUIBridge.refreshTacticSummary();
      else this.battleScenePanel?.setTacticSummary(buildTacticSummary(currentGeneral).label, this.ctrl.getPlayerTacticPointState());
    }
    if (this.allyAidBar && this.allyAidName) {
      this.allyAidBar.show(buildAllyAidBarText(this.allyAidName, loadAllyAidBattleTuning().arrivalTurn, this.ctrl.getAllyAidReport()));
    }
    this.hud?.setPlayerTallySetLabels?.(this.ctrl.activePlayerTallySetLabels);
    if (currentGeneral) this.hud?.setPlayerVitality?.(currentGeneral.vitality, currentGeneral.maxVitality);
    this.updateGridDebug();
    this.boardRenderer?.renderState(this.ctrl.state);
    this.unitRenderer?.renderState(this.ctrl.state);
    this._syncBigHead();

    // 更新 DeployPanel 的技能可發動狀態
    const pg = this.ctrl.state.playerGeneral;
    if (pg && this._deployPanelRuntime) {
      this._deployPanelRuntime?.updateSkillStatus(pg.canUseSkill());
    }
  }

  private updateGridDebug(): void {
    if (!this.ctrl) return;

    const state = this.ctrl.state;
    const lanes = GAME_CONFIG.GRID_LANES;
    const depth = GAME_CONFIG.GRID_DEPTH;
    const rows: string[] = [];
    let playerCount = 0;
    let enemyCount = 0;

    rows.push("玩家 -> 敵方（深度 0 到 7）");
    rows.push("      0 1 2 3 4 5 6 7");

    for (let l = 0; l < lanes; l++) {
      const cells: string[] = [];
      for (let d = 0; d < depth; d++) {
        const cell = state.getCell(l, d);
        if (!cell?.occupantId) {
          cells.push("·");
        } else {
          const unit = state.units.get(cell.occupantId);
          if (unit?.faction === Faction.Player) {
            playerCount += 1;
            cells.push("P");
          } else {
            enemyCount += 1;
            cells.push("E");
          }
        }
      }
      rows.push(`L${l + 1} : ${cells.join(" ")}`);
    }

    rows.push("圖例：P=我方小兵 E=敵方小兵 ·=空格");
    rows.push(`場上小兵：我方 ${playerCount} / 敵方 ${enemyCount}`);

    const pg = state.playerGeneral;
    const eg = state.enemyGeneral;
    rows.push(`我方武將 HP:${pg?.currentHp ?? 0}  SP:${pg?.currentSp ?? 0}/${pg?.maxSp ?? 0}`);
    rows.push(`敵方武將 HP:${eg?.currentHp ?? 0}  SP:${eg?.currentSp ?? 0}/${eg?.maxSp ?? 0}`);
    rows.push(`我方堡壘:${state.playerFortressHp}  敵方堡壘:${state.enemyFortressHp}`);

    if (this.gridDebugLabel) {
      this.gridDebugLabel.node.active = this.showGridDebug;
      if (!this.showGridDebug) {
        this.gridDebugLabel.string = "";
        return;
      }

      this.gridDebugLabel.string = rows.join("\n");
    }
  }
}
