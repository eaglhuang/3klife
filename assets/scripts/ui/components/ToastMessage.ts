// @spec-source → 見 docs/cross-reference-index.md
import { _decorator, Button, Color, input, Input, Label, Node, Tween, tween, UITransform, UIOpacity, Vec3, Widget } from "cc";
import { TOAST_FADE_SEC, TOAST_RISE_PX, toastHoldSec } from '../../core/systems/ToastMotion';
import { TOAST_PLACEMENT, ToastLevel, canDismissImportant, importantHoldSec, isAcademyMobileToastOn, TOAST_KEEP_CLEAR, ToastObstacle, toastBelowBoard, toastBelowHeader, toastClauseBreak, fitToastLines, TOAST_MAX_LINES, toastLevelOf, toastOffsetFromCenter } from '../../core/systems/ToastPlacement';
import { services } from "../../core/managers/ServiceLoader";
import { UIPreviewBuilder } from "../core/UIPreviewBuilder";
import { SolidBackground } from './SolidBackground';
import { mergeHeldToasts, ToastQueue } from '../core/ToastQueue';
import { balancedLines } from '../core/OnboardingCardLogic';
import { currentScreenCssScale } from '../core/ReadableText';
import { topScreenMaterial } from '../core/MaterialPlateLogic';
import { isLobbyPanelNode } from '../core/FullscreenPageGate';
import { MaterialPlate } from './MaterialPlate';

const { ccclass } = _decorator;

export interface ToastOptions {
  color?: Color;
  duration?: number;
  /** 可選識別鍵；搭配 HIDE_TOAST(key) 可只收起指定 toast */
  key?: string;
  /** true 時顯示全螢幕半透明擋板 + 置中文字，需配合 HIDE_TOAST 事件收起 */
  blocking?: boolean;
  /** 提示等級：normal＝畫面中上方；important＝全螢幕暗幕＋置中，點擊或時間到消失（PROG-2-10311） */
  level?: ToastLevel;
  /** 戰場提示層級（battle-overlay-priority.json）；大廳版不用，只是讓兩版共用同一型別（PROG-2-10331） */
  layer?: string;
  /** 'center'＝畫面中央（棋盤與底排之間）、底色不透明、不上浮，避開頂部資源列與 HUD；預設 'top' */
  placement?: 'top' | 'center';
  /** 短暫狀態提示（戰場版立刻取代目前一句、不補播；大廳版忽略，PROG-2-10557） */
  transient?: boolean;
  /** 不因高層橫幅過期丟棄：被橫幅壓下後，超過排隊過期秒數仍會保留到能播（首戰撤退／2 倍速提示用，PROG-2-11308） */
  surviveOverlay?: boolean;
  /** 大廳要聞（換季、年紀、生死…）：玩家在學府／培育／大街時先收著，回大廳依序出，不丟 */
  lobby?: boolean;
}

const TOAST_FONT_CSS = 16;
const TOAST_FONT_MIN_CSS = 14;
/** 窄版提示條離兩側任務列各留多少（含底板外框） */
const TOAST_WIDTH_CSS = 340;
const TOAST_PAD = 40;
/** 學府手機版快訊：字級下限 22（CSS px，等同 720 寬設計下的 22）、最多兩行、內距 16 CSS px */
const ACADEMY_TOAST_FONT_CSS = 22;
const ACADEMY_TOAST_MAX_LINES = 2;
const ACADEMY_TOAST_PAD_CSS = 16;
const TOAST_BOARD_GAP = 20;

function findShown(node: Node, name: string): Node | null {
  if (!node.active) return null;
  if (node.name === name) return node;
  for (const child of node.children) {
    const hit = findShown(child, name);
    if (hit) return hit;
  }
  return null;
}

/** 不在大廳名單內、但會蓋住畫面的視窗 */
const POPUP_NAME = /(Popup|Overlay|Modal|Dialog)$/;
/** 安全區與找空白的範圍（css px） */
const PAGE_TOP_CSS = { portrait: 47, landscape: 6 } as const;
const PAGE_GAP_CSS = 10;
const PAGE_CHECK_SEC = 0.25;
const PAGE_MOVE_MIN = 12;

