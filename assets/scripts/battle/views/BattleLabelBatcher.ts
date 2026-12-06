import { _decorator, Component, Label, Node } from 'cc';
import { setCacheModeDeferred } from '../../ui/core/LabelLayoutDeferral';

const { ccclass } = _decorator;

/** 大字（橫幅、招式名）占圖集太大且很少出現，維持獨立貼圖 */
const MAX_BATCH_FONT_SIZE = 40;
/** 每 0.5 秒掃一次，抓到面板晚建出來的標籤 */
const SWEEP_INTERVAL_SEC = 0.5;
/** 單位頭頂的跳字／名牌自己管圖集模式，不在掃描範圍 */
const SKIP_ROOT_NAMES = new Set<string>(['UnitOverlayRoot', 'Camera']);

/**
 * 戰場面板文字合批（PROG-2-10338）。
 * 面板上的 Label 預設 cacheMode=NONE，每個標籤各占一張貼圖、各打一次 draw call。
 * 改成 BITMAP 後共用 2048 動態圖集，相鄰的標籤與圖片可併成同一批。
 * 只動 UI 面板（Canvas 直屬子樹），略過 UnitOverlayRoot 與大字。
 */
@ccclass('BattleLabelBatcher')
export class BattleLabelBatcher extends Component {
  private readonly seen = new WeakSet<Label>();
  private elapsed = SWEEP_INTERVAL_SEC;

  update(dt: number): void {
    this.elapsed += dt;
    if (this.elapsed < SWEEP_INTERVAL_SEC) return;
    this.elapsed = 0;
    for (const root of this.node.children) {
      if (!root.active || SKIP_ROOT_NAMES.has(root.name)) continue;
      this.sweep(root);
    }
  }

  private sweep(node: Node): void {
    if (!node.active) return;
    const label = node.getComponent(Label);
    if (label && !this.seen.has(label)) {
      this.seen.add(label);
      if (label.cacheMode === Label.CacheMode.NONE && label.fontSize < MAX_BATCH_FONT_SIZE) {
        setCacheModeDeferred(label, Label.CacheMode.BITMAP);
      }
    }
    for (const child of node.children) this.sweep(child);
  }
}
