import { appendLogTr } from './BattleLogAppend';
import { effectiveBattleScale, isBattlePaused } from '../../core/systems/BattleTimeScale';
import { SkillSourceType } from '../../shared/SkillRuntimeContract';
import { DUEL_CHOICE_RULES, type DuelChoiceReply, type DuelChoiceRequest } from '../../core/systems/DuelChoice';
import { battleCellLabel } from '../shared/BattleDamageSourceLabel';
import { battleTr } from '../../core/managers/BattleTr';
import { TACTIC_REASON_NO_POINTS, tacticReasonText } from '../../ui/core/TacticAvailabilityPresenter';
import { isGeneralSortieDepth } from '../shared/GeneralSortieBoost';

/**
 * TurnFlowManager.ts — 回合推進與交互流程管理器
 *
 * [P3-R2b] 從 BattleScene.ts 抽取的回合驅動邏輯，包含：
 *   - 玩家結束回合後的 AI 執行流程
 *   - 部署確認 → 自動進入下一回合
 *   - 武將單挑挑戰系統
 *   - 射線偵測部署邏輯
 *   - 計謀按鈕佔位處理
 *
 * 依賴 BattleSceneContext 中的共享可變狀態（ctx），
 * BattleScene 建立此類並持有引用，委派所有流程控制呼叫。
 *
 * Unity 對照：BattleTurnController (MonoBehaviour, drives turn coroutines)
 */

import { UCUFLogger, LogCategory } from "../../core/utils/UCUFLogger";
import { Color, Component, Node } from 'cc';
import { Faction, GAME_CONFIG } from '../../core/config/Constants';
import { geometry, Vec3 } from 'cc';
import { BattleSceneContext } from './BattleUIBridge';
import { BattleUIBridge } from './BattleUIBridge';
import { DuelChallengeFallback } from './DuelChallengeFallback';
import type { IDuelChallengeLike } from '../../shared/interfaces/IBattleUIComponents';
import { BATTLE_TURN_FLOW_TIMING, enemyDrainMaxPollAttempts } from './BattlePresentationTiming';
import { battleTimeScale, ENEMY_TURN_PLAYBACK_SCALE, isEnemyTurnPlaybackActive, setEnemyTurnPlayback } from '../../core/systems/BattleTimeScale';
import { services } from '../../core/managers/ServiceLoader';
import { duelLogType } from '../../core/systems/DailyNewsEngine';
import type { BattleResult } from '../BattleTypes';
import { shouldAutoEndTurn } from '../../core/systems/AutoPlay';
import { AutoPauseGate, isAutoPauseDanger, type AutoPauseSnapshot } from '../../core/systems/AutoPauseMoments';
import { loadAutoPausePref } from '../../core/systems/BattleSettingsView';
import { openAutoPausePrompt } from './AutoPausePrompt';
import { endTurnNeedsDeploy, needDeployHintVisible } from '../shared/EndTurnDeployGate';
import { isEndTurnLocked, pickAutoEndHint, shouldShowAutoEndTurnHint } from '../shared/AutoEndTurnHint';

export class TurnFlowManager {
  private _advanceTurnGeneration = 0;
  /** 敵方回合佇列等待放寬時，安全解鎖可順延的遊戲秒數（PROG-2-11104） */
  private _drainGraceSec = 0;
  /**
   * 我方回合已結算、敵方回合還沒收尾。回合推進被中途放掉（安全解鎖、單挑收尾）時要靠它把敵方回合補完，
   * 否則戰鬥流程永遠停在「結算中」，結束回合鍵再也按不動（PROG-2-9350）。
   */
  private _enemyTurnPending = false;
  /** 後備單挑彈窗（僅在 duelChallengePanel 未綁定時建立，整場戰鬥重複使用） */
  private _duelFallback: DuelChallengeFallback | null = null;
  /** 單挑彈窗正等玩家決定接不接：這段是等人，不算演出卡死（PROG-2-9404） */
  private _duelDecisionPending = false;
  /** 自動代打的「自動結束回合」已排程（避免重複排程，PROG-2-9707） */
  private _autoEndTurnScheduled = false;
  /** 部署額度用完的自動結束回合已排程、尚未觸發（結束回合鈕鎖定中，PROG-2-10557） */
  private _autoEndPending = false;
  /** 部署額度用完觸發的自動結束回合正在推進，到 finalizeAdvance 才解鎖（PROG-2-10557） */
  private _autoEndAdvancing = false;
  /** 新手首戰「會自動結束回合」說明已顯示過（只說明第一次） */
  private _autoAdvanceExplained = false;
  /** 「請先部署」常駐提示目前是否顯示；只在狀態改變時寫一行戰報（PROG-2-10812） */
  private _needDeployHintShown = false;
  /** 自動代打關鍵時刻暫停（PROG-2-11158）：偵測器與目前開著的提示窗關閉函式 */
  private readonly _autoPauseGate = new AutoPauseGate();
  private _autoPauseClose: (() => void) | null = null;

  constructor(
    private readonly ctx: BattleSceneContext,
    /** BattleScene Component 本身，用於 scheduleOnce */
    private readonly scene: Component,
    private readonly bridge: BattleUIBridge,
  ) {}

  // ── 回合推進 ─────────────────────────────────────────────────────────────

  /**
   * 玩家手動按「結束回合」（只給 BattleScene._onEndTurn 用）。
   * 推進中、單挑中按下不會推進，這裡給出原因提示（PROG-2-11383）；真的開始推進才顯示「手動結束回合」。
   * 自動代打、部署額度用完等自動呼叫仍走 onEndTurn，不會洗版提示。
   */
  public onManualEndTurn(): void {
    const c = this.ctx;
    if (!c.ctrl) return;
    if (c.isDuelPanelActive) {
      c.deployRuntime?.showToast(services().i18n.t('ui.battle.end_turn.duel_pending'), BATTLE_TURN_FLOW_TIMING.shortToastSec);
      return;
    }
    if (c.isAdvancingTurn) {
      c.deployRuntime?.showToast(services().i18n.t('ui.battle.end_turn.busy'), BATTLE_TURN_FLOW_TIMING.shortToastSec);
      return;
    }
    const genBefore = this._advanceTurnGeneration;
    this.onEndTurn();
    if (this._advanceTurnGeneration !== genBefore) {
      c.deployRuntime?.showToast(services().i18n.t('ui.battle.end_turn.manual'), BATTLE_TURN_FLOW_TIMING.shortToastSec);
    }
  }