interface QueuedToast {
  message: string;
  duration?: number;
  options?: ToastOptions;
  keep?: boolean;
}

/** 收著的大廳要聞；放在模組層，大廳場景換掉也不會丟 */
let lobbyBacklog: QueuedToast[] = [];

@ccclass("ToastMessage")
export class ToastMessage extends UIPreviewBuilder {
  
  private get _specLoader() { return services().specLoader; }
  private hideTween: Tween<UIOpacity> | null = null;
  /** 上浮消失的位移 tween 與 ToastRoot 原位（主戰場UI §4.1，PROG-2-1894） */
  private riseTween: Tween<Node> | null = null;
  private _rootBasePos: Vec3 | null = null;
  private _spot: { level: ToastLevel; center: boolean } = { level: 'normal', center: false };
  /** 提示目前避開的整頁或視窗；null＝沒有 */
  private _pinnedTo: Node | null = null;
  /** 停留結束、開始淡出後就不再挪 */
  private _followUntilMs = 0;
  /** 目前排版用的大廳中間寬度；0 是一般寬度 */
  /** 重要提示的全螢幕暗幕（點擊可提前收掉）；第一次用到才建立，之後重用 */
  private _dim: Node | null = null;
  /** 每個底色元件原本的透明度（中央提示會暫時改成不透明，之後要還原） */
  private _bgOriginalAlpha = new WeakMap<SolidBackground, number>();
  private _dimTween: Tween<UIOpacity> | null = null;
  private _importantShownAtMs = 0;
  private _importantActive = false;
  private _dismissBound = false;
  /** Sizes from the layout file, restored for the academy phone page */
  private _specSize: { width: number; height: number; textWidth: number; textHeight: number; font: number; lineHeight: number } | null = null;
  private _isBuilt = false;
  private _blockingOverlay: Node | null = null;
  private _activeToastKey: string | null = null;
  private _queue = new ToastQueue<QueuedToast>();
  /** 全螢幕典禮（年末頒獎）期間暫停顯示：提示先存著，典禮收掉後依序播，免得蓋住典禮（PROG-2-10153） */
  private _suppressed = false;
  private _suppressedHeld: QueuedToast[] = [];

  private _lobbyHeld = false;

  /** 玩家在子頁時收起大廳要聞；子頁自己的提示照常出 */
  public setLobbyHeld(on: boolean): void {
    this._lobbyHeld = on;
    if (!on) {
      this._flushLobbyBacklog();
      return;
    }
    const { taken, current } = this._queue.take((toast) => !!toast.keep);
    const fromSuppressed = this._suppressedHeld.filter((toast) => toast.keep);
    this._suppressedHeld = this._suppressedHeld.filter((toast) => !toast.keep);
    lobbyBacklog.push(...taken, ...fromSuppressed);
    if (!current) return;
    if (this.hideTween) { this.hideTween.stop(); this.hideTween = null; }
    this._stopRise();
    this._hideDim();
    const next = this._queue.next(Date.now() / 1000);
    if (next) void this._present(next);
    else this.node.active = false;
  }

  private _flushLobbyBacklog(): void {
    const held = lobbyBacklog;
    lobbyBacklog = [];
    for (const toast of held) void this.show(toast.message, toast.duration, toast.options);
  }

  /** 開始／結束暫停；開始時正在顯示的與排隊的先收起並存下，結束時依序補播 */
  public setSuppressed(on: boolean): void {
    if (on === this._suppressed) return;
    this._suppressed = on;
    if (on) {
      this._suppressedHeld = mergeHeldToasts(this._queue.drain(), this._suppressedHeld);
      if (this.hideTween) { this.hideTween.stop(); this.hideTween = null; }
      this._stopRise();
      this._hideDim();
      this.node.active = false;
      return;
    }
    const held = this._suppressedHeld;
    this._suppressedHeld = [];
    for (const toast of held) void this.show(toast.message, toast.duration, toast.options);
  }

