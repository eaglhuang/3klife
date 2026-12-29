// @spec-source → 見 docs/cross-reference-index.md (UCUF Wave 2 - Final Gap)
/**
 * DeployComposite — 玩家部署操作面板（CompositePanel 版）
 *
 * 以 `deploy-panel-screen` 三層 spec 為底，保留 DeployPanel 對 BattleScene 的公開 API：
 *   - setController / registerDragDropCallback / updateFood / updateSkillStatus
 *   - selectLane / deploySelected / showToast / dragging
 *
 * Unity 對照：等同 MonoBehaviour 完整搬進 CompositePanel 容器，spec 已覆蓋全部 UI 節點。
 */
import { battleTr } from '../../core/managers/BattleTr';
import { tallyUnitDisplayName } from '../../battle/shared/BattleLogLabel';
import { tapGuard } from '../../core/systems/TapGuardCore';
import {
  deployHowToFix,
  deploySheetTitleKey,
  deployShortToast,
  cardDeployRequest,
  describeCardDeploy,
  describeDeployShortfall,
  foodShortMessage,
  resourceSnapshot,
} from '../../core/systems/SortieDeployScripts';
import { _decorator, Color, EventMouse, EventTouch, Graphics, input, Input, Label, Node, UIOpacity, UITransform, Vec3, Widget, Tween, tween } from 'cc';
import { GAME_CONFIG, TroopType } from '../../core/config/Constants';
import {
  checkDeploy,
  DEPLOY_SUGGESTION_CANDIDATES,
  deploySuggestionCopy,
  nextRedirectStep,
  suggestLowCostDeploy,
  type RedirectPrompt,
} from '../../core/systems/SortieDeploy';
import { IDeployController, IDeployRuntimeLike } from '../../shared/interfaces/IBattleUIComponents';
import { CompositePanel } from '../core/CompositePanel';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { services } from '../../core/managers/ServiceLoader';
import { UI_EVENTS } from '../core/UIEvents';
import { TallyCardData } from '../../shared/TallyCardContract';
import type { ToastOptions } from './ToastMessage';
import { emitDeployDragDebug, shouldLogDeployDragMove } from './DeployDragDebug';
import { tallyDeployRefOf, type TallyDeployRef } from '../../core/config/TallyCardCatalog';
import { UCUFLogger, LogLevel } from '../../core/utils/UCUFLogger';
import { TurnBannerComposite } from './TurnBannerComposite';
import { turnBannerVisibleSeconds } from '../core/TurnBannerTiming';
import { battleOverlayArbiter, FULLSCREEN_STORY_LAYER } from '../../core/systems/BattleOverlayPriority';
import { BattleBannerSlot, isBannerBlockedBy } from '../../battle/shared/BattleBannerSlot';
import { EnemyThinkingComposite } from './EnemyThinkingComposite';
import { deployGhostLiftY } from '../../battle/shared/DeployLaneHint';
import { NeedDeployHintComposite } from './NeedDeployHintComposite';
import { BattleResourceBar } from './BattleResourceBar';
import { DeployShortSheet, type DeploySheetSpec } from './DeployShortSheet';
import { DeployModeHint } from './DeployModeHint';

const { ccclass } = _decorator;

/** 本回合部署已達上限（總PM 2026-11-16 裁決：上限 3，由玩家自己按結束回合推進） */
const DEPLOY_LIMIT_TOAST = '本回合部署已達上限，請按結束回合';
/** 拖曳殘影額外上移的比例（占殘影高度）：約一格高，避免殘影的兵種名壓到格子上的剋敵小牌 */
const DEPLOY_GHOST_EXTRA_LIFT_RATIO = 2;

interface ToastMessageLike {
  node: Node;
  show: (message: string, duration?: number, options?: ToastOptions) => void | Promise<void>;
  hide?: (key?: string) => void;
}

export enum DeployDragState {
  Idle,
  Dragging,
  Validating,
  Deployed,
  Cancelled,
}

/** 放錯格時殘影彈回的秒數 */
const DEPLOY_BOUNCE_SEC = 0.22;

@ccclass('DeployComposite')
export class DeployComposite extends CompositePanel implements IDeployRuntimeLike {
  private ctrl: IDeployController | null = null;
  private selectedType: TroopType = TroopType.Infantry;
  private selectedUnitName = '';
  /** 目前選的虎符 id（TRP-13）；選一般兵種時為 null */
  private selectedTally: TallyDeployRef | null = null;
  /** 目前選的是鄉勇卡 */
  private selectedMilitia = false;
  private selectedLane = 0;
  /** 改派二次確認：上一次被擋的目標（DEP-10 A 案） */
  private redirectPrompt: RedirectPrompt | null = null;
  private currentFood = GAME_CONFIG.INITIAL_FOOD;

