// 大頭版「視角」鈕（段①）：用程式建立，不改場景檔。位置與尺寸見 shared/BigHeadViewMode.ts 的 BIGHEAD_VIEW_BUTTON。
import { Button, Color, Label, Node, UITransform, view } from 'cc';
import { SolidBackground } from '../../ui/components/SolidBackground';
import { BIGHEAD_VIEW_BUTTON } from '../shared/BigHeadViewMode';

/** 右下拇指區的視角鈕（與「回到我方」同一欄，疊在其上方；不壓兵牌列）。 */
export function buildBigHeadViewButton(canvas: Node, label: string, onClick: () => void): Node {
  const vis = view.getVisibleSize();
  const btn = new Node('BigHeadViewBtn');
  btn.layer = canvas.layer;
  canvas.addChild(btn);
  btn.setPosition(vis.width / 2 - BIGHEAD_VIEW_BUTTON.rightInset, -vis.height / 2 + BIGHEAD_VIEW_BUTTON.bottomInset, 0);
  btn.addComponent(UITransform).setContentSize(BIGHEAD_VIEW_BUTTON.width, BIGHEAD_VIEW_BUTTON.height);
  btn.addComponent(SolidBackground).color = new Color(58, 44, 24, 235);
  const labelNode = new Node('Label');
  labelNode.layer = canvas.layer;
  btn.addChild(labelNode);
  const lbl = labelNode.addComponent(Label);
  lbl.string = label;
  lbl.fontSize = 22;
  lbl.color = new Color(255, 224, 136, 255);
  btn.addComponent(Button).node.on(Button.EventType.CLICK, onClick);
  return btn;
}

/** 更新視角鈕上的文字（切換後呼叫）。 */
export function setBigHeadViewButtonText(btn: Node | null, text: string): void {
  const lbl = btn?.getChildByName('Label')?.getComponent(Label);
  if (lbl) lbl.string = text;
}