  /** 建立（或複用）全螢幕排序擋板 */
  private _ensureBlockingOverlay(): Node {
    if (this._blockingOverlay) return this._blockingOverlay;

    const overlay = new Node('BlockingOverlay');
    overlay.layer = this.node.layer;
    // 全螢幕半透明深色底
    overlay.addComponent(UITransform).setContentSize(1920, 1080);
    overlay.addComponent(SolidBackground).color = new Color(18, 14, 10, 210);
    const w = overlay.addComponent(Widget);
    w.isAlignTop = true;    w.top    = 0;
    w.isAlignBottom = true; w.bottom = 0;
    w.isAlignLeft = true;   w.left   = 0;
    w.isAlignRight = true;  w.right  = 0;

    // 置中提示文字
    const lblNode = new Node('BlockingLabel');
    lblNode.layer = this.node.layer;
    lblNode.addComponent(UITransform).setContentSize(400, 60);
    const lbl = lblNode.addComponent(Label);
    lbl.string = '【 排序中 】';
    lbl.fontSize = 28;
    lbl.color = new Color(255, 220, 80, 255);
    lbl.lineHeight = 40;
    lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
    lbl.verticalAlign   = Label.VerticalAlign.CENTER;
    const lw = lblNode.addComponent(Widget);
    lw.isAlignHorizontalCenter = true; lw.horizontalCenter = 0;
    lw.isAlignVerticalCenter   = true; lw.verticalCenter   = 0;
    lblNode.parent = overlay;

    overlay.active = false;
    this._blockingOverlay = overlay;
    overlay.parent = this.node;  // 掛在 this.node（全螢幕 ToastContainer）下
    return overlay;
  }

  /** 立即收起 toast（含擋板）；由 HIDE_TOAST 事件觸發 */
  public hide(key?: string): void {
    if (key && this._activeToastKey && key !== this._activeToastKey) return;
    if (this._blockingOverlay) this._blockingOverlay.active = false;
    if (this.hideTween) { this.hideTween.stop(); this.hideTween = null; }
    this._stopRise();
    this._hideDim();
    // 指名收某一句時，排隊中的大廳要聞不跟著丟
    const kept = this._queue.drain().slice(1).filter((toast) => toast.keep);
    // 不指定鍵＝全部收掉：暫停中扣著的也丟掉（大廳要聞除外）
    if (!key) this._suppressedHeld = this._suppressedHeld.filter((toast) => toast.keep);
    this._activeToastKey = null;
    this.node.active = false;
    for (const toast of kept) void this.show(toast.message, toast.duration, toast.options);
  }

  onDestroy(): void {
    this._bindDismissInput(false);
  }

  start(): void {
    this.node.active = false;
    // 監聽全域事件以便讓 SyncManager 等非 UI 腳本可以發送提示
    services().event.onBind('SHOW_TOAST', (payload: { message: string, duration?: number, blocking?: boolean, key?: string, level?: ToastLevel, lobby?: boolean }) => {
      void this.show(payload.message, payload.duration, { blocking: payload.blocking, key: payload.key, level: toastLevelOf(payload.level), lobby: payload.lobby });
    }, this);
    services().event.onBind('TOAST_HOLD_LOBBY', (payload: { on: boolean }) => this.setLobbyHeld(!!payload?.on), this);
    services().event.onBind('TOAST_SUPPRESS', (payload: { on: boolean }) => this.setSuppressed(!!payload?.on), this);
    services().event.onBind('HIDE_TOAST', (payload?: { key?: string }) => this.hide(payload?.key), this);
    // 上一個大廳場景收著沒播完的
    this._flushLobbyBacklog();
  }