  private toast: ToastMessageLike | null = null;
  private turnBanner: TurnBannerComposite | null = null;
  private bannerSlot: BattleBannerSlot<Color> | null = null;
  /** 全屏演出期間被暫存的回合／勝敗橫幅（單格，後來的取代）；演出收尾釋放後重播 */
  private deferredBanner: { text: string; color: Color; durationSec: number; layer: 'turnBanner' | 'result' } | null = null;
  private unsubDeferredBanner: (() => void) | null = null;
  private unsubHandoverClaim: (() => void) | null = null;
  /** 全屏演出釋放後，回合橫幅等待交接的秒數（見 flushTurnBannerAfterHandover） */
  private readonly turnBannerHandoverSec = 1;
  private enemyThinking: EnemyThinkingComposite | null = null;
  private needDeployHint: NeedDeployHintComposite | null = null;

  private _dragState: DeployDragState = DeployDragState.Idle;
  private ghostNode: Node | null = null;
  private _dragOrigin: Vec3 | null = null;
  /** 本次拖曳的來源卡片；移動事件只會送到它身上 */
  private dragSource: Node | null = null;
  private dragDropCallback: ((screenX: number, screenY: number) => void) | null = null;
  /** 拖曳中回報懸停位置，讓棋盤高亮手指所在格（主戰場UI規格書 §3.3，PROG-2-1880） */
  private dragHoverCallback: ((point: { x: number; y: number } | null) => void) | null = null;
  private _cardSelectedUnsub: (() => void) | null = null;
  private _cardDragUnsub: (() => void) | null = null;
  private _cardShortUnsub: (() => void) | null = null;
  /** 常駐資源列與出牌不足說明面板（doc_spec_1341）；掛在戰場 UI 根上，第一次用到才建 */
  private resourceBar: BattleResourceBar | null = null;
  private shortSheet: DeployShortSheet | null = null;
  /** 出陣放置模式常駐提示（PROG-2-10777）；模式中不再提示「按住卡片拖曳」 */
  private modeHint: DeployModeHint | null = null;
  private deployModeOn = false;
  private _lastDragMoveLogAt = 0;

  private isMounted = false;
  public get dragging(): boolean {
    return this._dragState !== DeployDragState.Idle;
  }

  public setController(ctrl: IDeployController): void {
    this.ctrl = ctrl;
  }

  public registerDragDropCallback(cb: (screenX: number, screenY: number) => void): void {
    this.dragDropCallback = cb;
  }

  public registerDragHoverCallback(cb: (point: { x: number; y: number } | null) => void): void {
    this.dragHoverCallback = cb;
  }

  /** @deprecated v3-4 改用 updateFood（PROG-2-1896）；留給尚未改名的 BattleScene 呼叫 */
  public updateDp(food: number): void {
    this.updateFood(food);
  }

  public updateFood(food: number): void {
    this.currentFood = food;
    this.refreshResources();
  }

  /** 行動演出藏起還原後：資源條的滾動數字停在中途時直接跳到目標值 */
  public settleAfterVeil(): void {
    this.resourceBar?.settle();
  }

  /** 常駐資源列重畫：軍勢（出征帳本）與糧草的目前值／總量；沒有出征帳本只顯示糧草（doc_spec_1341 §3.2） */
  public refreshResources(): void {
    const host = this.node.parent;
    if (!host?.isValid) return;
    if (!this.resourceBar?.isValid) this.resourceBar = BattleResourceBar.mount(host);
    const sortie = this.ctrl?.getSortieState?.() ?? null;
    const maxFood = services().battle?.getMaxFood?.() ?? this.currentFood;
    this.resourceBar.setSnapshot(resourceSnapshot(sortie, { cur: this.currentFood, max: Math.max(maxFood, this.currentFood) }));
  }

  /** 選中兵牌時，在資源列標出派出後會剩多少；null 取消（doc_spec_1341 §3.5） */
  private setSelectionPreview(type: TroopType | null): void {
    this.unschedule(this._clearSelectionPreview);
    const sortie = this.ctrl?.getSortieState?.() ?? null;
    if (!type || !sortie || !this.resourceBar?.isValid) {
      this.resourceBar?.setPreview(null);
      return;
    }
    const request = this.selectedMilitia ? { troopType: type, militia: true } : cardDeployRequest(sortie, type, this._selectedTallyTier());
    this.resourceBar.setPreview(checkDeploy(sortie, request).cost);
    // 點選後沒有「取消選取」的入口，數秒後自動收掉預覽線
    this.scheduleOnce(this._clearSelectionPreview, 4);
  }

  private _clearSelectionPreview = (): void => {
    this.resourceBar?.setPreview(null);
  };

  private troopName(type: string): string {
    const key = `battle.troop.${type}`;
    const text = services().i18n.t(key);
    return text === key ? this.toTroopDisplayName(type as TroopType) : text;
  }

  /** 只用在顯示：虎符部隊名（目錄裡是繁中原名）走譯文。selectedUnitName 要保留原名（出兵與取圖用原名查） */
  private tallyNameText(unitName: string | undefined): string {
    const name = unitName?.trim() ?? '';
    return name === '' ? '' : tallyUnitDisplayName(name, battleTr);
  }