  public onEndTurn(): void {
    const c = this.ctx;
    if (!c.ctrl || c.isDuelPanelActive) return;
    // 已分出勝負不再推進（@spec A3：最後一擊等待中不得再跑一回合）
    if (c.ctrl.state?.battleEndAnnounced) return;
    // 敵方回合行動中：鈕已灰化，點擊仍要有回饋（PROG-2-11120）
    if (c.isAdvancingTurn) {
      c.deployRuntime?.showToast(services().i18n.t('ui.battle.end_turn.enemy_acting'), BATTLE_TURN_FLOW_TIMING.shortToastSec);
      return;
    }
    // 部署額度用完、自動結束回合排程中：手動點擊一律擋下，由自動流程推進一次就好（PROG-2-10557）
    if (this._autoEndPending) {
      c.deployRuntime?.showToast(services().i18n.t('ui.battle.end_turn.auto_ending_now'), BATTLE_TURN_FLOW_TIMING.shortToastSec);
      return;
    }
    // 暫停提示開著時不推進（部署後排好的自動結束回合可能這時到期）
    if (this._autoPauseClose) return;
    c.skillTargetingFlow?.cancelPendingSkillTargeting(false);
    if (c.ctrl.isWaitingDuelPlacement) {
      c.deployRuntime?.showToast(battleTr('battle.toast.need_general_first', '請先完成武將出陣'), BATTLE_TURN_FLOW_TIMING.shortToastSec);
      return;
    }
    if (!c.ctrl.canAdvanceBattleTurn()) return;
    if (this.bridge.blockIfDefenseUndeployed?.('end_turn')) return;
    // 場上沒有任何存活我方單位：不推進，明確提示請先部署（自動代打時不擋，避免卡住自動流程）
    const units = c.ctrl.state?.units;
    // 沒派兵上場：手動被擋時改亮「把兵卡拖到綠色格子」同款常駐提示條（不用紅字）；自動代打時維持一般白字提示
    const notDeployedRed = (): void => {
      if (this.bridge.isAutoPlayActive) {
        c.deployRuntime?.showToast(services().i18n.tr('ui.battle.end_turn.not_deployed_red', '還沒派兵上場！'), 3, { placement: 'center', transient: true });
        return;
      }
      this._needDeployHintShown = true;
      c.deployRuntime?.setNeedDeployHintVisible?.(true);
    };
    // 沒兵且現在派不出任何兵、主將也出不了陣：不擋，放行推進（否則卡死）
    if (this.bridge.isAutoPlayActive && units && endTurnNeedsDeploy(units.values(), Faction.Player) && c.ctrl.canStillPlayerAct()) notDeployedRed();
    if (!this.bridge.isAutoPlayActive && units && endTurnNeedsDeploy(units.values(), Faction.Player) && c.ctrl.canStillPlayerAct()) {
      notDeployedRed();
      // 被擋下時兵種卡列輕閃，讓玩家一眼看到該往哪裡部署（PROG-2-10812）
      c.battleScenePanel?.flashTroopCards?.();
      // 被擋下也要同步常駐提示：開局或全滅時提示應已顯示，這裡兜底不漏
      this._syncNeedDeployHint();
      return;
    }

    appendLogTr(c.battleLogPanel, 'battle.log.turn_advance', '執行回合推進');
    c.isAdvancingTurn = true;
    this.bridge.syncActionVeil?.();
    // 回合推進一開始就收起 buff 格小卡（PROG-2-11116）：TurnPhaseChanged 要等敵方回合演完才發，不能等它
    this.bridge.hideTileBuffInfo?.();
    this._syncEndTurnLock();
    this._syncNeedDeployHint();
    c.boardRenderer?.setDeployHintFaction(Faction.Player);
    this.bridge.refreshBattleViews();
    const gen = ++this._advanceTurnGeneration;
    // 單挑演出（雙方都有動畫時十幾秒）不算在安全時限內：演出結束後重新給一段完整時限，
    // 不然演出一結束時限就到期，後面的敵方回合整段被跳過（PROG-2-9350）
    let duelSeen = false;
    let presentationWaitedSec = 0;
    this._drainGraceSec = 0;
    // 重排一律包一層新函式：引擎對「仍在排程中（含執行中）的同一個函式」只改間隔不新增，回呼跑完就一起移除
    const checkAdvanceSafety = (): void => {
      if (c.isAdvancingTurn && this._advanceTurnGeneration === gen) {
        // 奧義 cut-in 與單挑同理：演出不算在安全時限內，演出結束後重新給一段完整時限（PROG-2-9352）
        if (c.isDuelPanelActive || c.isUltCutinActive) {
          // 這裡的 1 秒是遊戲秒；加速時換回實際秒數，上限才不會跟著變短
          if (!this._duelDecisionPending) presentationWaitedSec += 1 / (isBattlePaused() ? 1 : effectiveBattleScale());
          // 演出旗標自己卡死（演出的 Promise 永不回來）時不能無限等：超過上限就強制放掉旗標並解鎖（PROG-2-9404）
          if (presentationWaitedSec >= BATTLE_TURN_FLOW_TIMING.presentationMaxWaitSec) {
            UCUFLogger.warn(LogCategory.BATTLE, `[TurnFlowManager] 單挑／奧義演出超過 ${BATTLE_TURN_FLOW_TIMING.presentationMaxWaitSec}s 仍未結束，強制放掉演出旗標並解鎖`);
            c.isDuelPanelActive = false;
            c.isUltCutinActive = false;
            this.finalizeAdvance();
            return;
          }
          duelSeen = true; this.scene.scheduleOnce(() => checkAdvanceSafety(), 1); return;
        }
        if (duelSeen) { duelSeen = false; this.scene.scheduleOnce(() => checkAdvanceSafety(), BATTLE_TURN_FLOW_TIMING.advanceSafetyUnlockSec); return; }
        // 敵方回合演出還在播（佇列等待已放寬）：安全解鎖順延一次，順延秒數受佇列等待硬上限限制（PROG-2-11104）
        if (c.isDrainingCombatVisual && this._drainGraceSec > 0) {
          const graceSec = this._drainGraceSec;
          this._drainGraceSec = 0;
          this.scene.scheduleOnce(() => checkAdvanceSafety(), graceSec);
          return;
        }
        UCUFLogger.warn(LogCategory.BATTLE, '[TurnFlowManager] isAdvancingTurn safety-reset（超時 20s），強制解鎖');
        this.finalizeAdvance();
      }
    };
    this.scene.scheduleOnce(checkAdvanceSafety, BATTLE_TURN_FLOW_TIMING.advanceSafetyUnlockSec);

    let playerResult: BattleResult;
    try { playerResult = c.ctrl.resolvePlayerTurn(); }
    catch (error) {
      // 我方回合結算丟錯：不能讓畫面停在「推進中」，記錯誤後放掉鎖（PROG-2-9404）
      UCUFLogger.error(LogCategory.BATTLE, '[TurnFlowManager] 我方回合結算失敗，放掉回合推進鎖', error);
      this.finalizeAdvance();
      return;
    }
    this._enemyTurnPending = playerResult === 'ongoing';
    this.scene.scheduleOnce(() => this.pollCombatDrain(0, () => {
      if (!c.isAdvancingTurn || this._advanceTurnGeneration !== gen) return;
      if (playerResult !== 'ongoing') {
        this.finalizeAdvance();
        return;
      }

      this.checkDuelChallenge();
      this.pollCombatDrain(0, () => {
        if (!c.isAdvancingTurn || this._advanceTurnGeneration !== gen) return;
        c.boardRenderer?.setDeployHintFaction(Faction.Enemy);
        // PROG-2-9413：敵方回合播放 1.5 倍速（單挑面板開著時回到原速），finalizeAdvance 還原
        setEnemyTurnPlayback(true, () => c.isDuelPanelActive, () => c.unitRenderer?.isMovementBusy?.() ?? false);
        this.bridge.playTurnBanner(Faction.Enemy);
        this.bridge.showEnemyThinkingPanel();
        this.scene.scheduleOnce(() => {
          if (!c.isAdvancingTurn || this._advanceTurnGeneration !== gen) return;
          this._guardTurnStep('敵方回合結算', () => c.ctrl?.resolveEnemyTurn());
          this.scene.scheduleOnce(() => this.pollCombatDrain(0, () => {
            if (!c.isAdvancingTurn || this._advanceTurnGeneration !== gen) return;
            this.checkDuelChallenge();
            this.pollCombatDrain(0, () => {
              if (!c.isAdvancingTurn || this._advanceTurnGeneration !== gen) return;
              this._guardTurnStep('敵方回合收尾', () => c.ctrl?.finalizeEnemyTurn());
              this._enemyTurnPending = false;
              this.finalizeAdvance();
            });
          }), this.postSubturnBufferSec());
        }, this.enemyThinkingLeadSec());
      });
    }), this.postSubturnBufferSec());
  }

