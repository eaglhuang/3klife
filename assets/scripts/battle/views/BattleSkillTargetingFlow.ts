// @spec-source → 主戰場UI規格書.md (doc_ui_0001)；PROG-2-1429 依建檔紀錄補標出處
import type { BattleController } from '../controllers/BattleController';
import { plateFocusIdsForTargeting } from '../shared/NameplateVisibility';
import {
  requiresBattleSkillManualTargeting,
  resolveBattleSkillProfile,
  resolveBattleSkillTargetMode,
} from '../skills/BattleSkillProfiles';
import {
  buildBattleSkillAimingMessage,
  getBattleSkillPresentation,
} from '../../shared/BattleSkillPresentation';
import { BattleSkillTargetMode, SkillSourceType } from '../../shared/SkillRuntimeContract';
import { BattleSkillTargetSelector } from '../skills/BattleSkillTargetSelector';
import type { SkillPreviewEntry } from '../runtime/BattleSkillPreview';
import { WEATHER_RESTRICTION_TOAST, checkTacticWeather } from '../../core/systems/WeatherTacticRestriction';
import { describeTacticCondition } from '../../core/systems/TacticCondition';
import { Faction } from '../../core/config/Constants';
import { services } from '../../core/managers/ServiceLoader';
import { battleTr } from '../../core/managers/BattleTr';
import { TACTIC_REASON_NO_POINTS, tacticReasonText } from '../../ui/core/TacticAvailabilityPresenter';

/** 待確認目標的技能狀態 */
export interface PendingSkillTargeting {
  skillId: string;
  /** 奧義 id；同一戰法可對應多個奧義，用來區分取消判斷與精力扣減 */
  ultimateId?: string;
  sourceType: SkillSourceType;
  targetMode: BattleSkillTargetMode;
}

/** BattleScene 傳入的依賴回調 */
/** 場上是否還有活著的敵方單位 */
export function hasEnemyOnBoard(units: Iterable<{ faction: Faction; isDead(): boolean }>): boolean {
  for (const unit of units) if (unit.faction === Faction.Enemy && !unit.isDead()) return true;
  return false;
}

/** 我方是否人人滿血（陣亡的不算）；補血類招式在這時一定補不到人（PROG-2-10015） */
export function allFriendliesFullHp(
  units: Iterable<{ faction: Faction; isDead(): boolean; currentHp: number; getEffectiveMaxHp(): number }>,
): boolean {
  for (const unit of units) {
    if (unit.faction === Faction.Player && !unit.isDead() && unit.currentHp < unit.getEffectiveMaxHp()) return false;
  }
  return true;
}

/**
 * 不用選目標的招式發動失敗時的提示字：補血招式遇到全員滿血就說沒人要補，
 * 場上沒有敵軍就說沒有目標，其餘維持原句
 */
export function castFailedToastKey(enemyOnBoard: boolean, healNoWounded = false): string {
  if (healNoWounded) return 'ui.battle.skill.cast_failed_no_wounded';
  return enemyOnBoard ? 'ui.battle.skill.cast_failed' : 'ui.battle.skill.cast_failed_no_enemy';
}

export interface BattleSkillTargetingFlowContext {
  getCtrl(): BattleController | null;
  clearBoardSkillPreview(): void;
  setBoardSkillPreviewCells(cells: Array<{ lane: number; depth: number }>): void;
  showToast(msg: string, duration?: number): void;
  appendBattleLog(text: string): void;
  raycastBoardCell(screenX: number, screenY: number): { lane: number; depth: number } | null;
  refreshBattleViews(): void;
  /** 瞄準中的可選目標：名牌在滿血時也顯示（PROG-2-10436）；清空時傳 [] */
  setPlateFocus?(ids: string[]): void;
  /** 命中單位的受影響標記（與長按預覽同一套）；hide 時收起 */
  showSkillPreviewEntries?(entries: readonly SkillPreviewEntry[]): void;
  hideSkillPreviewEntries?(): void;
}

/**
 * BattleSkillTargetingFlow — 管理「技能選目標」的互動狀態機。
 *
 * 職責：
 *   1. 追蹤 `pendingSkillTargeting` 狀態
 *   2. 決定技能是否需要玩家手動選目標
 *   3. 處理點擊棋盤後的目標解析與技能發動
 *   4. 取消技能選目並清除棋盤預覽高亮
 *
 * 不含 Cocos 依賴，透過 BattleSkillTargetingFlowContext 回調操作視圖。
 */