  /** 點了派不出去的卡：開「缺多少、從哪扣、怎麼補」說明面板（doc_spec_1341 §5.2） */
  private openShortSheet(index: number, data: TallyCardData): void {
    const host = this.node.parent;
    const sortie = this.ctrl?.getSortieState?.() ?? null;
    if (!host?.isValid || !sortie) return;
    const type = data.unitType as TroopType;
    const ref = tallyDeployRefOf(data);
    const sf = data.militia
      ? describeDeployShortfall(sortie, { troopType: type, militia: true })
      : describeCardDeploy(sortie, type, ref ? ref.quality ?? 'R' : null);
    if (sf.kind === 'ok') return;
    if (!this.shortSheet?.isValid) this.shortSheet = DeployShortSheet.mount(host);
    const t = (k: string, ...a: string[]): string => services().i18n.t(k, ...a);
    const unit = sf.plain ? t('battle.deploy.plain.name', this.troopName(type)) : this.troopName(type);
    const help = this.ctrl?.getDeployHelpContext?.() ?? { canRetreat: false, canPromote: false };
    const suggestion = data.militia ? null : suggestLowCostDeploy(sortie, type, DEPLOY_SUGGESTION_CANDIDATES);
    const redirect = suggestion
      ? (() => {
          const cost = checkDeploy(sortie, { troopType: suggestion }).cost;
          return { troopName: this.troopName(suggestion), troopCost: cost.troopCost, foodCost: cost.foodCost };
        })()
      : null;
    const gapText = (g: { gap: number }): string => (g.gap > 0 ? t('battle.deploy.sheet.gap', String(g.gap)) : t('battle.deploy.sheet.enough'));
    const spec: DeploySheetSpec = {
      title: t(deploySheetTitleKey(sf.kind)),
      summary: t('battle.deploy.sheet.summary', unit, String(sf.troops.need), String(sf.food.need)),
      headers: { need: t('battle.deploy.sheet.head.need'), have: t('battle.deploy.sheet.head.have'), gap: t('battle.deploy.sheet.head.gap') },
      rows: [
        { name: t('battle.deploy.sheet.row.troops'), need: String(sf.troops.need), have: String(sf.troops.have), gap: gapText(sf.troops), ok: sf.troops.gap === 0 },
        { name: t('battle.deploy.sheet.row.food'), need: String(sf.food.need), have: String(sf.food.have), gap: gapText(sf.food), ok: sf.food.gap === 0 },
      ],
      source: t('battle.deploy.sheet.source'),
      how: deployHowToFix(sf, { ...help, redirect }).map((c) => t(c.key, ...c.args)),
      buttons: [],
    };
    // 改派不自動代換：只把選取改成建議兵種，仍要玩家自己拖出去（doc_spec_0377 §3.2）
    if (suggestion && redirect) {
      spec.buttons.push({
        label: t('battle.deploy.sheet.btn.redirect', redirect.troopName, String(redirect.troopCost)),
        primary: true,
        onClick: () => {
          this.selectedType = suggestion as TroopType;
          this.selectedUnitName = '';
          this.selectedTally = null;
          this.selectedMilitia = false;
          this.shortSheet?.hide();
          this.setSelectionPreview(this.selectedType);
          this.showToast(t('battle.deploy.redirected', redirect.troopName));
        },
      });
    }
    spec.buttons.push({
      label: t('battle.deploy.sheet.btn.info'),
      onClick: () => {
        this.shortSheet?.hide();
        services().event.emit(UI_EVENTS.CardSelected, { index, data });
      },
    });
    spec.buttons.push({ label: t('battle.deploy.sheet.btn.ok'), onClick: () => this.shortSheet?.hide() });
    this.shortSheet.show(spec);
  }

  /** 出陣放置模式（等玩家點綠格放武將）的常駐提示；退出模式即收掉（PROG-2-10777） */
  public setDeployModeHint(active: boolean): void {
    this.deployModeOn = active;
    if (!active) {
      this.modeHint?.hide();
      return;
    }
    const host = this.node.parent;
    if (!host?.isValid) return;
    if (!this.modeHint?.isValid) this.modeHint = DeployModeHint.mount(host);
    this.modeHint.show(services().i18n.t('battle.deploy.mode.general'));
  }

  /**
   * TigerTallyComposite 已接手卡槽主視覺，Composite 路徑下此 API 保留為相容 stub。
   */
  public setTroopSlotButtonsVisible(_visible: boolean): void {
    // noop
  }

  /** @deprecated SkillButton 已遷移至 ActionCommandComposite，此方法保留為空 stub 供舊呼叫者兼容 */
  public updateSkillStatus(_isReady: boolean): void {
    // noop — skill button is now owned by ActionCommandComposite
  }

  public selectLane(lane: number): void {
    this.selectedLane = lane;
    this.endDrag();
    this.onDeployClick();
  }

  public deploySelected(): void {
    this.onDeployClick();
  }

  /** 未指定時長時由 ToastMessage 停留 2 秒（主戰場UI §4.1，PROG-2-1894） */
  public showToast(message: string, duration?: number, options?: ToastOptions): void {
    // 常駐資源列與提示條同在頂部：提示要蓋在資源列上面，不然「軍勢不足」會被擋住
    const bar = this.resourceBar?.node;
    let anchor: Node | null = (this.toast as unknown as { node?: Node } | null)?.node ?? null;
    while (anchor && bar?.isValid && anchor.parent !== bar.parent) anchor = anchor.parent;
    if (anchor?.isValid && bar?.isValid && bar.getSiblingIndex() > anchor.getSiblingIndex()) bar.setSiblingIndex(anchor.getSiblingIndex());
    void this.toast?.show(message, duration, options);
  }