  /** 敵軍思考前置秒數：首戰教學戰縮短（PROG-2-10072），其餘照 BATTLE_TURN_FLOW_TIMING */
  private enemyThinkingLeadSec(): number {
    return this.ctx.ctrl?.tutorialBattle ? GAME_CONFIG.tutorialEnemyThinkingLeadInSec : BATTLE_TURN_FLOW_TIMING.enemyThinkingLeadInSec;
  }

  /** 子回合後視覺緩衝秒數：首戰教學戰縮短（PROG-2-10072） */
  private postSubturnBufferSec(): number {
    return this.ctx.ctrl?.tutorialBattle ? GAME_CONFIG.tutorialPostSubturnVisualBufferSec : BATTLE_TURN_FLOW_TIMING.postSubturnVisualBufferSec;
  }

  public finalizeAdvance(): void {
    const c = this.ctx;
    if (!c.isAdvancingTurn) return;
    c.isAdvancingTurn = false;
    this._autoEndAdvancing = false;
    this._syncEndTurnLock();
    // PROG-2-10363：還有單位在走就等牠走完再還原倍率，避免移動中途突然變慢
    setEnemyTurnPlayback(false, null, () => c.unitRenderer?.isMovementBusy?.() ?? false);
    this.completePendingEnemyTurn();
    this.bridge.hideEnemyThinkingPanel();
    this.bridge.playTurnBanner(Faction.Player);
    c.boardRenderer?.setDeployHintFaction(Faction.Player);
    this.bridge.refreshBattleViews();
    this._syncNeedDeployHint();
    // 手動回合也記錄「狀況已解除」，之後再發生才會再問
    if (loadAutoPausePref()) this._autoPauseGate.rearm(this._autoPauseSnapshot());
    this.scheduleAutoPlayEndTurn();
  }

  /**
   * 自動代打（PROG-2-9707）：玩家回合開始後約 1 秒自動按結束回合，一路打到戰鬥結束。
   * 部署由委任機制在 resolvePlayerTurn 前完成；沒有出征軍勢時只自動結束回合。
   * 單挑面板或等待出陣時不硬推，延後再試；自動代打關閉或戰鬥結束就停止。
   */
  public scheduleAutoPlayEndTurn(): void {
    if (this._autoEndTurnScheduled || this._autoPauseClose || !this.bridge.isAutoPlayActive) return;
    this._autoEndTurnScheduled = true;
    this.scene.scheduleOnce(() => {
      this._autoEndTurnScheduled = false;
      const c = this.ctx;
      const active = this.bridge.isAutoPlayActive;
      if (!active || !c.ctrl || c.ctrl.state.battleEndAnnounced) return;
      if (c.isAdvancingTurn) return; // finalizeAdvance 會再排一次
      // 等待選格出陣時代為放置主將（PROG-2-9712）：否則自動代打永遠在等玩家點格子
      if (c.ctrl.isWaitingDuelPlacement && !c.isDuelPanelActive) this._autoPlaceGeneral();
      if (!shouldAutoEndTurn({
        active,
        battleEnded: c.ctrl.state.battleEndAnnounced,
        isAdvancingTurn: c.isAdvancingTurn,
        waitingDuelPlacement: c.ctrl.isWaitingDuelPlacement,
        // 奧義特寫和單挑面板一樣：播完才代按結束回合
        duelPanelActive: c.isDuelPanelActive || !!c.isUltCutinActive,
      })) { this.scheduleAutoPlayEndTurn(); return; }
      if (this._pauseForKeyMoment()) return;
      this._autoPlayEndTurnNow();
    }, BATTLE_TURN_FLOW_TIMING.autoPlayEndTurnDelaySec);
  }

  private _autoPlayEndTurnNow(): void {
    const c = this.ctx;
    if (!c.ctrl) return;
    this.onEndTurn();
    // onEndTurn 有幾種靜默早退（流程不在可下指令狀態等）；早退後沒有 finalizeAdvance 會再排，
    // 自動代打就斷線、只能手動一直按結束回合（PROG-2-9712）。沒進入推進就記下原因並再排一次
    if (!c.isAdvancingTurn && this.bridge.isAutoPlayActive && !c.ctrl.state.battleEndAnnounced) {
      UCUFLogger.warn(LogCategory.BATTLE, `[TurnFlowManager] 自動代打結束回合未生效（canAdvance=${c.ctrl.canAdvanceBattleTurn()} waitingDuel=${c.ctrl.isWaitingDuelPlacement} duelPanel=${c.isDuelPanelActive}），稍後重試`);
      this.scheduleAutoPlayEndTurn();
    }
  }

  // ── 自動代打關鍵時刻暫停（PROG-2-11158） ──────────────────────────────────

  private _autoPauseSnapshot(): AutoPauseSnapshot {
    const ctrl = this.ctx.ctrl;
    if (!ctrl) return { ultimateReady: false, danger: false };
    const state = ctrl.state;
    const general = state.playerGeneral;
    const enemyDepths: number[] = [];
    state.units.forEach(u => { if (u.faction === Faction.Enemy && u.currentHp > 0) enemyDepths.push(u.depth); });
    return {
      ultimateReady: !!general && !general.isDead() && general.canUseSkill() && ctrl.canUsePlayerSkills(),
      danger: isAutoPauseDanger({ enemyDepths, fortressHp: state.playerFortressHp, fortressMaxHp: state.playerFortressMaxHp }),
    };
  }