export class BattleSkillTargetingFlow {
  private pendingSkillTargeting: PendingSkillTargeting | null = null;
  private readonly previewSelector = new BattleSkillTargetSelector();
  /** 上次預覽的游標格；同一格不重算 */
  private lastHoverKey: string | null = null;

  constructor(private readonly ctx: BattleSkillTargetingFlowContext) {}

  /** 目前是否有待確認目標的技能 */
  get isPending(): boolean {
    return !!this.pendingSkillTargeting;
  }

  /**
   * 開始技能流程。若技能不需手動選目標，直接發動；
   * 否則進入選目標模式。
   */
  beginPlayerSkillFlow(skillId: string, sourceType: SkillSourceType, sourceLabel: string, ultimateId?: string): void {
    const ctrl = this.ctx.getCtrl();
    if (!ctrl) return;

    // 流程不在我方規劃階段（敵方行動、回合結算、出陣選格中）：先講清楚，不要落到下面的「沒有目標／發動失敗」
    if (!ctrl.canUsePlayerSkills()) {
      this.ctx.showToast(services().i18n.t('ui.battle.skill.flow_locked', sourceLabel), 1.8);
      return;
    }

    if (sourceType === SkillSourceType.SeedTactic && !ctrl.getPlayerTacticPointState().enabled) {
      this.ctx.showToast(tacticReasonText(TACTIC_REASON_NO_POINTS), 1.5);
      return;
    }
    const general = ctrl.state.playerGeneral;
    if (!general || ((sourceType !== SkillSourceType.SeedTactic || ctrl.seedTacticNeedsSp()) && !general.canUseSkill())) {
      this.ctx.showToast(services().i18n.t('ui.battle.skill.charging', sourceLabel), 1.5);
      return;
    }

    // 天氣強約束（PROG-2-0406）：火計在雨／霧／雷暴不能施放，給出 Toast 並不進入選目標
    const weatherCheck = checkTacticWeather(resolveBattleSkillProfile(skillId)?.tags ?? [], ctrl.state.weather);
    if (!weatherCheck.allowed) {
      this.ctx.showToast(weatherCheck.reason ?? WEATHER_RESTRICTION_TOAST, 1.5);
      return;
    }

    // 戰法自己的施放條件（例如火計要起風）沒達成：講出條件，不要等施放失敗只丟一句「發動失敗」（PROG-2-9989）
    if (sourceType === SkillSourceType.SeedTactic) {
      const unmet = ctrl.getPlayerSeedTacticUnmetCondition();
      if (unmet) {
        this.ctx.showToast(services().i18n.t('ui.battle.skill.condition_unmet', sourceLabel, describeTacticCondition(unmet).full), 2);
        return;
      }
    }

    // 再次點選同一技能 → 取消
    if (this.pendingSkillTargeting?.skillId === skillId
      && this.pendingSkillTargeting.ultimateId === ultimateId
      && this.pendingSkillTargeting.sourceType === sourceType) {
      this.cancelPendingSkillTargeting(true);
      return;
    }

    const targetMode = resolveBattleSkillTargetMode(skillId, BattleSkillTargetMode.EnemyAll);
    if (!this._requiresExplicitTarget(skillId, targetMode)) {
      const didCast = ctrl.triggerPlayerBattleSkill(skillId, sourceType, { targetMode, ultimateId });
      if (didCast) {
        this.ctx.showToast(services().i18n.t('ui.battle.skill.cast_done', sourceLabel), 1.2);
        this.ctx.refreshBattleViews();
      } else {
        // 自動瞄準的招式在場上沒有敵軍時一定打不出去（例如第 1 回合的火攻），把原因講清楚（PROG-2-9342）
        const healNoWounded = resolveBattleSkillProfile(skillId)?.effectKind === 'heal' && allFriendliesFullHp(ctrl.state.units.values());
        this.ctx.showToast(services().i18n.t(castFailedToastKey(hasEnemyOnBoard(ctrl.state.units.values()), healNoWounded), sourceLabel), 2);
      }
      return;
    }

    // 要點敵軍當目標的招式，場上沒有敵軍就不進選目標（進去也點不到人），直接說原因
    if (this._requiresEnemyUnitTarget(targetMode) && !hasEnemyOnBoard(ctrl.state.units.values())) {
      this.ctx.showToast(services().i18n.t(castFailedToastKey(false), sourceLabel), 2);
      return;
    }

    this.pendingSkillTargeting = { skillId, ultimateId, sourceType, targetMode };
    this._syncPendingSkillPreview();
    this.ctx.showToast(this._buildTargetingPrompt(skillId, targetMode), 2.4);
    this.ctx.appendBattleLog(buildBattleSkillAimingMessage(skillId, sourceType));
  }