  public async show(message: string, duration?: number, options?: ToastOptions): Promise<void> {
    // 學府手機版：沒有內容就整條不畫
    if (!options?.blocking && isAcademyMobileToastOn() && !message.trim()) return;
    // blocking 模式：顯示全螢幕擋板 + 置中文字，跳過一般 toast 流程
    if (options?.blocking) {
      this._activeToastKey = options.key ?? null;
      this.node.active = true;
      this._ensureBlockingOverlay().active = true;
      return;
    }

    // 連發時排隊，避免後一句蓋掉玩家還沒讀的前一句
    const toast: QueuedToast = { message, duration, options, keep: options?.lobby === true };
    if (toast.keep && this._lobbyHeld) {
      lobbyBacklog.push(toast);
      return;
    }
    if (this._suppressed) {
      this._suppressedHeld = mergeHeldToasts(this._suppressedHeld, [toast]);
      return;
    }
    if (this._queue.offer(toast, Date.now() / 1000)) await this._present(toast);
  }

  private async _present({ message, duration, options }: QueuedToast): Promise<void> {
    this._activeToastKey = options?.key ?? null;

    if (!this._isBuilt) {
        // 1. 動態載入三層結構契約與 Design Tokens v2.2
        const layout = await this._specLoader.loadLayout('toast-message-main');
        const skin = await this._specLoader.loadSkin('toast-message-default');
        const i18n = await this._specLoader.loadI18n(services().i18n.currentLocale);
        const tokens = await this._specLoader.loadDesignTokens();
        
        // 2. 透過 UI 建構引擎產生節點樹
        await this.buildScreen(layout, skin, i18n, tokens);
        if (!this.isValid) return;
        this._isBuilt = true;
    }

    this.node.active = true;
    // 之後才掛上的全螢幕面板會排在容器上面，顯示時移回最上層
    if (this.node.parent) this.node.setSiblingIndex(this.node.parent.children.length - 1);

    const rootNode = this.node.getChildByName('ToastRoot');
    if (!rootNode) return;

    const important = options?.level === 'important';
    const center = !important && options?.placement === 'center';
    this._spot = { level: important ? 'important' : 'normal', center };
    this._fitMessage(rootNode, message);

    // The bar wears the material of whatever screen is on top right now.
    const material = topScreenMaterial(this.node.parent, this.node);
    if (material) MaterialPlate.attach(rootNode, { material, kind: 'plate' });

    // 3. 更新動態文字內容
    const lblNode = rootNode.getChildByName('Message');
    if (lblNode) {
        const lbl = lblNode.getComponent(Label);
        if (lbl) {
            if (options?.color) lbl.color = options.color;
        }
    }

    // 4. 動態顯示與自動隱藏 (取代舊版的 node-level tween)
    const opacity = rootNode.getComponent(UIOpacity) ?? rootNode.addComponent(UIOpacity);
    opacity.opacity = 255; // 每次顯示直接重設為不透明，避免快速點擊產生的閃爍

    if (this.hideTween) {
      this.hideTween.stop();
      this.hideTween = null;
    }

    // 先放好位置與等級外觀；重要提示蓋暗幕、置中放大，一般提示在畫面中上方
    this._stopRise();
    if (!this._rootBasePos) this._rootBasePos = rootNode.position.clone();
    this._placeRoot(rootNode, this._spot.level, center);
    this.unschedule(this._followPage);
    this.schedule(this._followPage, PAGE_CHECK_SEC);
    this._setPanelOpaque(rootNode, center);
    const hold = important ? importantHoldSec(duration) : toastHoldSec(duration);
    this._followUntilMs = Date.now() + hold * 1000;
    if (important) this._showDim(rootNode);
    else this._hideDim();

    // 一般提示：停留後同時淡出並上浮（§4.1）；重要提示只淡出，不上浮；中央提示也不上浮（避免飄進資源列）；整頁開著也不上浮（避免飄到標題上）
    if (!important && !center && !this._pinnedTo) {
      this.riseTween = tween(rootNode)
        .delay(hold)
        .by(TOAST_FADE_SEC, { position: new Vec3(0, TOAST_RISE_PX, 0) })
        .start();
    }

    this.hideTween = tween(opacity)
      .delay(hold)
      .to(TOAST_FADE_SEC, { opacity: 0 })
      .call(() => this._advance())
      .start();
  }