  /** 開關打開且遇到奧義蓄滿或危急時停下來問；回傳 true 表示已暫停，由提示窗按鈕接續 */
  private _pauseForKeyMoment(): boolean {
    if (!loadAutoPausePref()) return false;
    try {
      const kind = this._autoPauseGate.next(this._autoPauseSnapshot());
      if (!kind) return false;
      const ultimate = kind === 'ultimate';
      return this._openAutoPause(
        ultimate ? battleTr('battle.autopause.ultimate.title', '奧義蓄滿了') : battleTr('battle.autopause.danger.title', '戰線危急'),
        ultimate ? battleTr('battle.autopause.ultimate.hint', '要自己挑出手時機嗎？') : battleTr('battle.autopause.danger.hint', '敵軍逼近我方本陣！'),
        () => this._autoPlayEndTurnNow(),
        () => this._syncNeedDeployHint(),
      );
    } catch (error) {
      UCUFLogger.warn(LogCategory.BATTLE, '[TurnFlowManager] 自動代打暫停判斷失敗，照常繼續', error);
      return false;
    }
  }

  /**
   * 開暫停提示。「繼續自動」走 onContinue；「我來指揮」先交還指揮權再走 onTakeOver。
   * 戰鬥結束或自動代打被別處關掉時提示自動收掉，不會卡住流程。開窗失敗回 false，呼叫端照原流程走。
   */
  private _openAutoPause(title: string, hint: string, onContinue: () => void, onTakeOver: () => void): boolean {
    let close: () => void;
    const settle = (next: () => void): void => { this._autoPauseClose = null; next(); };
    try {
      close = openAutoPausePrompt(this._uiHost(), {
        title,
        hint,
        continueText: battleTr('battle.autopause.continue', '繼續自動'),
        takeOverText: battleTr('battle.autopause.takeover', '我來指揮'),
        onContinue: () => settle(onContinue),
        onTakeOver: () => settle(() => { this.bridge.takeOverFromAutoPlay(); onTakeOver(); }),
      });
    } catch (error) {
      UCUFLogger.warn(LogCategory.BATTLE, '[TurnFlowManager] 自動代打暫停提示建立失敗，照常繼續', error);
      return false;
    }
    this._autoPauseClose = close;
    const watch = (): void => {
      if (this._autoPauseClose !== close || !this.scene.isValid) return;
      if (this.bridge.isAutoPlayActive && !this.ctx.ctrl?.state.battleEndAnnounced) { this.scene.scheduleOnce(() => watch(), 0.5); return; }
      close();
      // 自動代打被關掉但戰鬥未結束：照「我來指揮」收尾（例如叫陣仍要讓玩家選）
      settle(this.ctx.ctrl?.state.battleEndAnnounced ? () => { this.ctx.isDuelPanelActive = false; this._duelDecisionPending = false; } : onTakeOver);
    };
    this.scene.scheduleOnce(watch, 0.5);
    return true;
  }

  /** 新一場戰鬥開打（含重打）：收掉殘留提示、次數歸零 */
  public resetAutoPause(): void {
    this._autoPauseClose?.();
    this._autoPauseClose = null;
    this._autoPauseGate.reset();
  }

  /** 敵方叫陣且自動代打中：開關打開時先問要不要自己決定；回傳 true 表示已暫停 */
  private _pauseForDuelChallenge(request: DuelChoiceRequest): boolean {
    const c = this.ctx;
    if (!this.bridge.isAutoPlayActive || !loadAutoPausePref()) return false;
    // 與單挑彈窗同樣視為「等人決定」：回合推進停在原地，也不計入演出卡死時限
    const resume = (): void => { c.isDuelPanelActive = false; this._duelDecisionPending = false; this._showDuelChallengePanel(request); };
    c.isDuelPanelActive = true;
    this._duelDecisionPending = true;
    const opened = this._openAutoPause(
      request.initiator === 'enemy' ? battleTr('battle.autopause.duel.title', '敵將叫陣') : battleTr('battle.autopause.duel.title_ours', '要不要單挑'),
      request.initiator === 'enemy' ? battleTr('battle.autopause.duel.hint', '{0}前來單挑，要自己決定嗎？', request.enemyGeneralName) : battleTr('battle.autopause.duel.hint_ours', '可以挑戰{0}，要自己決定嗎？', request.enemyGeneralName),
      resume,
      resume,
    );
    if (!opened) { c.isDuelPanelActive = false; this._duelDecisionPending = false; }
    return opened;
  }

  /** 自動代打代為放置等待出陣的主將（PROG-2-9712）：委任選路挑出兵口；沒有空格就取消出陣 */
  private _autoPlaceGeneral(): void {
    const ctrl = this.ctx.ctrl;
    if (!ctrl) return;
    const lane = ctrl.pickDelegateLane();
    const unit = lane >= 0 ? ctrl.placeGeneralOnBoard(lane, 0) : null;
    if (unit) {
      this.ctx.battleLogPanel?.append(battleTr('battle.log.auto_sortie', '自動代打：我方武將出陣至 {0}', battleCellLabel(lane, 0, battleTr)));
      this.bridge.refreshBattleViews();
      this.ctx.unitRenderer?.playDeploy(unit);
      return;
    }
    ctrl.cancelGeneralDuelPlacement();
  }

  /**
   * 回合推進沒有走完就被放掉時，把還沒做的敵方回合直接結算完，讓戰鬥流程回到「可下指令」。
   * 兩個呼叫都可重複執行：已結算過的敵方回合不會再算一次。
   */
  private completePendingEnemyTurn(): void {
    if (!this._enemyTurnPending) return;
    this._enemyTurnPending = false;
    const ctrl = this.ctx.ctrl;
    if (!ctrl) return;
    UCUFLogger.warn(LogCategory.BATTLE, '[TurnFlowManager] 回合推進中途結束，補做敵方回合結算');
    this._guardTurnStep('補做敵方回合結算', () => ctrl.resolveEnemyTurn());
    this._guardTurnStep('補做敵方回合收尾', () => ctrl.finalizeEnemyTurn());
  }

  /** 回合結算步驟丟錯時只記錯誤、不中斷後面的收尾與解鎖（PROG-2-9404）；否則一個例外就讓回合流程永久停住 */
  private _guardTurnStep(label: string, step: () => unknown): void {
    try { step(); }
    catch (error) { UCUFLogger.error(LogCategory.BATTLE, `[TurnFlowManager] ${label}失敗，略過並繼續回合流程`, error); }
  }

  private pollCombatDrain(attempts: number, onDone: () => void, budget?: number): void {
    const c = this.ctx;
    if (c.isDuelPanelActive || c.isUltCutinActive) {
      this.scene.scheduleOnce(() => this.pollCombatDrain(attempts, onDone, budget), BATTLE_TURN_FLOW_TIMING.combatDrainPollIntervalSec);
      return;
    }

    const maxAttempts = budget ?? this.drainPollBudget();
    if (!c.isDrainingCombatVisual || attempts >= maxAttempts) {
      onDone();
      return;
    }

    this.scene.scheduleOnce(() => this.pollCombatDrain(attempts + 1, onDone, maxAttempts), BATTLE_TURN_FLOW_TIMING.combatDrainPollIntervalSec);
  }

