// @spec-source → PROG-2-12123（戰場單位 Spine 載入前改用 Q 版替身，不再載 3D 模型）
import { Color, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';

/** 替身圖：現成的 Q 版通用人物（resources 內，戰場外也有人用）。小兵與武將共用同一張，只差大小與染色。 */
export const CHIBI_PLACEHOLDER_PATH = 'sprites/generals/chibi/generic_chibi';

/** 替身高度（畫面像素）：小兵對齊 Spine 小兵的標籤到腳底距離（110～150），武將對齊 230，換成 Spine 時站位大小不跳。 */
export const PLACEHOLDER_HEIGHT_PX = { troop: 120, general: 230 } as const;

export type PlaceholderKind = keyof typeof PLACEHOLDER_HEIGHT_PX;

/**
 * 敵方主將的 Q 版替身高度係數（PROG-2-12691）：敵方主將替身比小兵大很多，乘 0.7（約縮小三成）。
 * 只縮替身圖高度，腳底中點不動（不浮空）；我方主將、有 Spine 的武將與小兵都不乘。
 */
export const ENEMY_GENERAL_PLACEHOLDER_SCALE = 0.7;

/** 敵方染成偏紅，玩家方保持原色。 */
const ENEMY_TINT = new Color(255, 170, 170, 255);
const PLAYER_TINT = new Color(255, 255, 255, 255);

export type PlaceholderFrameLoader = () => Promise<SpriteFrame | null>;

const defaultLoader: PlaceholderFrameLoader = () => services().resource.loadSpriteFrame(CHIBI_PLACEHOLDER_PATH).catch(() => null);

/**
 * 單位的 Spine 還沒載好前，在同一個腳點顯示的 Q 版替身。
 * - 圖只載一次、全場共用；節點用完放回池子，下次部署直接重用，不反覆建立銷毀。
 * - Spine 的 sync 回 true 的同一幀呼叫 hide，替身與 Spine 不會同時出現或同時消失（不閃爍）。
 * - 純 2D 節點，不載入任何 3D 模型。
 * Unity 對照：Spine 載入前，同位置先顯示一個 SpriteRenderer 預設圖。
 */
export class UnitChibiPlaceholder {
  private frame: SpriteFrame | null = null;
  private loading: Promise<void> | null = null;
  private readonly active = new Map<string, Node>();
  private readonly pool: Node[] = [];

  constructor(
    private readonly getParent: () => Node | null,
    private readonly layer: () => number,
    private readonly loadFrame: PlaceholderFrameLoader = defaultLoader,
  ) {}

  /** 先把替身圖載好（戰前預載與建單位時都可呼叫，重複呼叫共用同一次載入）。 */
  public preload(): Promise<void> {
    if (this.frame) return Promise.resolve();
    if (!this.loading) {
      this.loading = this.loadFrame().then((frame) => {
        this.frame = frame;
        if (!frame) this.loading = null; // 載失敗允許下次再試
      });
    }
    return this.loading;
  }

  /** 替身圖是否已就緒。 */
  public get ready(): boolean { return this.frame !== null; }

  /** 目前正在顯示的替身數量（測試與診斷用）。 */
  public get activeCount(): number { return this.active.size; }

  /** 池子裡閒置節點數量（測試與診斷用）。 */
  public get pooledCount(): number { return this.pool.length; }

  /**
   * 更新替身位置（腳底中點）；回傳 true＝替身已顯示。
   * visible=false（例如視野外）時節點保留但隱藏。圖還沒載好時先觸發載入並回 false。
   */
  public sync(id: string, kind: PlaceholderKind, isEnemy: boolean, x: number, y: number, visible = true): boolean {
    if (!this.frame) { void this.preload(); return false; }
    const parent = this.getParent();
    if (!parent?.isValid) return false;
    let node = this.active.get(id);
    if (node && !node.isValid) { this.active.delete(id); node = undefined; }
    if (!node) {
      node = this.pool.pop() ?? this.createNode();
      if (node.parent !== parent) { parent.addChild(node); node.setSiblingIndex(0); }
      this.active.set(id, node);
    }
    this.apply(node, kind, isEnemy);
    node.active = visible;
    node.setPosition(x, y, 0);
    return true;
  }

  /** Spine 已顯示或單位被移除：把替身收回池子。 */
  public hide(id: string): void {
    const node = this.active.get(id);
    if (!node) return;
    this.active.delete(id);
    if (!node.isValid) return;
    node.active = false;
    this.pool.push(node);
  }

  public has(id: string): boolean { return this.active.has(id); }

  public clear(): void {
    for (const id of Array.from(this.active.keys())) this.hide(id);
  }

  /** 戰場結束：銷毀池內與使用中的全部節點。 */
  public destroy(): void {
    this.clear();
    for (const node of this.pool) if (node.isValid) node.destroy();
    this.pool.length = 0;
    this.frame = null;
    this.loading = null;
  }

  private createNode(): Node {
    const node = new Node('ChibiPlaceholder');
    node.layer = this.layer();
    node.addComponent(UITransform).setAnchorPoint(0.5, 0); // 腳底中點對齊站位
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = this.frame;
    return node;
  }

  private apply(node: Node, kind: PlaceholderKind, isEnemy: boolean): void {
    const scale = kind === 'general' && isEnemy ? ENEMY_GENERAL_PLACEHOLDER_SCALE : 1;
    const height = PLACEHOLDER_HEIGHT_PX[kind] * scale;
    const size = this.frame?.originalSize;
    const width = size && size.height > 0 ? height * size.width / size.height : height * 0.5;
    const transform = node.getComponent(UITransform);
    if (transform) transform.setContentSize(width, height);
    const sprite = node.getComponent(Sprite);
    if (sprite) sprite.color = isEnemy ? ENEMY_TINT : PLAYER_TINT;
    node.setScale(isEnemy ? -1 : 1, 1, 1); // 敵方面向左
  }
}