  /** 這句播完：播下一句，沒有就收起整個容器 */
  private _advance(): void {
    this.hideTween = null;
    const next = this._queue.next(Date.now() / 1000);
    if (next) {
      void this._present(next);
      return;
    }
    this._hideDim();
    this._activeToastKey = null;
    this.node.active = false;
  }

  /** 提示還在時開了或關了整頁：位置跟著換 */
  private readonly _followPage = (): void => {
    const root = this.node.getChildByName('ToastRoot');
    if (!root || !this._rootBasePos || Date.now() >= this._followUntilMs) return;
    const before = this._rootBasePos;
    this._placeRoot(root, this._spot.level, this._spot.center);
    // 整頁關掉後目標條會晚一點才回來，所以每次都重算；差一點點就不動，免得抖
    if (Math.abs(before.x - this._rootBasePos.x) + Math.abs(before.y - this._rootBasePos.y) < PAGE_MOVE_MIN) {
      this._rootBasePos = before;
      root.setPosition(before);
    }
  };

  /** 蓋在最上面的整頁或視窗 */
  private _topPage(): Node | null {
    const siblings = this.node.parent?.children ?? [];
    for (let i = siblings.length - 1; i >= 0; i--) {
      const node = siblings[i];
      if (node !== this.node && node.activeInHierarchy && (isLobbyPanelNode(node.name) || POPUP_NAME.test(node.name))) return node;
    }
    return null;
  }

  /** 整頁開著時：頁首列下方的空白處；沒開或讀不到內容回傳 null */
  private _belowPageHeader(root: Node, scale: number): { x: number; y: number } | null {
    const page = this._topPage();
    this._pinnedTo = null;
    const own = this.node.getComponent(UITransform);
    const bar = root.getComponent(UITransform);
    if (!page || !own || !bar) return null;
    const found: ToastObstacle[] = [];
    this._collectObstacles(page, own, found);
    const css = Math.max(0.01, currentScreenCssScale());
    const topCss = own.height > own.width ? PAGE_TOP_CSS.portrait : PAGE_TOP_CSS.landscape;
    const at = toastBelowHeader(found, { width: bar.width * scale, height: bar.height * scale },
      { width: own.width, top: topCss / css, bottom: own.height, gap: PAGE_GAP_CSS / css });
    if (at === null) return null;
    this._pinnedTo = page;
    return { x: at.x - own.width * own.anchorX, y: own.height * (1 - own.anchorY) - at.y };
  }

  private _collectObstacles(node: Node, own: UITransform, out: ToastObstacle[]): void {
    if (!node.active || node.getComponent(UIOpacity)?.opacity === 0) return;
    const ui = node.getComponent(UITransform);
    const solid = !!node.getComponent(Label)?.string.trim() || !!node.getComponent(Button);
    if (ui && solid) {
      const box = ui.getBoundingBoxToWorld();
      const edge = own.height * (1 - own.anchorY);
      const topRight = own.convertToNodeSpaceAR(new Vec3(box.x + box.width, box.y + box.height, 0));
      const bottomLeft = own.convertToNodeSpaceAR(new Vec3(box.x, box.y, 0));
      const top = edge - topRight.y;
      const bottom = edge - bottomLeft.y;
      const start = own.width * own.anchorX;
      // 佔掉半個畫面的是遮罩或點擊層，不是內容
      if (bottom - top < own.height / 2) out.push({ left: start + bottomLeft.x, right: start + topRight.x, top, bottom });
    }
    for (const child of node.children) this._collectObstacles(child, own, out);
  }