  /** 這次佇列等待的輪詢上限：只有敵方回合依排隊數放寬（PROG-2-11104），我方回合維持原值 */
  private drainPollBudget(): number {
    if (!isEnemyTurnPlaybackActive()) return BATTLE_TURN_FLOW_TIMING.combatDrainMaxPollAttempts;
    const pending = this.ctx.combatVisualQueue?.length ?? 0;
    const budget = enemyDrainMaxPollAttempts(pending, battleTimeScale() * ENEMY_TURN_PLAYBACK_SCALE);
    if (pending > 0) this._drainGraceSec = budget * BATTLE_TURN_FLOW_TIMING.combatDrainPollIntervalSec;
    return budget;
  }

  /**
   * 玩家部署一支後呼叫。還有部署額度時不自動結束回合：玩家可連續部署，或自己按「結束回合」。
   * 部署額度用完（行動力歸 0）就自動結束回合，不用再按（使用者 2026-11-17，PROG-2-9397）。
   * 「委任」開啟時維持每次部署後自動推進，否則委任 AI 的出兵流程會卡在等玩家按結束回合。
   * 「自動代打」（PROG-2-9707）靠委任部署＋scheduleAutoPlayEndTurn 推進；再按自動才是直接算勝負（跳過演出）。
   */
  public onPlayerDeployed(): void {
    const c = this.ctx;
    this._syncNeedDeployHint();
    const progress = c.ctrl?.getPlayerDeployProgress?.() ?? null;
    const reached = progress?.reached === true;
    const delegate = c.ctrl?.isDelegateEnabled?.() === true;
    const showAutoHint = shouldShowAutoEndTurnHint(reached, delegate);
    const text = !progress
      ? battleTr('battle.hud.deploy_done', '部署完成，可繼續部署或按結束回合')
      : reached
        ? ''
        : battleTr('battle.hud.deploy_progress', '已部署 {0}/{1}，可繼續部署或按結束回合', progress.used, progress.limit);
    if (showAutoHint) {
      // 兵力用完：提示即將自動結束回合（走 i18n），並鎖住結束回合鈕直到推進收尾；新手首戰第一次改頂部說明一次
      const hint = pickAutoEndHint(c.ctrl?.tutorialBattle === true, this._autoAdvanceExplained);
      if (hint.markExplained) this._autoAdvanceExplained = true;
      c.deployRuntime?.showToast(services().i18n.t(hint.key), BATTLE_TURN_FLOW_TIMING.deployCompletedToastSec, { placement: hint.placement, transient: true });
    } else if (text) {
      c.deployRuntime?.showToast(text, BATTLE_TURN_FLOW_TIMING.deployCompletedToastSec);
    }

    if (!delegate && !reached) return;

    const gen = this._advanceTurnGeneration;
    const delay = delegate ? BATTLE_TURN_FLOW_TIMING.autoAdvanceAfterDeploySec : BATTLE_TURN_FLOW_TIMING.autoEndTurnAfterDeployLimitSec;
    if (showAutoHint) {
      this._autoEndPending = true;
      this._syncEndTurnLock();
    }
    this.scene.scheduleOnce(() => {
      const fromLimit = this._autoEndPending;
      this._autoEndPending = false;
      if (this._advanceTurnGeneration !== gen) { this._syncEndTurnLock(); return; }
      this._autoEndAdvancing = fromLimit;
      this.onEndTurn();
      // onEndTurn 靜默早退（沒進入推進）時不能把鈕鎖死
      if (!c.isAdvancingTurn) this._autoEndAdvancing = false;
      this._syncEndTurnLock();
    }, delay);
  }

  /** 戰鬥開場進入規劃階段時同步一次常駐提示（開局場上無我方單位也要顯示）（PROG-2-10812） */
  /** 重播留下的演出丟掉（放棄、已決出勝負時不再補回合） */
  public discardReplayedVisuals(): void {
    this.ctx.combatVisualQueue.length = 0;
    this.bridge.refreshBattleViews();
  }

  /** 戰鬥暫存重播完：停在半個回合時照原本順序補完（判單挑→敵方回合→判單挑→收尾），等單挑窗關了才往下 */
  public resumeAfterReplay(step: 'none' | 'enemy-turn' | 'enemy-finalize', duelChecked = false): void {
    const c = this.ctx;
    c.combatVisualQueue.length = 0;
    const whenDuelClosed = (next: () => void): void => {
      if (!this.scene.isValid) return;
      if (c.isDuelPanelActive) { this.scene.scheduleOnce(() => whenDuelClosed(next), 0.5); return; }
      next();
    };
    const pending = c.ctrl?.pendingDuelChoice();
    if (pending) this._showDuelChallengePanel(pending);
    if (step === 'none') { this.bridge.refreshBattleViews(); return; }
    // 補完之前不可再按結束回合
    c.isAdvancingTurn = true;
    this._syncEndTurnLock();
    const finalize = (): void => {
      this._guardTurnStep('補做敵方回合收尾', () => c.ctrl?.finalizeEnemyTurn());
      c.isAdvancingTurn = false;
      this._syncEndTurnLock();
      this.bridge.refreshBattleViews();
      // 代打在補回合期間排的結束回合已經放掉，這裡重排
      this.scheduleAutoPlayEndTurn();
    };
    const afterEnemy = (checked: boolean): void => {
      if (!checked) this.checkDuelChallenge();
      whenDuelClosed(finalize);
    };
    if (step === 'enemy-finalize') { afterEnemy(duelChecked || !!pending); return; }
    if (!duelChecked && !pending) this.checkDuelChallenge();
    whenDuelClosed(() => {
      this._guardTurnStep('補做敵方回合結算', () => c.ctrl?.resolveEnemyTurn());
      afterEnemy(false);
    });
  }

  public onPlanningStart(): void {
    this._syncNeedDeployHint();
  }

  /**
   * 我方全滅的規劃階段顯示常駐「請先部署」提示（靠近兵種卡），部署後收起（PROG-2-10812）。
   * 只改提示與戰報，不改 endTurnNeedsDeploy 的門檻；狀態沒變就不重畫、不重寫戰報。
   */
  private _syncNeedDeployHint(): void {
    const c = this.ctx;
    const ctrl = c.ctrl;
    if (!ctrl) return;
    const units = ctrl.state?.units;
    const visible = needDeployHintVisible(units ? units.values() : [], Faction.Player, {
      autoPlay: this.bridge.isAutoPlayActive,
      battleEnded: ctrl.state?.battleEndAnnounced === true,
      advancing: c.isAdvancingTurn,
      guideCardUp: this.bridge.isDefenseGuideUp === true,
    });
    if (visible === this._needDeployHintShown) return;
    this._needDeployHintShown = visible;
    c.deployRuntime?.setNeedDeployHintVisible?.(visible);
    if (visible) c.battleLogPanel?.append(services().i18n.t('ui.battle.end_turn.need_deploy'));
  }

  /** 守城引導卡開合變了，重算常駐拖兵條（issue 5462） */
  public syncNeedDeployHint(): void { this._syncNeedDeployHint(); }

