/**
 * DuelChallengeFallback — 單挑邀請後備彈窗（純程式建節點，不依賴場景綁定與 ui-spec）
 *
 * 為什麼需要：
 *   BattleScene.duelChallengePanel 在場景檔中是 null（沒有可用的單挑面板元件）。
 *   若直接略過，玩家會被自動接受單挑、完全沒有選擇權。因此在執行期用程式建一個置中小窗，
 *   讓玩家實際按下「接受」或「拒絕」。
 *
 * 介面與 IDuelChallengeLike 相同：node / show(...) / waitUntilReady(...)，
 * 按鈕結果以 node.emit('duelAccepted' | 'duelRejected') 回傳，事件協定同 IDuelChallengeLike。
 */
import { BlockInputEvents, Button, Color, js, Label, Node, tween, UIOpacity, UITransform, view, Widget } from 'cc';
import type { IDuelChallengeLike } from '../../shared/interfaces/IBattleUIComponents';
import { battleTr } from '../../core/managers/BattleTr';

/**
 * 替節點鋪純色底。底色元件屬於 ui 模組，battle 模組依邊界規則不可直接引用，
 * 所以用註冊名稱向引擎取類別（戰場 UI 一定已載入它）；萬一取不到就不鋪底，彈窗文字與按鈕仍可用。
 */
function paintSolid(node: Node, color: Color): void {
  const SolidBackgroundClass = js.getClassByName('SolidBackground') as (new () => { color: Color }) | null;
  if (!SolidBackgroundClass) return;
  (node.addComponent(SolidBackgroundClass as never) as unknown as { color: Color }).color = color;
}

const PANEL_W = 560;
const PANEL_H = 300;
const BTN_W = 200;
const BTN_H = 64;
const DEFAULT_HOST_W = 1920;
const DEFAULT_HOST_H = 1080;
/** 小螢幕（如 812x375）接受／拒絕鈕的觸控下限（螢幕 CSS px） */
const BTN_TOUCH_MIN_PX = 48;
const BTN_BOTTOM_GAP = 18;

export interface DuelCardLayout { cardHeight: number; buttonHeight: number; buttonY: number; shift: number }

/**
 * 依「螢幕像素／設計像素」算版面（純函式）：鈕高撐到觸控下限，卡片同步加高、上方文字上移 shift，
 * 鈕與提示文字的間距不變。倍率夠大或量不到時維持原版面。
 */
export function duelCardLayout(realPerDesign: number): DuelCardLayout {
  const buttonHeight = realPerDesign > 0 ? Math.max(BTN_H, Math.ceil(BTN_TOUCH_MIN_PX / realPerDesign)) : BTN_H;
  const extra = buttonHeight - BTN_H;
  const cardHeight = PANEL_H + extra;
  return { cardHeight, buttonHeight, buttonY: -cardHeight / 2 + BTN_BOTTOM_GAP + buttonHeight / 2, shift: extra / 2 };
}

export function screenPerDesign(): number {
  const frame = view?.getFrameSize?.();
  const design = view?.getDesignResolutionSize?.();
  if (!frame || !design || !(design.width > 0) || !(design.height > 0)) return 0;
  return Math.min(frame.width / design.width, frame.height / design.height);
}

/** 彈窗標題（純文字，方便單元測試） */
export function formatDuelChallengeTitle(enemyName: string, playerName: string, initiator: 'player' | 'enemy' = 'enemy'): string {
  if (initiator === 'player') return battleTr('battle.duel.challenge.title_ours', '{0} 要向 {1} 挑戰嗎？', playerName, enemyName);
  return battleTr('battle.duel.challenge.title', '敵將 {0} 向 {1} 發起單挑！', enemyName, playerName);
}

/** 提示一行：避戰的代價 */
export function formatDuelHint(declineCost: number): string {
  return declineCost > 0
    ? battleTr('battle.duel.challenge.hint_call', '避戰會讓我軍士氣 -{0}。', declineCost)
    : battleTr('battle.duel.challenge.hint_ours', '避戰沒有代價。');
}

/** 勝算一行文字；playerScore 為 0~1 的我方勝算，超出範圍夾住，NaN 視為 0 */
export function formatDuelWinRateText(playerScore: number): string {
  const safe = Number.isFinite(playerScore) ? Math.min(1, Math.max(0, playerScore)) : 0;
  return battleTr('battle.duel.challenge.win_rate', '我方勝算約 {0}%', Math.round(safe * 100));
}

function createLabelNode(
  parent: Node,
  name: string,
  width: number,
  height: number,
  text: string,
  fontSize: number,
  color: Color,
  x: number,
  y: number,
): Label {
  const node = new Node(name);
  node.layer = parent.layer;
  node.parent = parent;
  node.setPosition(x, y, 0);
  node.addComponent(UITransform).setContentSize(width, height);
  const label = node.addComponent(Label);
  label.string = text;
  label.fontSize = fontSize;
  label.lineHeight = fontSize + 8;
  label.color = color;
  label.horizontalAlign = Label.HorizontalAlign.CENTER;
  label.verticalAlign = Label.VerticalAlign.CENTER;
  label.overflow = Label.Overflow.SHRINK;
  return label;
}

