// 大頭版「視角」鈕（段①）：用程式建立，不改場景檔。位置與尺寸見 shared/BigHeadViewMode.ts 的 BIGHEAD_VIEW_BUTTON 與 bigHeadViewRect。
import { Button, Color, Label, Node, UITransform, view } from 'cc';
import { SolidBackground } from '../../ui/components/SolidBackground';
import { measureBattlePhoneFrame } from '../../ui/core/BattlePhoneFrame';
import { BIGHEAD_VIEW_BUTTON, bigHeadViewRect } from '../shared/BigHeadViewMode';

/**
 * 視角鈕的畫布矩形（中心為原點）：右上、選單鈕正下方。
 * 選單鈕取自手機戰場版面（同一套座標，乘上 unitsPerPx 換成畫布點）；量不到版面時用預設值。
 */
function bigHeadViewCanvasRect(vis: { width: number; height: number }): { x: number; y: number; w: number; h: number } {
  const frame = measureBattlePhoneFrame();
  const u = frame?.unitsPerPx ?? 1;
  const menu = frame?.layout.buttons.menu ?? { x: vis.width / u - 12 - 48, y: 4, w: 48, h: 48 };
  const r = bigHeadViewRect(menu);
  return { x: (r.x + r.w / 2) * u - vis.width / 2, y: vis.height / 2 - (r.y + r.h / 2) * u, w: r.w * u, h: r.h * u };
}

/** 右上、選單鈕正下方的視角鈕。 */
export function buildBigHeadViewButton(canvas: Node, label: string, onClick: () => void): Node {
  const vis = view.getVisibleSize();
  const btn = new Node('BigHeadViewBtn');
  btn.layer = canvas.layer;
  canvas.addChild(btn);
  const rect = bigHeadViewCanvasRect(vis);
  btn.setPosition(rect.x, rect.y, 0);
  btn.addComponent(UITransform).setContentSize(rect.w, rect.h);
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