  /** 回合開始橫幅：掛在部署面板的父節點（戰場 UI 根）上，橫貫整個畫面（PROG-2-1888） */
  public showTurnBanner(text: string, color: Color, durationSec: number, layer: 'turnBanner' | 'result' = 'turnBanner'): void {
    if (!this.turnBanner || !this.turnBanner.isValid) {
      const bannerNode = this.ensureFullScreenOverlayNode('TurnBanner');
      this.turnBanner = bannerNode.getComponent(TurnBannerComposite) ?? bannerNode.addComponent(TurnBannerComposite);
    }
    this.turnBanner.node.setSiblingIndex(this.turnBanner.node.parent!.children.length - 1);
    // 橫幅與提示框都在畫面中央：橫幅期間提示先暫停，收掉後再依序播，不疊字（PROG-2-9416）。
    // 改走優先序登記簿（勝敗 ＞ 招式名 ＞ 回合 ＞ 提示，PROG-2-10331）：提示條自己訂閱，高層開播就讓路
    // 招式名橫幅（較高層）還在播：回合橫幅等它播完再出，兩條不互蓋；占用時間連等待一起算，提示條照樣讓路
    const arb = battleOverlayArbiter();
    const now = Date.now();
    const waitMs = arb.startDelayMs(layer, now);
    // 全屏劇情演出（首敗援兵、敵將遺言）還在：不排計時器，暫存到演出釋放後再播
    if (!Number.isFinite(waitMs)) { this.deferBannerUntilReleased(text, color, durationSec, layer); return; }
    // 共用節點單格排隊（BattleBannerSlot）：新橫幅取代尚未播出的舊橫幅；舊計時器 token 不符就不播，不會把舊文字蓋回去
    const slot = (this.bannerSlot ??= new BattleBannerSlot<Color>());
    const plan = slot.offer({ layer, text, color, durationSec }, now, waitMs);
    if (!plan) return; // 待播的勝敗橫幅還在，回合橫幅不播
    arb.claim(layer, now, plan.delayMs + turnBannerVisibleSeconds(durationSec) * 1000);
    const banner = this.turnBanner;
    const playPending = (): void => {
      const item = slot.take(plan.token, Date.now());
      if (!item || !banner.isValid) return;
      banner.node.setSiblingIndex(banner.node.parent!.children.length - 1);
      void banner.show(item.text, item.color, item.durationSec);
    };
    if (plan.delayMs <= 0) { playPending(); return; }
    this.scheduleOnce(() => {
      const nowFire = Date.now();
      if (arb.blockerOf(layer, nowFire) === 'result') { slot.take(plan.token, nowFire); return; } // 等待期間勝敗橫幅已出現就不再補播回合橫幅
      // 等待期間全屏演出已開始：不在演出中淡入，改暫存到演出收尾再播
      if (!Number.isFinite(arb.startDelayMs(layer, nowFire))) {
        const item = slot.take(plan.token, nowFire);
        if (item) this.deferBannerUntilReleased(item.text, item.color, item.durationSec, item.layer);
        return;
      }
      playPending();
    }, plan.delayMs / 1000);
  }

  /** 全屏演出期間暫存橫幅；登記簿釋放後若已無全屏占用才重播（演出被異常中斷時 arbiter 會照常釋放） */
  private deferBannerUntilReleased(text: string, color: Color, durationSec: number, layer: 'turnBanner' | 'result'): void {
    // 勝敗優先：暫存的是勝敗橫幅時，後到的回合橫幅不取代它（與 BattleBannerSlot 同一規則）
    if (isBannerBlockedBy(this.deferredBanner?.layer ?? null, layer)) return;
    this.deferredBanner = { text, color, durationSec, layer };
    if (this.unsubDeferredBanner) return;
    const arb = battleOverlayArbiter();
    this.unsubDeferredBanner = arb.subscribeRelease(() => {
      const d = this.deferredBanner;
      if (d && !Number.isFinite(arb.blockedUntilMs(d.layer, Date.now()))) return; // 仍有全屏演出，繼續等
      if (d?.layer === 'turnBanner') { this.flushTurnBannerAfterHandover(); return; }
      this.flushDeferredBanner();
    });
  }

  /**
   * 回合橫幅在全屏演出釋放後先留一小段交接時間：首敗援兵結束後，敵將遺言還要等資料載入才 claim，
   * 這段空檔若直接重播會淡入一下；交接期間若又開了全屏演出，這條回合橫幅已過時，作廢不補播。
   */
  private flushTurnBannerAfterHandover(): void {
    this.unsubDeferredBanner?.();
    this.unsubDeferredBanner = null;
    this.unsubHandoverClaim?.();
    let superseded = false;
    this.unsubHandoverClaim = battleOverlayArbiter().subscribe((e) => { if (e.layer === FULLSCREEN_STORY_LAYER) superseded = true; });
    this.scheduleOnce(() => {
      this.unsubHandoverClaim?.();
      this.unsubHandoverClaim = null;
      if (superseded && this.deferredBanner?.layer === 'turnBanner') this.deferredBanner = null;
      this.flushDeferredBanner();
    }, this.turnBannerHandoverSec);
  }

