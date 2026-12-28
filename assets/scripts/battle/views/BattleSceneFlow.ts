// @spec-source → 主戰場UI規格書.md (doc_ui_0001)、戰場部署系統.md (doc_spec_0040)；PROG-2-1429 依建檔紀錄補標出處
import { buildMilitiaHandCard } from '../../core/config/TallyCardCatalog';
import { appendLogTr } from './BattleLogAppend';
import { IBattleHUDLike, IBattleLogLike, IBattleScenePanelLike, IDeployRuntimeLike } from '../../shared/interfaces/IBattleUIComponents';
import { playTurnBannerOn } from './TurnBannerPresenter';
import { Faction, TroopType } from '../../core/config/Constants';
import { resolveRematchGeneralIds } from '../../shared/BattleRematchParams';
import { services } from '../../core/managers/ServiceLoader';
import { battleTr } from '../../core/managers/BattleTr';
import { localizeTallyCardLabels } from '../shared/TallyCardLabels';
import type { BattleController } from '../controllers/BattleController';
import { buildBattleHandLoadout, delegateTallyHandOf, configureBondMorale, buildOrderLoyalty, buildTacticSummary, buildUltimateSkills, resolveBattleSortieInput, neighborFoodLine, createGeneral, loadEncounter, loadEnemyScale, playerPowerOfGeneral } from './BattleSceneLoader';
import { buildSceneGambitSummary } from './BattleSceneGambitSummary';
import { BATTLE_TURN_FLOW_TIMING } from './BattlePresentationTiming';
import type { IBattleEntryParams } from '../../shared/BattleEntryParams';
import { stageThemeVisionRadius } from '../shared/StageThemeSalvage';
import { scenePresetIdOf } from '../../core/systems/SortieDeploy';
import type { TerrainGrid } from '../models/BattleState';
import type { GeneralUnit } from '../../core/models/GeneralUnit';



import type { BoardRenderer } from './BoardRenderer';
import { resolveAiDifficulty } from '../../core/systems/AiSpCharge';
import { openingAiLogLinesOf } from '../../core/systems/AiEntranceLines';
import { resolveDefenseTurnLimit, siegeDefenderOf } from '../../core/systems/DefenseBattle';
import { consumeBattleTip } from '../../core/systems/DefeatDiagnosis';

export interface BattleSceneFlowContext {
  getCtrl(): BattleController | null;
  getBattleParams(): IBattleEntryParams | null;
  getCurrentEncounterId(): string;
  getDeployRuntime(): IDeployRuntimeLike | null;
  getHUD(): IBattleHUDLike | null;
  getBattleLogPanel(): IBattleLogLike | null;
  getBattleScenePanel(): IBattleScenePanelLike | null;
  getBoardRenderer(): BoardRenderer | null;
  setPlayerGeneral(unit: GeneralUnit): void;
  setEnemyGeneral(unit: GeneralUnit): void;
  refreshBattleViews(): void;
  setIsAdvancingTurn(next: boolean): void;
  getIsAdvancingTurn(): boolean;
  setIsDrainingCombatVisual(next: boolean): void;
  clearCombatVisualQueue(): void;
  cancelPendingSkillTargeting(showToast: boolean): void;
  /** 再戰時重置 BattleUIBridge 的本場狀態（自動代打、守城閘門、單挑與被擒紀錄） */
  resetBridgeForRematch(): void;
}

/**
 * BattleSceneFlow — 管理 BattleScene 的場景級流程。
 *
 * 職責：
 *   1. 顯示回合開始 Banner
 *   2. 呈現 / 同步場景戰法摘要
 *   3. 回放後的整場重開
 *   4. 回合推進收尾時的狀態切換
 *
 * BattleScene 只保留生命週期與事件接線，具體流程由此 helper 執行。
 */
export class BattleSceneFlow {
  constructor(private readonly ctx: BattleSceneFlowContext) {}

  public onReplay(): void {
    void this.restartBattle();
  }