  /** 結束回合前是否還有可做的事，決定第一次按下是否要二次確認（PROG-2-10878） */
  public hasPendingPlayerActions(): boolean {
    return this.ctx.ctrl?.hasPendingPlayerActions() ?? false;
  }

  /** 結束回合鈕灰化／恢復（PROG-2-10557）；灰化沿用既有按鈕禁用樣式，點擊另由 onEndTurn 擋下 */
  private _syncEndTurnLock(): void {
    this.ctx.battleScenePanel?.setEndTurnLocked?.(isEndTurnLocked({
      autoEndPending: this._autoEndPending,
      autoAdvancing: this._autoEndAdvancing,
      // 委任開啟維持原行為：敵方行動中不灰化（點擊仍有提示），與 PROG-2-10557 的委任契約一致
      advancing: this.ctx.isAdvancingTurn && this.ctx.ctrl?.isDelegateEnabled?.() !== true,
    }));
  }

  public onTactics(): void {
    const general = this.ctx.pg;
    if (!general) {
      this.ctx.deployRuntime?.showToast(battleTr('battle.toast.tactic_not_loaded', '尚未載入我方主將戰法'), BATTLE_TURN_FLOW_TIMING.shortToastSec);
      return;
    }

    const descriptor = this.ctx.ctrl?.getPlayerSeedTacticDescriptor();
    if (!descriptor) {
      this.ctx.deployRuntime?.showToast(battleTr('battle.toast.tactic_not_set', '尚未配置戰法，無法發動'));
      return;
    }
    if (!this.ctx.ctrl?.getPlayerTacticPointState().enabled) {
      this.ctx.deployRuntime?.showToast(tacticReasonText(TACTIC_REASON_NO_POINTS));
      return;
    }
    this.ctx.skillTargetingFlow?.beginPlayerSkillFlow(descriptor.skillId, SkillSourceType.SeedTactic, services().i18n.t('ui.battle.skill.source_tactic'));
  }

  // ── 武將出陣請求 ──────────────────────────────────────────────────────────

  public onGeneralDuelRequest(): void {
    const c = this.ctx;
    if (!c.ctrl) return;
    // 放置中再按一次「出陣」＝取消放置（手機沒有 Esc）；回合推進、單挑、cut-in 中取消不了就照舊擋
    if (c.ctrl.isWaitingDuelPlacement) {
      this.bridge.cancelDeployPlacement();
      if (c.ctrl.isWaitingDuelPlacement) c.deployRuntime?.showToast(battleTr('battle.toast.flow_blocked', '目前流程尚未允許出陣'), BATTLE_TURN_FLOW_TIMING.shortToastSec);
      return;
    }
    const result = c.ctrl.startGeneralDuel();
    switch (result) {
      case 'ok':
        c.deployRuntime?.showToast(battleTr('battle.toast.pick_cell', '請點擊棋盤上的空格放置武將'));
        appendLogTr(c.battleLogPanel, 'battle.log.waiting_cell', '武將準備出陣，等待選擇位置...');
        // 立刻同步常駐提示與綠格脈動（PROG-2-10777）
        this.bridge.refreshBattleViews();
        break;
      case 'already-deployed':
        c.deployRuntime?.showToast(battleTr('battle.toast.general_on_field', '武將已在戰場上！'));
        break;
      case 'front-blocked':
        c.deployRuntime?.showToast(battleTr('battle.toast.front_full', '前排沒有空格，武將無法出陣！'));
        break;
      case 'general-dead':
        c.deployRuntime?.showToast(battleTr('battle.toast.general_dead', '武將已陣亡，無法出陣！'));
        break;
      case 'battle-locked':
        c.deployRuntime?.showToast(battleTr('battle.toast.flow_blocked', '目前流程尚未允許出陣'), BATTLE_TURN_FLOW_TIMING.shortToastSec);
        break;
      case 'battle-ended':
        c.deployRuntime?.showToast(battleTr('battle.toast.battle_ended', '戰鬥已結束，無法出陣！'), BATTLE_TURN_FLOW_TIMING.shortToastSec);
        break;
    }
  }

  // ── 射線偵測部署 ──────────────────────────────────────────────────────────

  /**
  * deploy runtime 拖曳放手後呼叫：螢幕座標 → 3D 射線 → 格子部署。
   * 此方法為同步，processDragEnd 依賴其同步性判斷是否成功。
   */
  public doDeployRaycast(screenX: number, screenY: number): void {
    const c = this.ctx;
    UCUFLogger.info(LogCategory.BATTLE, `[TurnFlowManager] doDeployRaycast screen=(${screenX.toFixed(0)},${screenY.toFixed(0)}) advancing=${c.isAdvancingTurn}`);

    if (c.isAdvancingTurn || c.isDuelPanelActive) {
      UCUFLogger.info(LogCategory.BATTLE, '[TurnFlowManager] doDeployRaycast: 回合推進中，忽略');
      return;
    }

    if (c.skillTargetingFlow?.isPending) {
      c.skillTargetingFlow.handleSkillTargetClick(screenX, screenY);
      return;
    }

    const cell = c.raycastBoardCell
      ? c.raycastBoardCell(screenX, screenY)
      : this._legacyRaycastBoardCell(screenX, screenY);
    if (!cell) {
      UCUFLogger.info(LogCategory.BATTLE, '[TurnFlowManager] doDeployRaycast: 未命中任何格子');
      return;
    }
    UCUFLogger.info(LogCategory.BATTLE, `[TurnFlowManager] 命中格子 lane=${cell.lane} depth=${cell.depth}`);

    if (c.ctrl?.isWaitingDuelPlacement) {
      if (cell.depth < 0 || cell.depth >= GAME_CONFIG.GRID_DEPTH) return;
      // 主將這條路自己出提示：先收掉拖曳，免得放手後又跳「只能放在底線」
      c.deployRuntime?.cancelDrag?.();
      // Q4=A（使用者 11/22 裁決）：主將只能從出兵口（depth 0）衝出，不可直接空降到前排
      if (!isGeneralSortieDepth(cell.depth)) { c.deployRuntime?.showToast(battleTr('battle.toast.sortie_only_gate', '主將只能從出兵口出陣'), 1.2); return; }
      const stateCell = c.ctrl.state.getCell(cell.lane, cell.depth);
      if (stateCell?.occupantId) { c.deployRuntime?.showToast(battleTr('battle.toast.back_row_blocked', '無法在後方部署'), 1.2); return; }
      const unit = c.ctrl.placeGeneralOnBoard(cell.lane, cell.depth);
      if (unit) {
        c.deployRuntime?.showToast(battleTr('battle.toast.general_sortie_bonus', '武將出陣！全軍攻擊力加倍！'));
        c.battleLogPanel?.append(battleTr('battle.log.sortie_at', '我方武將出陣至 {0}', battleCellLabel(cell.lane, cell.depth, battleTr)));
        this.bridge.refreshBattleViews();
        c.unitRenderer?.playDeploy(unit);
        this._syncNeedDeployHint();
      }
      return;
    }

    if (cell.depth === 0) {
      UCUFLogger.info(LogCategory.BATTLE, `[TurnFlowManager] 部署到 lane=${cell.lane}`);
      c.deployRuntime?.selectLane(cell.lane);
    } else {
      UCUFLogger.info(LogCategory.BATTLE, `[TurnFlowManager] depth=${cell.depth} 非部署列（需 depth=0），忽略`);
    }
  }