  private flushDeferredBanner(): void {
    this.unsubDeferredBanner?.();
    this.unsubDeferredBanner = null;
    const d = this.deferredBanner;
    this.deferredBanner = null;
    if (d) this.showTurnBanner(d.text, d.color, d.durationSec, d.layer);
  }

  /** 敵方回合「敵軍行動中…」細帶：與回合橫幅同樣掛在戰場 UI 根上（PROG-2-1891） */
  public setEnemyThinkingVisible(visible: boolean): void {
    if (!this.enemyThinking || !this.enemyThinking.isValid) {
      if (!visible) return;
      const thinkingNode = this.ensureFullScreenOverlayNode('EnemyThinking');
      this.enemyThinking = thinkingNode.getComponent(EnemyThinkingComposite) ?? thinkingNode.addComponent(EnemyThinkingComposite);
    }
    void this.enemyThinking.setVisible(visible);
  }

  /** 我方全滅的規劃階段：常駐「請先部署」提示，靠近兵種卡（PROG-2-10812）；第一次顯示才建節點，之後重用 */
  public setNeedDeployHintVisible(visible: boolean): void {
    if (!this.needDeployHint || !this.needDeployHint.isValid) {
      if (!visible) return;
      const hintNode = this.ensureFullScreenOverlayNode('NeedDeployHint');
      this.needDeployHint = hintNode.getComponent(NeedDeployHintComposite) ?? hintNode.addComponent(NeedDeployHintComposite);
    }
    void this.needDeployHint.setVisible(visible);
  }

  /** 在部署面板的父節點（戰場 UI 根）上取得或建立一個全畫面疊加層節點 */
  private ensureFullScreenOverlayNode(name: string): Node {
    const host = this.node.parent ?? this.node;
    const overlayNode = host.getChildByName(name) ?? new Node(name);
    overlayNode.layer = this.node.layer;
    if (!overlayNode.parent) overlayNode.parent = host;
    const ut = overlayNode.getComponent(UITransform) ?? overlayNode.addComponent(UITransform);
    ut.setContentSize(1920, 1080);
    const widget = overlayNode.getComponent(Widget) ?? overlayNode.addComponent(Widget);
    widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
    widget.top = widget.bottom = widget.left = widget.right = 0;
    return overlayNode;
  }

  public async mount(): Promise<void> {
    if (this.isMounted) return;
    emitDeployDragDebug('DeployComposite', 'mount-start', { node: this.node.name });
    const legacyChildren = [...this.node.children];
    await super.mount('deploy-panel-screen');
    for (const child of legacyChildren) {
      if (child?.isValid && child.parent === this.node) {
        child.destroy();
      }
    }
    this.isMounted = true;
    input.on(Input.EventType.TOUCH_MOVE, this.onGlobalTouchMove, this);
    input.on(Input.EventType.TOUCH_END, this.onGlobalTouchEnd, this);
    input.on(Input.EventType.TOUCH_CANCEL, this.onGlobalTouchEnd, this);
    input.on(Input.EventType.MOUSE_UP, this.onGlobalMouseUp, this);
    emitDeployDragDebug('DeployComposite', 'mount-complete', {
      legacyFallback: false,
    });
  }

  protected onDestroy(): void {
    emitDeployDragDebug('DeployComposite', 'on-destroy');
    this.unsubDeferredBanner?.();
    this.unsubDeferredBanner = null;
    this.unsubHandoverClaim?.();
    this.unsubHandoverClaim = null;
    this.deferredBanner = null;
    if (this.ghostNode?.isValid) { Tween.stopAllByTarget(this.ghostNode); this.ghostNode.destroy(); }
    this.ghostNode = null;
    input.off(Input.EventType.TOUCH_MOVE, this.onGlobalTouchMove, this);
    input.off(Input.EventType.TOUCH_END, this.onGlobalTouchEnd, this);
    input.off(Input.EventType.TOUCH_CANCEL, this.onGlobalTouchEnd, this);
    input.off(Input.EventType.MOUSE_UP, this.onGlobalMouseUp, this);
    this._cardSelectedUnsub?.();
    this._cardSelectedUnsub = null;
    this._cardDragUnsub?.();
    this._cardDragUnsub = null;
    this._cardShortUnsub?.();
    this._cardShortUnsub = null;
    this.endDrag();
    this.unmount();
  }