  /** 重新開戰；回傳是否真的開戰（沒有戰場控制器時回 false，阿米免費重打靠它決定用不用券） */
  public async restartBattle(): Promise<boolean> {
    const ctrl = this.ctx.getCtrl();
    if (!ctrl) return false;

    this.ctx.setIsAdvancingTurn(false);
    this.ctx.clearCombatVisualQueue();
    this.ctx.setIsDrainingCombatVisual(false);
    this.ctx.cancelPendingSkillTargeting(false);
    this.ctx.resetBridgeForRematch();

    const encounter = await loadEncounter(this.ctx.getCurrentEncounterId());
    const battleParams = this.ctx.getBattleParams();
    // 再戰沿用首次開戰的雙方武將（入口參數優先）；否則出征名冊對不上，軍勢會消失（PROG-2-10490）
    const { playerGeneralId: pgId, enemyGeneralId: egId } = resolveRematchGeneralIds(battleParams, encounter);
    const terrain: TerrainGrid | undefined = encounter?.terrain;

    const difficulty = resolveAiDifficulty(battleParams?.aiDifficulty, encounter?.difficulty);
    const pg = await createGeneral(pgId, Faction.Player);
    const enemyScale = await loadEnemyScale(this.ctx.getCurrentEncounterId(), difficulty, services().session.aiAdaptiveStreak, playerPowerOfGeneral(pg), egId);

    const eg = await createGeneral(egId, Faction.Enemy, enemyScale);
    this.ctx.setPlayerGeneral(pg);
    this.ctx.setEnemyGeneral(eg);

    // 守城戰（PROG-2-9425）：再戰一次也要把守方設回玩家
    ctrl.configureSiegeDefender(siegeDefenderOf(encounter?.battleKind));
    if (ctrl.configureSiegeMorale(battleParams?.defenderSiegeTurns) > 0) services().event.emit('SHOW_TOAST', { message: battleTr('battle.siege.morale_banner', '守軍被圍 {0} 回合，人心惶惶', battleParams?.defenderSiegeTurns!), duration: 3 });
    ctrl.initBattle(
      pg,
      eg,
      terrain,
      battleParams?.weather,
      battleParams?.battleTactic,
      difficulty,
      enemyScale?.difficulty.difficultyBonus ?? 0,
    );
    // 基本兵種出兵成本＋統率士氣（1227-b）：正式對局開始時決定
    ctrl.applyBasicTroopRules();
    // 第一年黃巾關保護：敵方布陣與出征帳本之前套用
    ctrl.configureStageProtection(services().session.stageProtectionFor(encounter));
    // 盟軍援軍（PROG-2-12169）：initBattle 會清掉，再戰要補回
    if (battleParams?.allyAid && !battleParams.tutorial) ctrl.configureAllyAid({ generalName: battleParams.allyAid.generalName, troop: battleParams.allyAid.troop as TroopType, ref: battleParams.allyAid.ref });
    // 夜襲視野（PROG-2-2132）：initBattle 會清掉，再戰要依關卡主題補回
    ctrl.state.visionRadius = stageThemeVisionRadius(encounter?.stageThemeId);
    if (enemyScale) ctrl.configureAiDifficulty(enemyScale.difficulty);
    // QA 直進入口指定敵兵種（PROG-2-9127）：initBattle 會重設敵方部署偏好，與首開一樣在其後重套
    if (battleParams?.enemyDeployTroops?.length) ctrl.overrideEnemyDeployTroops(battleParams.enemyDeployTroops);
    // 敵軍開場布陣（PROG-2-9420）：再戰一次也要擺回關卡預設的敵陣
    if (!battleParams?.enemyDeployTroops?.length) ctrl.applyEnemyInitialDeployment(encounter?.enemyInitialDeployment);
    // 關卡回合時限（PROG-2-9423）：再戰一次也要重新套用（判定設定在第一次開戰時已讀好）
    const turnLimitRule = resolveDefenseTurnLimit(encounter, ctrl.defenseBattle);
    ctrl.configureEncounterTurnLimit(turnLimitRule.turnLimit, turnLimitRule.timeUpRule);
    ctrl.applyDefenseFortress();
    // 天氣排程（PROG-2-0401）：入口參數優先，沒有才用 encounter 設定
    const weatherSchedule = battleParams?.weatherSchedule ?? encounter?.weatherSchedule;
    if (weatherSchedule) ctrl.setWeatherSchedule(weatherSchedule);
    // 名冊武將出戰：部署改扣出征軍勢與糧草（PROG-2-0070）
    const sortie = resolveBattleSortieInput(pg, battleParams?.entrySource, encounter);
    if (sortie) ctrl.configureSortie({ ...sortie.input, scenePresetId: scenePresetIdOf(encounter?.battleKind) }, { preview: sortie.preview });
    ctrl.configureOrderLoyalty(buildOrderLoyalty(pg));
    // 手牌虎符與出戰名單：與首次開戰共用 buildBattleHandLoadout（PROG-2-10490），不再沿用開戰前的狀態
    const handLoadout = buildBattleHandLoadout(battleParams?.selectedCardIds, pg.id, services().session.tallyCards);
    ctrl.sortieLineupIds = handLoadout.sortieLineupIds;
    // 委任代打虎符手牌（PROG-2-1982）：與首次開戰同一規則
    ctrl.delegateTallyHand = delegateTallyHandOf(handLoadout.cards);
    configureBondMorale(ctrl, encounter?.battleKind, pg.id);
    const scenePanel = this.ctx.getBattleScenePanel();
    if (ctrl.hasMilitiaCard) handLoadout.cards.push(buildMilitiaHandCard(battleTr('battle.unit.militia', '鄉勇')));
      scenePanel?.setCards(localizeTallyCardLabels(handLoadout.cards, battleTr));
    scenePanel?.setUltimateSkills(buildUltimateSkills(pg));
    scenePanel?.setTacticSummary(buildTacticSummary(pg).label, ctrl.getPlayerTacticPointState());

    const deployRuntime = this.ctx.getDeployRuntime();
    if (deployRuntime) {
      deployRuntime.node.active = true;
      deployRuntime.updateFood(services().battle.getSnapshot().playerFood);
    }

    const snap = services().battle.getSnapshot();
    const hud = this.ctx.getHUD();
    hud?.setPlayerGeneralId(pgId);
    hud?.setEnemyGeneralId(egId);
    hud?.setPlayerName(pg.name);
    hud?.setEnemyName(eg.name);
    hud?.setBattleEnvironment?.(ctrl.state.weather, services().session.gameTime.currentSeason);
    // 守城戰我方城寨血條（PROG-2-9430）：再戰一次也照守方顯示
    hud?.setDefenseFortressBarVisible?.(ctrl.playerFortressAtRisk, ctrl.state.playerFortressMaxHp);
    hud?.setFortressHp(Faction.Player, ctrl.state.playerFortressHp);
    hud?.refresh(
      snap.turn,
      snap.playerFood,
      services().battle.getMaxFood(),
      pg.currentHp,
      pg.maxHp,
      eg.currentHp,
      eg.maxHp,
    );

    const battleLogPanel = this.ctx.getBattleLogPanel();
    battleLogPanel?.clear();
    appendLogTr(battleLogPanel, 'battle.log.restart', '重新開始：第 {0} 回合，糧草 {1}', snap.turn, snap.playerFood);
    if (sortie?.neighborFood) {
      battleLogPanel?.append(neighborFoodLine());
      deployRuntime?.showToast(neighborFoodLine());
    }
    for (const line of openingAiLogLinesOf(egId, eg.name, difficulty)) battleLogPanel?.append(line);
    // 照軍師建議再戰（PROG-2-9712）：開場把提醒寫進戰報並跳提示
    const tip = consumeBattleTip();
    if (tip) {
      battleLogPanel?.append(tip);
      deployRuntime?.showToast(tip);
    }
    if (ctrl.openingEngineerThreat) {
      const hint = battleTr('battle.stage.engineer_hint', '工兵在拆寨，先攔住他們！');
      battleLogPanel?.append(hint);
      deployRuntime?.showToast(hint, 5);
    }
    this.presentSceneGambitFeedback();
    this.ctx.getBoardRenderer()?.setDeployHintFaction(Faction.Player);
    // 敵方下一手預告（PROG-2-11205）：再戰的第一回合同樣推估一次
    ctrl.publishEnemyIntent();

    this.ctx.refreshBattleViews();
    return true;
  }