  private _legacyRaycastBoardCell(screenX: number, screenY: number): { lane: number; depth: number } | null {
    // [Fix-Bug1] 使用 ctx.boardCamera 取代 (this.scene as any).getMainCamera?.()
    // 避免 Cocos minifier 混淆 private 方法名稱導致靜默失敗
    const cam = this.ctx.boardCamera;
    if (!cam) {
      UCUFLogger.warn(LogCategory.BATTLE, '[TurnFlowManager] doDeployRaycast: boardCamera 為 null，無法射線偵測。請確認 setupCameraForBoard() 已執行');
      return null;
    }

    const ray = new geometry.Ray();
    cam.screenPointToRay(screenX, screenY, ray);
    UCUFLogger.info(LogCategory.BATTLE, `[TurnFlowManager] ray.d=(${ray.d.x.toFixed(3)},${ray.d.y.toFixed(3)},${ray.d.z.toFixed(3)})`);

    if (Math.abs(ray.d.y) < 0.0001) {
      UCUFLogger.warn(LogCategory.BATTLE, '[TurnFlowManager] doDeployRaycast: 射線平行地面，無法偵測');
      return null;
    }
    const t = -ray.o.y / ray.d.y;
    if (t < 0) {
      UCUFLogger.warn(LogCategory.BATTLE, `[TurnFlowManager] doDeployRaycast: t=${t.toFixed(3)} < 0，射線打到背面`);
      return null;
    }
    const hitPoint = new Vec3();
    Vec3.scaleAndAdd(hitPoint, ray.o, ray.d, t);
    UCUFLogger.info(LogCategory.BATTLE, `[TurnFlowManager] hitPoint=(${hitPoint.x.toFixed(2)},${hitPoint.y.toFixed(2)},${hitPoint.z.toFixed(2)})`);

    const cell = this.ctx.boardRenderer?.getCellFromWorldPos(hitPoint);
    if (!cell) {
      UCUFLogger.info(LogCategory.BATTLE, '[TurnFlowManager] doDeployRaycast: 未命中任何格子（hitPoint 不在棋盤範圍內）');
      return null;
    }
    return cell;
  }


  // ── 武將單挑系統 ──────────────────────────────────────────────────────────

  public checkDuelChallenge(): void {
    const c = this.ctx;
    if (!c.ctrl || c.isDuelPanelActive) return;
    const request = c.ctrl.offerDuelChoice();
    if (!request) return;
    if (request.initiator === 'enemy') appendLogTr(c.battleLogPanel, 'battle.duel.log.enemy_calls', '{0} 出陣叫陣！', request.enemyGeneralName);
    else appendLogTr(c.battleLogPanel, 'battle.duel.log.player_may_challenge', '我方武將已推進到敵陣前，要不要挑戰敵將？');
    if (!this._pauseForDuelChallenge(request)) this._showDuelChallengePanel(request);
  }

  private _showDuelChallengePanel(request: DuelChoiceRequest): void {
    const c = this.ctx;
    if (!c.ctrl) return;
    c.isDuelPanelActive = true;

    // 自動代打中不等玩家點選（PROG-2-9712）：照 autoReply 代答，停一下讓玩家看到發生了什麼
    if (this.bridge.isAutoPlayActive) {
      const reply = request.autoReply;
      UCUFLogger.info(LogCategory.BATTLE, `[TurnFlowManager] 自動代打單挑判斷：勝算 ${request.winPercent}% → ${reply}`);
      const line = reply === 'duel'
        ? battleTr('battle.duel.log.auto_duel', '自動代打：與{0}單挑', request.enemyGeneralName)
        : battleTr('battle.duel.log.auto_decline', '自動代打：避戰，不與{0}單挑', request.enemyGeneralName);
      c.battleLogPanel?.append(line);
      c.deployRuntime?.showToast(line, BATTLE_TURN_FLOW_TIMING.autoDuelDecisionDelaySec);
      this._duelDecisionPending = true;
      this.scene.scheduleOnce(() => {
        if (!this._duelDecisionPending || !this.scene.isValid) return;
        // 停頓期間玩家關掉代打＝接手：不照代打打下去，改問玩家
        if (!this.bridge.isAutoPlayActive) { this._showDuelChallengePanel(request); return; }
        void this._onDuelReply(request, reply);
      }, BATTLE_TURN_FLOW_TIMING.autoDuelDecisionDelaySec);
      return;
    }

    // 場景未綁定 duelChallengePanel 時（場景檔為 null）改用執行期建立的後備彈窗，
    // 讓玩家真正選擇接受或拒絕；只有建立或顯示失敗才退回自動接受。
    let panel: IDuelChallengeLike;
    try {
      panel = c.duelChallengePanel ?? this._getOrCreateDuelFallback();
      if (!c.duelChallengePanel) panel.node.off('duelAccepted');
      if (!c.duelChallengePanel) panel.node.off('duelRejected');
      panel.show(request.enemyGeneralName, request.playerGeneralName, request.winPercent / 100, request.initiator, request.declineMoraleCost, { player: request.playerGeneralTemplateId, enemy: request.enemyGeneralTemplateId });
    } catch (error) {
      // 絕不替玩家接受（主將可能陣亡），但要讓玩家知道不是自己選的
      UCUFLogger.warn(LogCategory.BATTLE, '[TurnFlowManager] 單挑彈窗建立失敗，當作避戰', error);
      const notice = battleTr('battle.duel.log.panel_failed_decline', '單挑視窗無法顯示，這次避戰');
      c.battleLogPanel?.append(notice);
      c.deployRuntime?.showToast(notice, 2.5);
      void this._onDuelReply(request, 'decline');
      return;
    }
    this._duelDecisionPending = true;
    // 兩個 once 只會觸發其中一個：決定後兩個都拆掉，且只處理一次，避免日後綁定真面板時殘留的監聽重複結算
    let decided = false;
    const decide = (accepted: boolean): void => {
      if (decided) return;
      decided = true;
      panel.node.off('duelAccepted', onAccept, this.scene);
      panel.node.off('duelRejected', onReject, this.scene);
      void this._onDuelReply(request, accepted ? 'duel' : 'decline');
    };
    const onAccept = (): void => decide(true);
    const onReject = (): void => decide(false);
    panel.node.on('duelAccepted', onAccept, this.scene);
    panel.node.on('duelRejected', onReject, this.scene);
  }