function createButtonNode(
  parent: Node,
  name: string,
  text: string,
  x: number,
  y: number,
  background: Color,
  onClick: () => void,
): Node {
  const node = new Node(name);
  node.layer = parent.layer;
  node.parent = parent;
  node.setPosition(x, y, 0);
  node.addComponent(UITransform).setContentSize(BTN_W, BTN_H);
  paintSolid(node, background);
  node.addComponent(Button);
  node.on(Button.EventType.CLICK, onClick);
  createLabelNode(node, 'Label', BTN_W, BTN_H, text, 26, Color.WHITE, 0, 0);
  return node;
}

function fillParent(node: Node): void {
  const widget = node.getComponent(Widget) ?? node.addComponent(Widget);
  widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
  widget.top = widget.bottom = widget.left = widget.right = 0;
}

export class DuelChallengeFallback implements IDuelChallengeLike {
  public readonly node: Node;
  private readonly _titleLabel: Label;
  private readonly _rateLabel: Label;
  private readonly _hintLabel: Label;
  private readonly _card: Node;
  private readonly _title: Node;
  private readonly _rate: Node;
  private readonly _hint: Node;
  private readonly _buttons: Node[];

  constructor(host: Node) {
    this.node = new Node('DuelChallengeFallback');
    this.node.layer = host.layer;
    this.node.parent = host;

    const hostTf = host.getComponent(UITransform);
    const root = this.node.addComponent(UITransform);
    root.setContentSize(hostTf?.width || DEFAULT_HOST_W, hostTf?.height || DEFAULT_HOST_H);
    fillParent(this.node);
    // 彈窗開啟時擋住底下棋盤與按鈕的點擊
    this.node.addComponent(BlockInputEvents);

    const dim = new Node('Dim');
    dim.layer = this.node.layer;
    dim.parent = this.node;
    dim.addComponent(UITransform);
    paintSolid(dim, new Color(0, 0, 0, 160));
    fillParent(dim);

    const card = new Node('Card');
    card.layer = this.node.layer;
    card.parent = this.node;
    card.addComponent(UITransform).setContentSize(PANEL_W, PANEL_H);
    paintSolid(card, new Color(28, 26, 38, 240));

    this._titleLabel = createLabelNode(card, 'Title', PANEL_W - 40, 48, '', 30, Color.WHITE, 0, PANEL_H / 2 - 50);
    this._rateLabel = createLabelNode(card, 'Rate', PANEL_W - 40, 40, '', 26, new Color(255, 214, 120, 255), 0, 20);
    this._hintLabel = createLabelNode(
      card, 'Hint', PANEL_W - 40, 40, '', 22,
      new Color(210, 210, 210, 255), 0, -20,
    );
    const btnY = duelCardLayout(0).buttonY;
    const accept = createButtonNode(card, 'BtnAccept', battleTr('battle.duel.challenge.fight', '單挑'), -120, btnY, new Color(46, 125, 50, 255), () => this._decide(true));
    const reject = createButtonNode(card, 'BtnReject', battleTr('battle.duel.challenge.avoid', '避戰'), 120, btnY, new Color(120, 50, 50, 255), () => this._decide(false));
    this._card = card;
    this._title = card.getChildByName('Title')!;
    this._rate = card.getChildByName('Rate')!;
    this._hint = card.getChildByName('Hint')!;
    this._buttons = [accept, reject];

    this.node.active = false;
  }

  /** 顯示邀請；每次都更新文字並置於最上層，淡入 */
  public show(enemyName: string, playerName: string, playerScore: number, initiator: 'player' | 'enemy' = 'enemy', declineCost = 0): void {
    this._titleLabel.string = formatDuelChallengeTitle(enemyName, playerName, initiator);
    this._hintLabel.string = formatDuelHint(declineCost);
    this._rateLabel.string = formatDuelWinRateText(playerScore);

    this._applyLayout(duelCardLayout(screenPerDesign()));

    if (this.node.parent) {
      this.node.setSiblingIndex(this.node.parent.children.length - 1);
    }
    this.node.active = true;
    const opacity = this.node.getComponent(UIOpacity) ?? this.node.addComponent(UIOpacity);
    opacity.opacity = 0;
    tween(opacity).to(0.15, { opacity: 255 }).start();
  }

  public hide(): void {
    this.node.active = false;
  }

  /** 純程式建立，建構完成即可用 */
  public waitUntilReady(_timeoutMs?: number): Promise<boolean> {
    return Promise.resolve(true);
  }

  private _applyLayout(layout: DuelCardLayout): void {
    this._card.getComponent(UITransform)?.setContentSize(PANEL_W, layout.cardHeight);
    this._title.setPosition(0, layout.cardHeight / 2 - 50, 0);
    this._rate.setPosition(0, 20 + layout.shift, 0);
    this._hint.setPosition(0, -20 + layout.shift, 0);
    for (const button of this._buttons) {
      button.setPosition(button.position.x, layout.buttonY, 0);
      button.getComponent(UITransform)?.setContentSize(BTN_W, layout.buttonHeight);
    }
  }

  private _decide(accepted: boolean): void {
    // 先隱藏再發事件，避免連點重複觸發
    this.hide();
    this.node.emit(accepted ? 'duelAccepted' : 'duelRejected');
  }
}
