/**
 * UnitBodyLayer — 戰場部隊兵身共用層（降繪製次數）
 *
 * 舊做法：每個兵身（Spine）直接掛在 uiRoot 底下，中間夾著特效、替身圖、武將名牌等其他節點，
 * 同一批兵身之間被打斷，合批次數多。
 *
 * 新做法：所有兵身掛在同一個 UnitBodyLayer 節點底下（尺寸與座標同 uiRoot），
 * 兵身之間仍依落腳點（格子列）前後排序，只在這個層內重排。
 * 層序（由下往上）：地面層 → UnitBodyLayer（兵身）→ UnitHudRoot（血條、徽章、文字）→ 其他特效與名牌。
 * Unity 對照：像把同一種 Renderer 放進同一個子 Canvas，讓 batcher 不被插隊打斷。
 */
import { Layers, Node, UITransform } from "cc";

export const UNIT_BODY_LAYER_NAME = "UnitBodyLayer";

/**
 * 取得（或建立）兵身層：掛在 parent（uiRoot）底下，尺寸與 parent 相同。
 * 若 hud 也在 parent 底下，兵身層一定排在 hud 之下（hud 不被兵身蓋住，兵身不跑到 hud 上面）。
 */
export function ensureUnitBodyLayer(parent: Node, layer: number = Layers.Enum.UI_2D, hud: Node | null = null): Node {
  let body = parent.getChildByName(UNIT_BODY_LAYER_NAME);
  if (!body) {
    body = new Node(UNIT_BODY_LAYER_NAME);
    body.layer = layer;
    body.addComponent(UITransform);
    parent.addChild(body);
    const parentTf = parent.getComponent(UITransform);
    const bodyTf = body.getComponent(UITransform);
    if (parentTf && bodyTf) bodyTf.setContentSize(parentTf.contentSize.width, parentTf.contentSize.height);
  }
  if (hud && hud.isValid && hud.parent === parent && body.getSiblingIndex() > hud.getSiblingIndex()) {
    body.setSiblingIndex(hud.getSiblingIndex());
  }
  return body;
}