  /**
   * 處理棋盤點擊事件（當技能正在等待選目標時呼叫）。
   */
  handleSkillTargetClick(screenX: number, screenY: number): void {
    if (!this.pendingSkillTargeting) return;
    const ctrl = this.ctx.getCtrl();
    if (!ctrl) return;

    const sourceLabel = this.pendingSkillTargeting.sourceType === SkillSourceType.Ultimate
      ? services().i18n.t('ui.ultimate.label')
      : services().i18n.t('ui.battle.skill.source_tactic');
    const cell = this.ctx.raycastBoardCell(screenX, screenY);
    if (!cell) return;

    const stateCell = ctrl.state.getCell(cell.lane, cell.depth);
    const targetUnitId = stateCell?.occupantId ?? null;
    const targetUnit = targetUnitId ? ctrl.state.units.get(targetUnitId) ?? null : null;
    const targetMode = this.pendingSkillTargeting.targetMode;

    if (this._requiresEnemyUnitTarget(targetMode)) {
      if (!targetUnit || targetUnit.faction !== Faction.Enemy) {
        this.ctx.showToast(services().i18n.t('ui.battle.skill.pick_enemy', sourceLabel), 1.5);
        return;
      }

      const didCast = ctrl.triggerPlayerBattleSkill(
        this.pendingSkillTargeting.skillId,
        this.pendingSkillTargeting.sourceType,
        { targetMode, targetUnitUid: targetUnit.id, ultimateId: this.pendingSkillTargeting.ultimateId },
      );
      if (!didCast) {
        this.ctx.showToast(services().i18n.t('ui.battle.skill.cast_failed_target', sourceLabel), 1.5);
        return;
      }

      this.ctx.showToast(services().i18n.t('ui.battle.skill.cast_done', sourceLabel), 1.2);
      this.cancelPendingSkillTargeting(false);
      this.ctx.refreshBattleViews();
      return;
    }

    const didCast = ctrl.triggerPlayerBattleSkill(
      this.pendingSkillTargeting.skillId,
      this.pendingSkillTargeting.sourceType,
      { targetMode, targetTileId: `${cell.lane},${cell.depth}`, ultimateId: this.pendingSkillTargeting.ultimateId },
    );
    if (!didCast) {
      this.ctx.showToast(services().i18n.t('ui.battle.skill.cast_failed_cell', sourceLabel), 1.5);
      return;
    }

    this.ctx.showToast(services().i18n.t('ui.battle.skill.cast_done', sourceLabel), 1.2);
    this.cancelPendingSkillTargeting(false);
    this.ctx.refreshBattleViews();
  }

  /** 取消待確認目標的技能，清除棋盤預覽。 */
  cancelPendingSkillTargeting(showToast: boolean): void {
    if (!this.pendingSkillTargeting) return;
    this.pendingSkillTargeting = null;
    this.lastHoverKey = null;
    this.ctx.hideSkillPreviewEntries?.();
    this._syncPlateFocus();
    this.ctx.clearBoardSkillPreview();
    this.ctx.refreshBattleViews();
    if (showToast) {
      this.ctx.showToast(battleTr('battle.toast.target_cancel', '已取消技能選目標'), 1.2);
    }
  }

  // ─── 私有輔助 ─────────────────────────────────────────────────────────────

  private _requiresExplicitTarget(skillId: string, targetMode: BattleSkillTargetMode): boolean {
    if (!requiresBattleSkillManualTargeting(skillId)) {
      return false;
    }

    return [
      BattleSkillTargetMode.EnemySingle,
      BattleSkillTargetMode.Line,
      BattleSkillTargetMode.Fan,
      BattleSkillTargetMode.Area,
      BattleSkillTargetMode.Tile,
      BattleSkillTargetMode.AdjacentTiles,
    ].includes(targetMode);
  }

  private _requiresEnemyUnitTarget(targetMode: BattleSkillTargetMode): boolean {
    return [
      BattleSkillTargetMode.EnemySingle,
      BattleSkillTargetMode.Line,
      BattleSkillTargetMode.Fan,
    ].includes(targetMode);
  }