  /** 放 ToastRoot：整頁開著時在頁首列下方，否則由比例設定（ToastPlacement）決定 */
  private _placeRoot(root: Node, level: ToastLevel, center = false): void {
    const widget = root.getComponent(Widget);
    if (widget) widget.enabled = false;
    const size = this.node.getComponent(UITransform)?.contentSize;
    // 中央提示：畫面正中（棋盤與底排之間），不走頂部偏移
    const o = center ? { x: 0, y: 0 } : toastOffsetFromCenter(level, size?.width ?? 0, size?.height ?? 0, TOAST_PLACEMENT, isAcademyMobileToastOn());
    const scale = level === 'important' ? TOAST_PLACEMENT.importantScale : 1;
    // 學府手機直拿的位置由版面算好：挪到頁首下方會蓋到立繪的臉
    const { x, y } = (isAcademyMobileToastOn() ? null : this._belowPageHeader(root, scale))
      ?? { x: o.x, y: level === 'normal' && !center ? this._clearOfBoards(root, o.y) : o.y };
    const base = this._rootBasePos ?? root.position.clone();
    this._rootBasePos = new Vec3(x, y, base.z);
    root.setPosition(this._rootBasePos);
    root.setScale(scale, scale, 1);
  }

  /** Phone-readable text; the bar grows with the lines. The academy phone page keeps its own narrow lane */
  private _fitMessage(root: Node, message: string): void {
    const label = root.getChildByName('Message')?.getComponent(Label);
    const text = label?.node.getComponent(UITransform);
    const bar = root.getComponent(UITransform);
    const host = this.node.getComponent(UITransform);
    if (!label || !text || !bar || !host) return;
    this._specSize ??= { width: bar.width, height: bar.height, textWidth: text.width, textHeight: text.height, font: label.fontSize, lineHeight: label.lineHeight };
    if (isAcademyMobileToastOn()) {
      // 學府手機版：字級至少 22 CSS px、最多兩行（超過截斷加…），條高跟著行數變
      const spec = this._specSize;
      const css = Math.max(0.01, currentScreenCssScale());
      const font = Math.max(1, Math.ceil(ACADEMY_TOAST_FONT_CSS / css));
      const inner = spec.textWidth;
      const { lines } = fitToastLines([font], ACADEMY_TOAST_MAX_LINES, (size) => toastClauseBreak(message, Math.floor(inner / size) - 1) ?? balancedLines(message, inner, size));
      const lineHeight = Math.ceil(font * 1.4);
      const count = lines.split('\n').length;
      bar.setContentSize(spec.width, count * lineHeight + Math.ceil(ACADEMY_TOAST_PAD_CSS / css));
      text.setContentSize(inner, count * lineHeight);
      label.fontSize = font;
      label.lineHeight = lineHeight;
      label.string = lines;
      return;
    }
    const css = Math.max(0.01, currentScreenCssScale());
    const full = Math.min(host.width - 48, Math.max(800, Math.ceil(TOAST_WIDTH_CSS / css)));
    const width = full;
    const inner = width - TOAST_PAD * 2;
    const fonts = [TOAST_FONT_CSS, TOAST_FONT_MIN_CSS].map((size) => Math.max(24, Math.ceil(size / css)));
    const { font, lines } = fitToastLines(fonts, TOAST_MAX_LINES, (size) => toastClauseBreak(message, Math.floor(inner / size) - 1) ?? balancedLines(message, inner, size));
    const lineHeight = Math.ceil(font * 1.4);
    const height = Math.max(112, lines.split('\n').length * lineHeight + TOAST_PAD);
    bar.setContentSize(width, height);
    text.setContentSize(width - TOAST_PAD * 2, height);
    label.fontSize = font;
    label.lineHeight = lineHeight;
    label.string = lines;
  }

  /** Lowers the bar below a board it would otherwise cover (the lobby goal board) */
  private _clearOfBoards(root: Node, y: number): number {
    const own = this.node.getComponent(UITransform);
    const bar = root.getComponent(UITransform);
    const canvas = this.node.parent;
    if (!own || !bar || !canvas) return y;
    let at = y;
    for (const name of TOAST_KEEP_CLEAR) {
      const board = findShown(canvas, name)?.getComponent(UITransform);
      if (!board) continue;
      const box = board.getBoundingBoxToWorld();
      const top = own.convertToNodeSpaceAR(new Vec3(box.x, box.y + box.height, 0)).y;
      const bottom = own.convertToNodeSpaceAR(new Vec3(box.x, box.y, 0)).y;
      at = toastBelowBoard(at, bar.height, top, bottom, TOAST_BOARD_GAP);
    }
    return at;
  }