  protected override _onAfterBuildReady(binder: UITemplateBinder): void {
    tapGuard.markRapid(this.node); // battle unit placement stays unthrottled
    emitDeployDragDebug('DeployComposite', 'on-after-build-ready');
    const toastNode = binder.getNode('toastContainer') ?? this.node.getChildByName('Toast');
    if (toastNode) {
      this.toast = ((
        toastNode.getComponent('ToastMessageComposite')
        ?? toastNode.getComponent('ToastMessage')
        ?? toastNode.addComponent('ToastMessageComposite')
      ) as unknown) as ToastMessageLike | null;
    }

    // [UCUF Wave 2] 兵種選擇已委由 TigerTallyComposite / CardSelected 事件驅動
    this._cardSelectedUnsub?.();
    this._cardSelectedUnsub = services().event.on(
      UI_EVENTS.CardSelected,
      (payload: { index: number; data: TallyCardData }) => {
        emitDeployDragDebug('DeployComposite', 'event-card-selected', {
          index: payload.index,
          unitType: payload.data.unitType,
        });
        this.selectedType = payload.data.unitType as TroopType;
        this.selectedUnitName = payload.data.unitName?.trim() || this.toTroopDisplayName(this.selectedType);
        this.selectedTally = tallyDeployRefOf(payload.data);
        this.selectedMilitia = payload.data.militia === true;
        this.shortSheet?.hide();
        this.setSelectionPreview(this.selectedType);
        // 單擊只選卡不派出：一般部署時再提示一次「按住拖到綠格」（PROG-2-10777）
        // 首戰可以點綠格直接派兵（NewbieTapDeploy），這句會和教學打架，不顯示
        if (!this.deployModeOn && services().session.firstBattleCleared) this.showToast(services().i18n.t('battle.deploy.tapHint'), 2.5);
      },
    );

    // 派不出去的卡被點了：開說明面板，而不是兵種資訊
    this._cardShortUnsub?.();
    this._cardShortUnsub = services().event.on(
      UI_EVENTS.CardShortTapped,
      (payload: { index: number; data: TallyCardData }) => this.openShortSheet(payload.index, payload.data),
    );

    // [UCUF Wave 2] 接收 TigerTallyComposite 的 CardDragStart → 啟動 ghost drag
    this._cardDragUnsub?.();
    this._cardDragUnsub = services().event.on(
      UI_EVENTS.CardDragStart,
      (payload: { ev: import('cc').EventTouch; data: TallyCardData }) => {
        emitDeployDragDebug('DeployComposite', 'event-card-drag-start', {
          unitType: payload.data.unitType,
          dragState: this._dragState,
        });
        this.selectedType = payload.data.unitType as TroopType;
        this.selectedUnitName = payload.data.unitName?.trim() || this.toTroopDisplayName(this.selectedType);
        this.selectedTally = tallyDeployRefOf(payload.data);
        this.selectedMilitia = payload.data.militia === true;
        this.setSelectionPreview(this.selectedType);
        // 本回合已達部署上限就不開始拖曳，直接提示（與 tryDeployTroop 的 limit 同一判斷）
        if (this.ctrl?.getPlayerDeployProgress?.().reached) {
          this.showToast(DEPLOY_LIMIT_TOAST);
          return;
        }
        this.beginDrag(payload.ev, this.selectedType);
      },
    );

    this.refreshResources();
  }

  private beginDrag(ev: EventTouch, type: TroopType): void {
    if (this._dragState !== DeployDragState.Idle) this.endDrag();
    this._dragState = DeployDragState.Dragging;
    emitDeployDragDebug('DeployComposite', 'begin-drag', { type, state: this._dragState });

    const canvas = this.node.parent;
    if (!canvas) return;

    // 拖曳殘影全場只建一個、重用（PROG-2-10881）：已建過就只換名字與顯示，結束時隱藏不銷毀
    if (!this.ghostNode?.isValid) {
      const ghost = new Node('DragGhost');
      ghost.layer = this.node.layer;
      canvas.addChild(ghost);

      ghost.addComponent(UITransform).setContentSize(120, 60);

      const graphics = ghost.addComponent(Graphics);
      graphics.fillColor = new Color(255, 220, 80, 210);
      graphics.roundRect(-60, -30, 120, 60, 8);
      graphics.fill();

      ghost.addComponent(UIOpacity).opacity = 200;

      const labelNode = new Node('GhostLabel');
      labelNode.layer = this.node.layer;
      ghost.addChild(labelNode);
      labelNode.addComponent(UITransform).setContentSize(120, 60);
      const label = labelNode.addComponent(Label);
      label.fontSize = 24;
      label.lineHeight = 28;
      label.color = new Color(20, 20, 20, 255);
      this.ghostNode = ghost;
    }
    const ghostLabel = this.ghostNode.getChildByName('GhostLabel')?.getComponent(Label);
    if (ghostLabel) ghostLabel.string = this._deploysPlain()
      ? services().i18n.t('battle.deploy.plain.name', this.troopName(type))
      : this.tallyNameText(this.selectedUnitName) || this.toTroopDisplayName(type);
    this.ghostNode.setSiblingIndex(canvas.children.length - 1);
    this.ghostNode.active = true;
    Tween.stopAllByTarget(this.ghostNode);

    this.moveGhostToTouch(ev);
    this._dragOrigin = this.ghostNode.position.clone();
    this._watchDragSourceRelease(ev);
  }

