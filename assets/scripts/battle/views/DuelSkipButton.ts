/**
 * DuelSkipButton — 單挑交鋒演出的「跳過」鈕（純程式建節點，演出開始時建、結束即銷毀）
 *
 * 單挑演出最長 15 秒，之前沒有任何跳過路徑。按下後由呼叫端強制收掉交鋒動畫，
 * 傷害一次寫入（不逐招停頓），單挑規則與結算結果完全不變。
 */
import { fullBleedSide } from '../../ui/core/FullBleedInsets';
import { Button, Color, Label, Node, UITransform, Widget } from 'cc';
import { battleTr } from '../../core/managers/BattleTr';
import { duelCardLayout, screenPerDesign } from './DuelChallengeFallback';

/** 演出結束後怎麼補傷害：逐招停頓的間隔與是否逐招播音效（純函式，方便單元測試） */
export interface DuelPlaybackPlan { gapSeconds: number; perHitSfx: boolean }

/**
 * played：交鋒動畫是否完整播完（true）；false、undefined（演出缺席或丟錯）一律視為沒播。
 * skipped：玩家按了跳過 → 不停頓、不逐招播音效。
 */
export function duelPlaybackPlan(played: unknown, skipped: boolean, hitCount: number, gapSecondsFor: (n: number) => number): DuelPlaybackPlan {
  if (skipped) return { gapSeconds: 0, perHitSfx: false };
  const notPlayed = played !== true;
  return { gapSeconds: notPlayed && hitCount > 1 ? gapSecondsFor(hitCount) : 0, perHitSfx: notPlayed };
}

const BTN_W = 180;
const BTN_MARGIN = 24;

export class DuelSkipButton {
  public readonly node: Node;
  private _clicked = false;

  constructor(host: Node, onSkip: () => void) {
    this.node = new Node('DuelSkipButton');
    this.node.layer = host.layer;
    this.node.parent = host;
    const height = duelCardLayout(screenPerDesign()).buttonHeight;
    this.node.addComponent(UITransform).setContentSize(BTN_W, height);
    const widget = this.node.addComponent(Widget);
    widget.isAlignRight = true; widget.isAlignBottom = true;
    widget.right = BTN_MARGIN + fullBleedSide(); widget.bottom = BTN_MARGIN + 80;
    this.node.addComponent(Button);
    this.node.on(Button.EventType.CLICK, () => {
      if (this._clicked) return;
      this._clicked = true;
      this.node.active = false;
      onSkip();
    });
    const labelNode = new Node('Label');
    labelNode.layer = this.node.layer;
    labelNode.parent = this.node;
    labelNode.addComponent(UITransform).setContentSize(BTN_W, height);
    const label = labelNode.addComponent(Label);
    label.string = battleTr('battle.duel.skip', '跳過');
    label.fontSize = 26;
    label.color = new Color(255, 255, 255, 255);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    this.node.setSiblingIndex(host.children.length - 1);
  }

  public destroy(): void {
    if (this.node.isValid) this.node.destroy();
  }
}
