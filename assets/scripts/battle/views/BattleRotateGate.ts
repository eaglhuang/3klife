// @spec-source → docs/遊戲規格文件/系統規格書/直屏橫屏切換與區域版面規格書.md（戰場固定橫屏）
// Unity 對照：Screen.orientation 為直向時蓋一張不透明的全螢幕 Canvas
import { _decorator, BlockInputEvents, Color, Component, Label, Node, sys, UITransform, view } from 'cc';
import { battleTr } from '../../core/managers/BattleTr';
import { getContinueAnywayCount } from '../../ui/core/OrientationManager';
import { SolidBackground } from '../../ui/components/SolidBackground';
import { supportsPortraitBattle } from '../../core/systems/BattlePhoneLayout';
import { portraitBattleBlocksRotate } from '../shared/PortraitBattleCamera';

const { ccclass } = _decorator;

/** 遮罩邊長：遠大於任何直屏設計尺寸 */
const COVER_SIZE = 20000;
const COVER_COLOR = new Color(12, 10, 8, 255);
const TITLE_COLOR = new Color(255, 224, 136, 255);
const HINT_COLOR = new Color(214, 206, 190, 255);
/** 字級占可視寬度的比例（直屏設計寬會隨解析度策略改變，所以用比例） */
const TITLE_RATIO = 0.08;
const HINT_RATIO = 0.042;
const BACK_W_RATIO = 0.42;
const BACK_H_RATIO = 0.12;

/** 只有直拿的平板需要轉橫；手機有直拿版面、桌面的窄視窗都不擋 */
export function needsRotate(frameWidth: number, frameHeight: number, isMobile: boolean): boolean {
  return portraitBattleBlocksRotate(isMobile, frameWidth, frameHeight) && !supportsPortraitBattle(frameWidth, frameHeight);
}

/** 轉橫整頁該不該顯示（純判斷）：結算頁開著或戰鬥已結束一律不顯示；同場按過「仍要繼續」或「先不打」也不再出現 */
export function shouldShowRotateGate(s: { needsRotate: boolean; continuedThisBattle: boolean; resultOpen: boolean; battleEnded: boolean }): boolean {
  if (s.resultOpen || s.battleEnded) return false;
  return s.needsRotate && !s.continuedThisBattle;
}

/** 戰場提供的即時狀態：結算頁是否開著、戰鬥是否已結束 */
export interface RotateGateBattleProbe { resultOpen(): boolean; battleEnded(): boolean }

/**
 * 進戰場的「請把手機轉橫」整頁提醒。
 * 直拿時顯示並擋住輸入，轉橫即收起；戰鬥中又直拿會再出現（只擋畫面，不暫停戰鬥）。
 */
@ccclass('BattleRotateGate')
export class BattleRotateGate extends Component {
  public static attach(canvas: Node): BattleRotateGate {
    const node = new Node('BattleRotateGate');
    node.layer = canvas.layer;
    node.parent = canvas;
    node.addComponent(UITransform);
    const gate = node.addComponent(BattleRotateGate);
    gate._build();
    gate._apply();
    return gate;
  }

  private _cover: Node | null = null;
  private _title: Node | null = null;
  private _hint: Node | null = null;
  private _waiters: Array<() => void> = [];
  private _back: Node | null = null;
  private _onBack: (() => void) | null = null;
  private _cost: Node | null = null;
  private _costText = '';
  private _width = 0;
  /** 每場一個新實例＝新場狀態；進場時的「仍要繼續」次數，之後變大代表本場按過 */
  private _continueCountAtAttach = getContinueAnywayCount();
  private _dismissed = false;
  private _probe: RotateGateBattleProbe | null = null;

  /** 接上戰場狀態查詢（結算頁開著、戰鬥已結束時整頁收起） */
  public setBattleProbe(probe: RotateGateBattleProbe | null): void {
    this._probe = probe;
  }

  /** 本場按過「先不打」 */
  public get dismissed(): boolean {
    return this._dismissed;
  }

  public get blocking(): boolean {
    return this._cover?.active === true;
  }