  /**
   * 卡片節點吃掉觸控後，全域 input 收不到移動與放開，殘影會停在卡片上。
   * 這裡直接聽來源卡片：移動＝殘影跟手；放在卡上＝取消拖曳（不跳提示）；滑出卡片外放開＝走原本的落點判定。
   */
  private _watchDragSourceRelease(ev: EventTouch): void {
    const source = ev.target as Node | null;
    if (!source?.isValid) return;
    source.off(Node.EventType.TOUCH_END, this._onDragSourceTouchEnd, this);
    source.off(Node.EventType.TOUCH_CANCEL, this.onGlobalTouchEnd, this);
    source.once(Node.EventType.TOUCH_END, this._onDragSourceTouchEnd, this);
    source.once(Node.EventType.TOUCH_CANCEL, this.onGlobalTouchEnd, this);
    this._unwatchDragMove();
    this.dragSource = source;
    source.on(Node.EventType.TOUCH_MOVE, this.onGlobalTouchMove, this);
  }

  private _unwatchDragMove(): void {
    if (this.dragSource?.isValid) this.dragSource.off(Node.EventType.TOUCH_MOVE, this.onGlobalTouchMove, this);
    this.dragSource = null;
  }

  private _onDragSourceTouchEnd(): void {
    if (this._dragState !== DeployDragState.Dragging) return;
    emitDeployDragDebug('DeployComposite', 'drag-released-on-source');
    this.endDrag();
  }

  private moveGhostToTouch(ev: EventTouch): void {
    if (!this.ghostNode?.isValid) return;
    const canvas = this.node.parent;
    const canvasTf = canvas?.getComponent(UITransform);
    if (!canvasTf) return;
    const loc = ev.getUILocation();
    // 殘影浮在手指上方（PROG-2-11190），不蓋住手指底下的格子與路籤
    const ghostH = (this.ghostNode.getComponent(UITransform)?.height ?? 0) * Math.abs(this.ghostNode.scale.y);
    // 再往上移一格高（畫面只換位置，落點判定仍用手指座標），避免殘影的兵種名壓到格子上的剋敵小牌
    const liftY = deployGhostLiftY(ghostH) + ghostH * DEPLOY_GHOST_EXTRA_LIFT_RATIO;
    // 夾在畫面上緣內，直拿橫拿都不超出
    const maxY = canvasTf.height * 0.5 - ghostH * 0.5;
    const y = Math.min(loc.y - canvasTf.height * 0.5 + liftY, maxY);
    this.ghostNode.setPosition(new Vec3(loc.x - canvasTf.width * 0.5, y, 0));
  }

  /** 放到不能放的格：殘影彈回起手處再收起（只是回饋，不改能放的規則） */
  private _bounceGhostBack(): void {
    const ghost = this.ghostNode;
    const origin = this._dragOrigin;
    if (!ghost?.isValid || !origin) return;
    ghost.active = true;
    tween(ghost).to(DEPLOY_BOUNCE_SEC, { position: origin }, { easing: 'backOut' }).call(() => { ghost.active = false; }).start();
  }

  /** 畫面轉向時取消手上的兵卡，不部署 */
  public cancelDrag(): void { this.endDrag(); }

  private endDrag(): void {
    if (this._dragState === DeployDragState.Idle) return;
    emitDeployDragDebug('DeployComposite', 'end-drag', {
      state: this._dragState,
      hadGhost: !!this.ghostNode,
    });
    this._dragState = DeployDragState.Idle;
    this._unwatchDragMove();
    this.resourceBar?.setPreview(null);
    if (this.ghostNode?.isValid) this.ghostNode.active = false;
    this.dragHoverCallback?.(null);
  }

  private onGlobalTouchMove(ev: EventTouch): void {
    if (this._dragState === DeployDragState.Dragging) {
      this.moveGhostToTouch(ev);
      const hover = ev.getLocation();
      this.dragHoverCallback?.({ x: hover.x, y: hover.y });
      if (UCUFLogger.getLevel() <= LogLevel.DEBUG) {
        const now = Date.now();
        if (shouldLogDeployDragMove(now, this._lastDragMoveLogAt, 120)) {
          this._lastDragMoveLogAt = now;
          const loc = ev.getLocation();
          emitDeployDragDebug('DeployComposite', 'touch-move', { x: loc.x, y: loc.y });
        }
      }
    }
  }

  private onGlobalTouchEnd(ev: EventTouch): void {
    if (this._dragState === DeployDragState.Idle) return;
    const loc = ev.getLocation();
    emitDeployDragDebug('DeployComposite', 'touch-end', { x: loc.x, y: loc.y, state: this._dragState });
    this.processDragEnd(loc.x, loc.y);
  }

  private onGlobalMouseUp(ev: EventMouse): void {
    if (this._dragState === DeployDragState.Idle) return;
    const loc = ev.getLocation();
    emitDeployDragDebug('DeployComposite', 'mouse-up', { x: loc.x, y: loc.y, state: this._dragState });
    this.processDragEnd(loc.x, loc.y);
  }

