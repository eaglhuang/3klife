import { _decorator, Component, Label, Node } from 'cc';
import { setCacheModeDeferred } from '../../ui/core/LabelLayoutDeferral';

const { ccclass } = _decorator;

/** 大字（橫幅、招式名）占圖集太大且很少出現，維持獨立貼圖 */
const MAX_BATCH_FONT_SIZE = 40;
/** 檢查間隔（秒）；只有髒標記為真時才真的掃描 */
const SWEEP_INTERVAL_SEC = 0.5;
/** 單位頭頂的跳字／名牌自己管圖集模式，不在掃描範圍 */
const SKIP_ROOT_NAMES = new Set<string>(['UnitOverlayRoot', 'Camera']);

/** 與引擎 Node.EventType 的字串值相同（CHILD_ADDED／COMPONENT_ADDED／ACTIVE_IN_HIERARCHY_CHANGED） */
const EV_CHILD_ADDED = 'child-added';
const EV_COMPONENT_ADDED = 'component-added';
const EV_ACTIVE_CHANGED = 'active-in-hierarchy-changed';

/**
 * 戰場面板文字合批（PROG-2-10338）。
 * 面板上的 Label 預設 cacheMode=NONE，每個標籤各占一張貼圖、各打一次 draw call。
 * 改成 BITMAP 後共用 2048 動態圖集，相鄰的標籤與圖片可併成同一批。
 * 只動 UI 面板（Canvas 直屬子樹），略過 UnitOverlayRoot 與大字。
 *
 * 掃描策略（PROG-2-11314）：遍歷過的節點監聽「新增子節點／新增元件／啟用狀態變化」，
 * 事件發生才標髒；下一個檢查點若是髒的才整棵掃一次。面板穩定時每 0.5 秒只做一次布林判斷。
 */
@ccclass('BattleLabelBatcher')
export class BattleLabelBatcher extends Component {
  private readonly seen = new WeakSet<Label>();
  private readonly watched = new WeakSet<Node>();
  private elapsed = SWEEP_INTERVAL_SEC;
  /** 初次一定要掃；之後只有節點結構或元件變動才再掃 */
  private dirty = true;

  private readonly markDirty = (): void => {
    this.dirty = true;
  };

  update(dt: number): void {
    this.elapsed += dt;
    if (this.elapsed < SWEEP_INTERVAL_SEC) return;
    this.elapsed = 0;
    if (!this.dirty) return;
    this.dirty = false;
    this.watch(this.node);
    for (const root of this.node.children) {
      if (SKIP_ROOT_NAMES.has(root.name)) continue;
      this.watch(root);
      if (!root.active) continue;
      this.sweep(root);
    }
  }

  private watch(node: Node): void {
    if (this.watched.has(node)) return;
    this.watched.add(node);
    node.on(EV_CHILD_ADDED, this.markDirty, this);
    node.on(EV_COMPONENT_ADDED, this.markDirty, this);
    node.on(EV_ACTIVE_CHANGED, this.markDirty, this);
  }

  private sweep(node: Node): void {
    this.watch(node);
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
