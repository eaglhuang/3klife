// @spec-source → 戰場部署系統.md (doc_spec_0040)；PROG-2-11158 自動代打關鍵時刻暫停提示
/**
 * AutoPausePrompt — 自動代打暫停時的置中提示窗：一句狀況＋「繼續自動」「我來指揮」兩顆大按鈕。
 * 純程式建節點（同 DuelChallengeFallback），每次開啟重建、關閉即銷毀，不佔常駐記憶體。
 *
 * Unity 對照：像一個即建即毀的 ModalDialog prefab，按鈕 onClick 回呼給流程管理器。
 */
import { BlockInputEvents, Button, Color, js, Label, Node, UITransform, view, Widget } from 'cc';
import { autoPausePromptLayout } from '../../core/systems/AutoPauseMoments';
import { currentRealPerDesign } from '../../ui/core/BattleReadableScale';

export interface AutoPausePromptOptions {
  title: string;
  hint: string;
  continueText: string;
  takeOverText: string;
  onContinue: () => void;
  onTakeOver: () => void;
}

/** 純色底元件屬於 ui 模組，沿用 DuelChallengeFallback 的作法以註冊名稱取類別 */
function paintSolid(node: Node, color: Color): void {
  const SolidBackgroundClass = js.getClassByName('SolidBackground') as (new () => { color: Color }) | null;
  if (!SolidBackgroundClass) return;
  (node.addComponent(SolidBackgroundClass as never) as unknown as { color: Color }).color = color;
}

function child(parent: Node, name: string, width: number, height: number, x = 0, y = 0): Node {
  const node = new Node(name);
  node.layer = parent.layer;
  node.parent = parent;
  node.setPosition(x, y, 0);
  node.addComponent(UITransform).setContentSize(width, height);
  return node;
}

function text(parent: Node, name: string, width: number, value: string, fontSize: number, color: Color, y: number): void {
  const label = child(parent, name, width, fontSize + 8, 0, y).addComponent(Label);
  label.string = value;
  label.fontSize = fontSize;
  label.lineHeight = fontSize + 8;
  label.color = color;
  label.horizontalAlign = Label.HorizontalAlign.CENTER;
  label.verticalAlign = Label.VerticalAlign.CENTER;
  label.overflow = Label.Overflow.SHRINK;
}

function fillParent(node: Node): void {
  const widget = node.addComponent(Widget);
  widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
  widget.top = widget.bottom = widget.left = widget.right = 0;
}

/** 開啟提示窗；回傳關閉函式（可重複呼叫）。按任一顆鈕會先關窗再回呼，連點只算一次 */
export function openAutoPausePrompt(host: Node, opts: AutoPausePromptOptions): () => void {
  const lay = autoPausePromptLayout(currentRealPerDesign());
  const size = view.getVisibleSize();
  const root = child(host, 'AutoPausePrompt', size.width, size.height);
  let open = true;
  const close = (): void => {
    if (!open) return;
    open = false;
    if (!root.isValid) return;
    root.active = false;
    root.destroy();
  };
  fillParent(root);
  // 暫停中擋住底下棋盤與按鈕
  root.addComponent(BlockInputEvents);
  const dim = child(root, 'Dim', size.width, size.height);
  paintSolid(dim, new Color(0, 0, 0, 110));
  fillParent(dim);

  const card = child(root, 'Card', lay.cardWidth, lay.cardHeight);
  paintSolid(card, new Color(28, 26, 38, 242));
  const textWidth = lay.cardWidth - lay.gap * 2;
  const top = lay.cardHeight / 2;
  const titleY = top - lay.gap - (lay.titleSize + 8) / 2;
  const hintY = titleY - (lay.titleSize + 8) / 2 - lay.gap / 2 - (lay.textSize + 8) / 2;
  text(card, 'Title', textWidth, opts.title, lay.titleSize, new Color(255, 214, 120, 255), titleY);
  text(card, 'Hint', textWidth, opts.hint, lay.textSize, new Color(225, 225, 225, 255), hintY);

  const btnY = -top + lay.gap + lay.buttonHeight / 2;
  const button = (name: string, caption: string, x: number, color: Color, onClick: () => void): void => {
    const node = child(card, name, lay.buttonWidth, lay.buttonHeight, x, btnY);
    paintSolid(node, color);
    node.addComponent(Button);
    node.on(Button.EventType.CLICK, () => {
      if (!open) return;
      close();
      onClick();
    });
    text(node, 'Label', lay.buttonWidth - 16, caption, lay.textSize, Color.WHITE, 0);
  };
  const offset = (lay.buttonWidth + lay.gap) / 2;
  button('BtnContinue', opts.continueText, -offset, new Color(46, 125, 50, 255), opts.onContinue);
  button('BtnTakeOver', opts.takeOverText, offset, new Color(122, 92, 36, 255), opts.onTakeOver);
  root.setSiblingIndex(host.children.length - 1);
  return close;
}