  /** 已是橫向就立刻完成；直拿時等到轉橫才完成 */
  /** costText：按「先不打」拿不回來的代價（沒有就空字串） */
  public waitForLandscape(onBack: () => void, costText = ''): Promise<void> {
    this._onBack = onBack;
    this._costText = costText;
    this._apply();
    if (!this.blocking) return Promise.resolve();
    return new Promise((resolve) => this._waiters.push(resolve));
  }

  lateUpdate(): void {
    this._apply();
  }

  private _build(): void {
    const cover = this._child(this.node, 'Cover');
    cover.getComponent(UITransform)!.setContentSize(COVER_SIZE, COVER_SIZE);
    cover.addComponent(BlockInputEvents);
    cover.addComponent(SolidBackground).color = COVER_COLOR;
    this._title = this._label(cover, TITLE_COLOR, '');
    this._hint = this._label(cover, HINT_COLOR, '');
    // 「先不打」只在開打前的等待出現；戰鬥中轉直不給，避免誤觸丟掉戰局
    const back = this._child(cover, 'Back');
    back.addComponent(SolidBackground).color = TITLE_COLOR;
    this._label(back, COVER_COLOR, '');
    back.on(Node.EventType.TOUCH_END, () => { this._dismissed = true; this._onBack?.(); });
    this._back = back;
    this._cost = this._label(cover, HINT_COLOR, '');
    cover.active = false;
    this._cover = cover;
  }

  private _child(parent: Node, name: string): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform);
    return node;
  }

  private _label(parent: Node, color: Color, text: string): Node {
    const node = this._child(parent, 'Label');
    const label = node.addComponent(Label);
    label.string = text;
    label.color = color;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    return node;
  }

  private _apply(): void {
    const cover = this._cover;
    if (!cover?.isValid) return;
    const frame = view.getFrameSize();
    const blocking = shouldShowRotateGate({
      needsRotate: needsRotate(frame.width, frame.height, sys.isMobile),
      continuedThisBattle: this._dismissed || getContinueAnywayCount() !== this._continueCountAtAttach,
      resultOpen: this._probe?.resultOpen() ?? false,
      battleEnded: this._probe?.battleEnded() ?? false,
    });
    // 每次出現時才取字串：onLoad 當下語系可能還沒載入（鍵與大廳的轉橫遮罩共用）
    if (blocking && !cover.active) {
      this._title!.getComponent(Label)!.string = battleTr('ui.portrait.rotate.title', '請把手機轉橫');
      this._hint!.getComponent(Label)!.string = battleTr('ui.portrait.rotate.hint', '轉不動？請先關掉手機的直向鎖定');
    }
    cover.active = blocking;
    const back = this._back!;
    const waiting = this._onBack !== null;
    if (blocking && waiting) {
      const backLabel = back.getChildByName('Label')!.getComponent(Label)!;
      if (!backLabel.string) backLabel.string = battleTr('battle.rotate.back', '先不打');
    }
    back.active = waiting;
    this._cost!.active = waiting;
    this._cost!.getComponent(Label)!.string = this._costText;
    if (!blocking) {
      this._onBack = null;
      for (const resolve of this._waiters.splice(0)) resolve();
      return;
    }
    const parent = this.node.parent;
    if (parent && this.node.getSiblingIndex() !== parent.children.length - 1) {
      this.node.setSiblingIndex(parent.children.length - 1);
    }
    const width = view.getVisibleSize().width;
    if (width === this._width) return;
    this._width = width;
    this._place(this._title!, width * TITLE_RATIO, width * TITLE_RATIO);
    this._place(this._hint!, width * HINT_RATIO, -width * HINT_RATIO * 2);
    back.getComponent(UITransform)!.setContentSize(width * BACK_W_RATIO, width * BACK_H_RATIO);
    back.setPosition(0, -width * 0.3, 0);
    this._place(back.getChildByName('Label')!, width * HINT_RATIO * 1.2, 0);
    this._place(this._cost!, width * HINT_RATIO, -width * 0.42);
  }

  private _place(node: Node, fontSize: number, y: number): void {
    const label = node.getComponent(Label)!;
    label.fontSize = Math.round(fontSize);
    label.lineHeight = Math.round(fontSize * 1.4);
    node.setPosition(0, y, 0);
  }
}