  /** 取得或建立後備單挑彈窗；掛在 Canvas 之下（找不到 Canvas 則掛在 BattleScene 節點下） */
  private _getOrCreateDuelFallback(): IDuelChallengeLike {
    if (this._duelFallback && this._duelFallback.node.isValid) return this._duelFallback;
    this._duelFallback = new DuelChallengeFallback(this._uiHost());
    return this._duelFallback;
  }

  /** 彈窗掛載點：最近的 Canvas，找不到就用 BattleScene 節點 */
  private _uiHost(): Node {
    for (let n: Node | null = this.scene.node; n; n = n.parent) {
      if (n.getComponent('cc.Canvas')) return n;
    }
    return this.scene.node;
  }

  private async _onDuelReply(request: DuelChoiceRequest, reply: DuelChoiceReply): Promise<void> {
    const c = this.ctx;
    this._duelDecisionPending = false;
    if (!c.ctrl) return;
    const res = c.ctrl.takeDuelChoice(request.id, reply);
    let duelResult = '';
    if (res) {
      if (res.accepted) {
        // 發起要有畫面：先報出雙方主將名字，再開始交鋒（PROG-2-9335）
        const names = res.challenger === Faction.Player
          ? [request.playerGeneralName, request.enemyGeneralName] : [request.enemyGeneralName, request.playerGeneralName];
        const startLine = battleTr('battle.duel.log.start', '單挑開始！{0} 對 {1}', names[0], names[1]);
        c.deployRuntime?.showToast(startLine, 2.5);
        c.battleLogPanel?.append(startLine);
      }
      try { duelResult = await this.bridge.resolveDuelPresentation(res.challenger, res.accepted); }
      catch (error) {
        UCUFLogger.error(LogCategory.BATTLE, '[TurnFlowManager] 單挑處理失敗', error);
        c.isDuelPanelActive = false; return;
      }
    }
    if (!this.scene.isValid) return;
    if (res) this._showDuelResultToast(duelResult, res.accepted, res.challenger === Faction.Player ? Faction.Enemy : Faction.Player);
    else appendLogTr(c.battleLogPanel, 'battle.duel.log.we_hold', '我將按兵不動，沒有挑戰敵將。');
    // 只放掉單挑鎖：回合推進還在等單挑結束，接著會自己做敵方回合收尾並解鎖。
    // 以前在這裡直接解鎖，敵方回合收尾被跳過，流程卡在「結算中」（PROG-2-9350）
    c.isDuelPanelActive = false;
    if (c.isAdvancingTurn) { this.bridge.refreshBattleViews(); return; }
    this.bridge.hideEnemyThinkingPanel();
    this.bridge.playTurnBanner(Faction.Player);
    c.boardRenderer?.setDeployHintFaction(Faction.Player);
    this.bridge.refreshBattleViews();
  }

  private _showDuelResultToast(duelResult: string, accepted: boolean, defenderFaction: Faction): void {
    const c = this.ctx;
    // 三國日報素材：單挑勝負（PROG-2-1172）
    const logType = duelLogType(duelResult, accepted);
    if (logType) services().session?.recordPlayerLog(logType);
    if (accepted) {
      if (duelResult === 'player-win') {
        c.deployRuntime?.showToast(battleTr('battle.duel.toast.win_kill', '單挑成立！我方武將獲勝！'), 1.3, { color: new Color(90, 190, 255, 255) });
        appendLogTr(c.battleLogPanel, 'battle.duel.log.win_kill', '單挑成立！我方武將於單挑中獲勝！');
      } else if (duelResult === 'enemy-win') {
        c.deployRuntime?.showToast(battleTr('battle.duel.toast.lose_kill', '單挑成立！敵方武將獲勝！'), 1.3, { color: new Color(255, 110, 110, 255) });
        appendLogTr(c.battleLogPanel, 'battle.duel.log.lose_kill', '單挑成立！敵方武將於單挑中獲勝！');
      } else if (c.ctrl?.getLastDuelWinner?.() === Faction.Player) {
        // 教學戰單挑不打死：贏了重創敵主將、戰鬥繼續（PROG-2-9335）
        // 一般戰鬥：敵主將落荒而逃、敵軍兵力減半；教學戰只給我方獎勵（PROG-2-9369）
        const fled = !c.ctrl?.protectedRules;
        c.deployRuntime?.showToast(fled ? battleTr('battle.duel.toast.win_fled', '單挑獲勝！敵主將落荒而逃，敵軍兵力折半！我軍士氣大振！') : battleTr('battle.duel.toast.win_hurt', '單挑獲勝！敵主將身負重傷，我軍士氣大振！'), 3, { color: new Color(90, 190, 255, 255) });
        c.battleLogPanel?.append(fled ? battleTr('battle.duel.log.win_fled', '單挑獲勝！敵主將負傷逃走（生命剩 1），敵全軍兵力減半；我方全軍士氣拉滿、暴擊率 +15% 持續 2 回合。') : battleTr('battle.duel.log.win_hurt', '單挑獲勝！敵主將身負重傷；我方全軍士氣拉滿、暴擊率 +15% 持續 2 回合。'));
      } else if (c.ctrl?.getLastDuelWinner?.() === Faction.Enemy) {
        const fled = !c.ctrl?.protectedRules;
        c.deployRuntime?.showToast(fled ? battleTr('battle.duel.toast.lose_fled', '單挑落敗！我方主將負傷逃回，我軍兵力折半！') : battleTr('battle.duel.toast.lose_hurt', '單挑落敗！我方主將負傷退回，戰鬥繼續！'), 3, { color: new Color(255, 110, 110, 255) });
        c.battleLogPanel?.append(fled ? battleTr('battle.duel.log.lose_fled', '單挑落敗！我方主將負傷逃回（生命剩 1），我方全軍兵力減半；敵方全軍士氣拉滿、暴擊率 +15% 持續 2 回合。') : battleTr('battle.duel.log.lose_hurt', '單挑落敗！我方主將負傷；敵方全軍士氣拉滿、暴擊率 +15% 持續 2 回合。'));
      } else {
        c.deployRuntime?.showToast(battleTr('battle.duel.toast.clash', '單挑成立！雙方武將交鋒！')); appendLogTr(c.battleLogPanel, 'battle.duel.log.clash', '單挑成立！雙方武將正面對決！');
      }
    } else {
      if (defenderFaction === Faction.Player) {
        c.deployRuntime?.showToast(battleTr('battle.duel.toast.we_decline', '我將避戰，我軍士氣 -{0}', DUEL_CHOICE_RULES.declineMoraleCost));
        appendLogTr(c.battleLogPanel, 'battle.duel.log.we_decline', '我將避戰，我軍士氣 -{0}。', DUEL_CHOICE_RULES.declineMoraleCost);
      } else {
        c.deployRuntime?.showToast(battleTr('battle.duel.toast.they_decline', '敵將避戰，敵軍士氣 -{0}', DUEL_CHOICE_RULES.declineMoraleCost));
        appendLogTr(c.battleLogPanel, 'battle.duel.log.they_decline', '敵將避戰，敵軍士氣 -{0}。', DUEL_CHOICE_RULES.declineMoraleCost);
      }
    }
  }
}