  /** 中央提示底色不透明（避免下層資源列文字透出來疊字）；一般提示還原成皮膚原本的透明度 */
  private _setPanelOpaque(root: Node, opaque: boolean): void {
    for (const sb of root.getComponentsInChildren(SolidBackground)) {
      if (!this._bgOriginalAlpha.has(sb)) this._bgOriginalAlpha.set(sb, sb.color.a);
      const c = sb.color;
      const alpha = opaque ? 255 : (this._bgOriginalAlpha.get(sb) ?? c.a);
      sb.color = new Color(c.r, c.g, c.b, alpha);
    }
  }

  /** 顯示重要提示的暗幕（重用同一個節點）；暗幕在提示下方，點擊滿最短停留後提前收掉 */
  private _showDim(root: Node): void {
    if (!this._dim) {
      const dim = new Node('ImportantDim');
      dim.layer = this.node.layer;
      dim.addComponent(UITransform).setContentSize(1920, 1080);
      const d = TOAST_PLACEMENT.dim;
      dim.addComponent(SolidBackground).color = new Color(d.r, d.g, d.b, d.a);
      const w = dim.addComponent(Widget);
      w.isAlignTop = true; w.top = 0;
      w.isAlignBottom = true; w.bottom = 0;
      w.isAlignLeft = true; w.left = 0;
      w.isAlignRight = true; w.right = 0;
      // 暗幕只是視覺：不加 BlockInputEvents、不掛節點監聽，點擊穿透到底下的畫面（PROG-2-10367）
      dim.parent = this.node;
      this._dim = dim;
    }
    this._importantShownAtMs = Date.now();
    this._importantActive = true;
    this._bindDismissInput(true);
    this._dim.active = true;
    this._dim.setSiblingIndex(Math.max(0, root.getSiblingIndex()));
    const opacity = this._dim.getComponent(UIOpacity) ?? this._dim.addComponent(UIOpacity);
    this._dimTween?.stop();
    opacity.opacity = 0;
    this._dimTween = tween(opacity).to(TOAST_FADE_SEC / 2, { opacity: 255 }).start();
  }

  /** 全域放開事件收掉重要提示（不吃掉點擊，操作照常送到底下的畫面） */
  private _bindDismissInput(on: boolean): void {
    if (this._dismissBound === on) return;
    this._dismissBound = on;
    if (on) {
      input.on(Input.EventType.TOUCH_END, this._onAnyTap, this);
      input.on(Input.EventType.MOUSE_UP, this._onAnyTap, this);
    } else {
      input.off(Input.EventType.TOUCH_END, this._onAnyTap, this);
      input.off(Input.EventType.MOUSE_UP, this._onAnyTap, this);
    }
  }

  private _onAnyTap(): void {
    this._dismissImportant();
  }

  private _hideDim(): void {
    this._bindDismissInput(false);
    this._importantActive = false;
    this._dimTween?.stop();
    this._dimTween = null;
    if (this._dim) this._dim.active = false;
  }

  /** 點擊暗幕：出現滿最短停留後，提前淡出並接下一句 */
  private _dismissImportant(): void {
    if (!this._importantActive || !canDismissImportant(this._importantShownAtMs, Date.now())) return;
    const root = this.node.getChildByName('ToastRoot');
    const opacity = root?.getComponent(UIOpacity);
    if (!opacity) return;
    this.hideTween?.stop();
    this.hideTween = tween(opacity)
      .to(TOAST_FADE_SEC / 2, { opacity: 0 })
      .call(() => this._advance())
      .start();
  }

  private _stopRise(): void {
    this.riseTween?.stop();
    this.riseTween = null;
    const root = this._rootBasePos ? this.node.getChildByName('ToastRoot') : null;
    if (root && this._rootBasePos) root.setPosition(this._rootBasePos);
  }
}