  public presentSceneGambitFeedback(): void {
    this._syncSceneGambitSummary(true);
  }

  public syncSceneGambitStatus(): void {
    this._syncSceneGambitSummary(false);
  }

  public playTurnBanner(faction: Faction): void {
    playTurnBannerOn(this.ctx.getDeployRuntime(), faction);
  }

  public finalizeAdvance(): void {
    this.ctx.setIsAdvancingTurn(false);
    this.playTurnBanner(Faction.Player);
    this.ctx.getBoardRenderer()?.setDeployHintFaction(Faction.Player);
    this.syncSceneGambitStatus();
  }

  private _syncSceneGambitSummary(withBattleLog: boolean): void {
    const ctrl = this.ctx.getCtrl();
    if (!ctrl) return;

    const summary = buildSceneGambitSummary(ctrl.state.battleTactic, battleTr);
    const hud = this.ctx.getHUD();
    if (!summary) {
      hud?.clearPersistentStatus();
      hud?.clearSceneGambitBadge();
      return;
    }

    const gambitLine = battleTr('battle.log.gambit_bracket', '【{0}】{1}', summary.label, summary.description);
    hud?.showPersistentStatus(gambitLine);
    hud?.showSceneGambitBadge(summary.label);
    if (!withBattleLog) return;

    this.ctx.getBoardRenderer()?.playSceneGambitPulse(ctrl.state, ctrl.state.battleTactic);
    this.ctx.getBattleLogPanel()?.append(gambitLine);
    this.ctx.getDeployRuntime()?.showToast(battleTr('battle.toast.effect_applied', '{0}已生效', summary.label), 1.8);
  }
}