  private processDragEnd(screenX: number, screenY: number): void {
    this._dragState = DeployDragState.Validating;
    emitDeployDragDebug('DeployComposite', 'process-drag-end', {
      x: screenX,
      y: screenY,
      hasCallback: !!this.dragDropCallback,
    });
    this.dragDropCallback?.(screenX, screenY);
    emitDeployDragDebug('DeployComposite', 'process-drag-end-after-callback', {
      state: this._dragState,
    });
    if (this._dragState === DeployDragState.Validating) {
      this._dragState = DeployDragState.Cancelled;
      emitDeployDragDebug('DeployComposite', 'process-drag-end-cancelled', {
        x: screenX,
        y: screenY,
      });
      this.showToast(battleTr('battle.toast.deploy_back_row_only', '只能放在底線'));
      this.endDrag();
      this._bounceGhostBack();
    }
  }

  private _selectedTallyTier(): string | null {
    return this.selectedTally ? this.selectedTally.quality ?? 'R' : null;
  }

  /** 軍勢不夠扣虎符價、這次改派普通兵（與卡面「普通兵」標示同一判斷） */
  private _deploysPlain(): boolean {
    const sortie = this.ctrl?.getSortieState?.() ?? null;
    const tier = this._selectedTallyTier();
    return !!sortie && !!tier && !!describeCardDeploy(sortie, this.selectedType, tier).plain;
  }

  /** 選到虎符時才帶入 tally 參數（TRP-13）；一般兵種與改派普通兵回傳 undefined */
  private _tallyOptions(): { tally: TallyDeployRef } | { militia: true } | undefined {
    if (this.selectedMilitia) return { militia: true };
    return this.selectedTally && !this._deploysPlain() ? { tally: this.selectedTally } : undefined;
  }

  private onDeployClick(): void {
    if (!this.ctrl) {
      emitDeployDragDebug('DeployComposite', 'deploy-click-without-controller', {
        type: this.selectedType,
        lane: this.selectedLane,
      });
      return;
    }
    // 改派普通兵不沿用虎符部隊名
    const unitName = this._deploysPlain() ? undefined : this.selectedUnitName || undefined;
    let outcome = this.ctrl.tryDeployTroop(this.selectedType, this.selectedLane, unitName, this._tallyOptions());
    emitDeployDragDebug('DeployComposite', 'deploy-click-result', {
      ok: outcome.ok,
      reason: outcome.reason,
      type: this.selectedType,
      lane: this.selectedLane,
    });
    if (!outcome.ok) {
      const step = nextRedirectStep(this.redirectPrompt, { troopType: this.selectedType, lane: this.selectedLane }, outcome.suggestion ?? null);
      this.redirectPrompt = step.prompt;
      if (step.action === 'arm' && step.troopType) {
        this.showToast(`${this.getDeployFailMessage(outcome.reason, this.selectedType)}\n${deploySuggestionCopy(this.toTroopDisplayName(step.troopType as TroopType))}，再點一次確認改派`);
        return;
      }
      if (step.action === 'confirm' && step.troopType) {
        outcome = this.ctrl.tryDeployTroop(step.troopType as TroopType, this.selectedLane);
      }
    }
    if (outcome.ok) {
      this.redirectPrompt = null;
      this.endDrag();
      this.node.emit('playerDeployed');
      return;
    }
    this.showToast(this.getDeployFailMessage(outcome.reason, this.selectedType));
  }

  private toTroopDisplayName(type: TroopType): string {
    const map: Partial<Record<TroopType, string>> = {
      [TroopType.Cavalry]: '騎兵',
      [TroopType.Infantry]: '步兵',
      [TroopType.Shield]: '盾兵',
      [TroopType.Archer]: '弓兵',
      [TroopType.Pikeman]: '槍兵',
    };
    return map[type] ?? String(type);
  }

  private getDeployFailMessage(reason?: string, type?: TroopType): string {
    const t = (k: string, ...a: string[]): string => services().i18n.t(k, ...a);
    if (reason === 'battle-locked') return '目前流程鎖定，暫時無法部署';
    if (reason === 'limit') return DEPLOY_LIMIT_TOAST;
    if (reason === 'occupied') return '目標格已有單位，請改放其他格子';
    if (reason === 'order-refused') return '⚠ 主將忠誠不足，本回合拒絕執行命令';
    // 兵／糧／場上已滿：有出征帳本就直接講缺多少（doc_spec_1341 §5.1）；沒有帳本才退回簡短句
    const sortie = type ? this.ctrl?.getSortieState?.() ?? null : null;
    if (sortie && type && (reason === 'troops-short' || reason === 'field-limit' || reason === 'food-short' || reason === undefined)) {
      const tier = type === this.selectedType ? this._selectedTallyTier() : null;
      const shortfall = this.selectedMilitia && type === this.selectedType
        ? describeDeployShortfall(sortie, { troopType: type, militia: true })
        : describeCardDeploy(sortie, type, tier);
      const call = deployShortToast(shortfall, this.troopName(type));
      if (call) return t(call.key, ...call.args);
    }
    if (reason === 'troops-short') return t('battle.deploy.sheet.title.troops');
    if (reason === 'field-limit') return t('battle.deploy.toast.field');
    return foodShortMessage(this.currentFood);
  }
}