  private _buildTargetingPrompt(skillId: string, targetMode: BattleSkillTargetMode): string {
    const baseName = getBattleSkillPresentation(skillId).name;
    const i18n = services().i18n;
    switch (targetMode) {
      case BattleSkillTargetMode.EnemySingle:
        return i18n.t('ui.battle.skill.aim.enemy', baseName);
      case BattleSkillTargetMode.Line:
        return i18n.t('ui.battle.skill.aim.line', baseName);
      case BattleSkillTargetMode.Fan:
        return i18n.t('ui.battle.skill.aim.fan', baseName);
      case BattleSkillTargetMode.Area:
        return i18n.t('ui.battle.skill.aim.area', baseName);
      case BattleSkillTargetMode.Tile:
        return i18n.t('ui.battle.skill.aim.tile', baseName);
      case BattleSkillTargetMode.AdjacentTiles:
        return i18n.t('ui.battle.skill.aim.adjacent', baseName);
      default:
        return i18n.t('ui.battle.skill.aim.tile', baseName);
    }
  }

  /** 瞄準中：可選陣營的單位（含主將）名牌顯示；未瞄準則清空 */
  private _syncPlateFocus(): void {
    const ctrl = this.ctx.getCtrl();
    const p = this.pendingSkillTargeting;
    if (!this.ctx.setPlateFocus) return;
    if (!p || !ctrl) { this.ctx.setPlateFocus([]); return; }
    const faction = this._requiresEnemyUnitTarget(p.targetMode) ? Faction.Enemy : Faction.Player;
    this.ctx.setPlateFocus(plateFocusIdsForTargeting(ctrl.state.units.values(), faction, [`general:${faction}`]));
  }

  private _syncPendingSkillPreview(): void {
    this._syncPlateFocus();
    const ctrl = this.ctx.getCtrl();
    if (!this.pendingSkillTargeting || !ctrl) {
      this.lastHoverKey = null;
      this.ctx.hideSkillPreviewEntries?.();
      this.ctx.clearBoardSkillPreview();
      return;
    }
    // 還沒有游標格：不亮格（只有名牌提示哪些單位可選）；有游標格就算實際命中範圍
    this.ctx.setBoardSkillPreviewCells([]);
    this.ctx.refreshBattleViews();
  }

  /**
   * 游標或手指移到棋盤某格（瞄準中才處理）：依該格即時算命中格，高亮並標出受影響單位。
   * 只做預覽，施放仍走 handleSkillTargetClick。
   */
  handleSkillTargetHover(screenX: number, screenY: number): void {
    if (!this.pendingSkillTargeting) return;
    const cell = this.ctx.raycastBoardCell(screenX, screenY);
    this.previewAtCell(cell);
  }

  /** 以指定格算命中範圍（cell 為 null＝游標離開棋盤，回到未瞄準的樣子） */
  previewAtCell(cell: { lane: number; depth: number } | null): void {
    const ctrl = this.ctx.getCtrl();
    const p = this.pendingSkillTargeting;
    if (!p || !ctrl) return;
    const key = cell ? `${cell.lane},${cell.depth}` : null;
    if (key === this.lastHoverKey) return;
    this.lastHoverKey = key;

    let cells: Array<{ lane: number; depth: number }> = [];
    let entries: SkillPreviewEntry[] | null = null;
    let hitUnitIds: string[] = [];
    if (cell) {
      const request = ctrl.buildSkillPreviewRequest(p.skillId, p.sourceType, cell, p.ultimateId);
      const profile = request ? resolveBattleSkillProfile(request.battleSkillId) : undefined;
      if (request && profile) {
        cells = this.previewSelector.selectPreviewCells(request, profile, ctrl.getSkillPreviewContext());
        hitUnitIds = this._unitIdsAt(cells);
        entries = ctrl.previewPlayerSkill(p.skillId, p.sourceType, p.ultimateId, {
          targetUnitUid: request.targetUnitUid ?? null,
          targetTileId: request.targetTileId ?? null,
        });
      }
    }
    this.ctx.setBoardSkillPreviewCells(cells);
    if (entries?.length) {
      this.ctx.showSkillPreviewEntries?.(entries);
    } else {
      this.ctx.hideSkillPreviewEntries?.();
      if (hitUnitIds.length) this.ctx.setPlateFocus?.(hitUnitIds);
      else this._syncPlateFocus();
    }
    this.ctx.refreshBattleViews();
  }

  private _unitIdsAt(cells: ReadonlyArray<{ lane: number; depth: number }>): string[] {
    const state = this.ctx.getCtrl()?.state;
    if (!state) return [];
    const ids: string[] = [];
    for (const c of cells) {
      const id = state.getCell(c.lane, c.depth)?.occupantId;
      if (id) ids.push(id);
    }
    return ids;
  }
}
