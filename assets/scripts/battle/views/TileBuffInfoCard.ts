/**
 * TileBuffInfoCard — 點空格子時，說明該 buff 格的增減、倍數與來源（PROG-2-10858，View 層）。
 *
 * 只保留一個節點重用：第一次需要時建立，之後只改文字與位置、切換顯示，不逐次 new／destroy。
 * 位置走根節點的相對比例：卡片寬高是固定像素，但錨點與上下翻轉只看根節點高度的比例，
 * 所以 812x375 與 1920x1080 都是卡在格子上方（空間不夠才翻到下方），不會整片蓋住格子本身。
 *
 * Unity 對照：一個掛在 UI Overlay 上的單例 Tooltip Panel，由外部給內容、自己只負責版面。
 */
import { Color, Graphics, Label, Node, UIOpacity, UITransform, Vec3, isValid } from 'cc';

export const TILE_BUFF_CARD = {
  width: 260,
  height: 132,
  /** 與格子錨點的間距，佔根節點高度的比例 */
  gapRatio: 0.1,
  /** 卡片邊緣離根節點邊緣的最小距離，佔根節點寬度的比例 */
  edgeRatio: 0.02,
} as const;

export interface TileBuffInfoLines {
  title: string;
  amount: string;
  effect: string;
  source: string;
  isDebuff: boolean;
}

const BG_FILL = new Color(12, 16, 24, 232);
const BORDER_GAIN = new Color(127, 232, 180, 255);
const BORDER_DEBUFF = new Color(190, 140, 255, 255);
const TITLE_COLOR = new Color(245, 240, 225, 255);
const AMOUNT_GAIN = new Color(127, 232, 180, 255);
const AMOUNT_DEBUFF = new Color(190, 140, 255, 255);
const BODY_COLOR = new Color(225, 225, 230, 255);
const SOURCE_COLOR = new Color(170, 170, 180, 255);

export class TileBuffInfoCard {
  private node: Node | null = null;
  private bg: Graphics | null = null;
  private titleLabel: Label | null = null;
  private amountLabel: Label | null = null;
  private effectLabel: Label | null = null;
  private sourceLabel: Label | null = null;
  private fade: UIOpacity | null = null;
  /** 目前顯示的格子 key（"lane,depth"）；沒有顯示時為空字串 */
  private shownKey = '';
  private readonly pos = new Vec3();

  /**
   * @param getRoot 卡片掛載的 UI 根節點（與標記同一層，座標系相同）
   * @param layer 節點所在圖層（與根節點一致）
   */
  constructor(
    private readonly getRoot: () => Node | null,
    private readonly getLayer: () => number,
  ) {}

  public get key(): string { return this.shownKey; }

  /** 顯示某格的說明；anchor 為該格標記的根節點座標（UI 座標，與根節點同系） */
  public show(key: string, anchor: Vec3, lines: TileBuffInfoLines): void {
    const root = this.getRoot();
    if (!root || !isValid(root)) return;
    this.ensure(root);
    if (!this.node) return;
    const rootTf = root.getComponent(UITransform);
    const rootW = rootTf?.width ?? 0;
    const rootH = rootTf?.height ?? 0;
    const color = lines.isDebuff ? BORDER_DEBUFF : BORDER_GAIN;

    this.drawBg(color);
    this.titleLabel!.string = lines.title;
    this.titleLabel!.color = TITLE_COLOR;
    this.amountLabel!.string = lines.amount;
    this.amountLabel!.color = lines.isDebuff ? AMOUNT_DEBUFF : AMOUNT_GAIN;
    this.effectLabel!.string = lines.effect;
    this.effectLabel!.color = BODY_COLOR;
    this.sourceLabel!.string = lines.source;
    this.sourceLabel!.color = SOURCE_COLOR;

    // 預設在格子上方；上方放不下（超出根節點上緣）就翻到下方，左右夾在根節點範圍內
    const half = TILE_BUFF_CARD.height / 2;
    const gap = rootH * TILE_BUFF_CARD.gapRatio;
    const topLimit = rootH / 2;
    let y = anchor.y + gap + half;
    if (y + half > topLimit) y = anchor.y - gap - half;
    const edge = rootW * TILE_BUFF_CARD.edgeRatio;
    const maxX = Math.max(0, rootW / 2 - TILE_BUFF_CARD.width / 2 - edge);
    const x = Math.min(maxX, Math.max(-maxX, anchor.x));
    this.node.setPosition(this.pos.set(x, y, 0));

    this.node.active = true;
    this.fade!.opacity = 255;
    this.shownKey = key;
    this.node.setSiblingIndex(this.node.parent ? this.node.parent.children.length - 1 : 0);
  }

  /** 收起卡片（節點保留重用）；key 若給了，只在目前顯示的正是那格時才收 */
  public hide(key?: string): void {
    if (key !== undefined && key !== this.shownKey) return;
    this.shownKey = '';
    if (this.node && isValid(this.node)) this.node.active = false;
  }

  private ensure(root: Node): void {
    if (this.node && isValid(this.node) && this.node.parent === root) return;
    const node = new Node('TileBuffInfoCard');
    node.layer = this.getLayer();
    node.addComponent(UITransform).setContentSize(TILE_BUFF_CARD.width, TILE_BUFF_CARD.height);
    this.fade = node.addComponent(UIOpacity);
    this.bg = node.addComponent(Graphics);
    root.addChild(node);
    this.node = node;
    this.titleLabel = this.makeLabel('Title', 22, 26, 0, 96, TILE_BUFF_CARD.width - 24, false);
    this.amountLabel = this.makeLabel('Amount', 26, 30, 0, 62, TILE_BUFF_CARD.width - 24, true);
    this.effectLabel = this.makeLabel('Effect', 17, 22, 0, 30, TILE_BUFF_CARD.width - 24, false);
    this.sourceLabel = this.makeLabel('Source', 14, 18, 0, -30, TILE_BUFF_CARD.width - 24, false);
    this.node.active = false;
  }

  private makeLabel(name: string, fontSize: number, lineHeight: number, x: number, y: number, width: number, bold: boolean): Label {
    const n = new Node(name);
    n.layer = this.getLayer();
    n.addComponent(UITransform).setContentSize(width, lineHeight * 2);
    n.setPosition(x, y, 0);
    this.node!.addChild(n);
    const label = n.addComponent(Label);
    label.fontSize = fontSize;
    label.lineHeight = lineHeight;
    label.isBold = bold;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK;
    label.enableWrapText = true;
    return label;
  }

  private drawBg(border: Color): void {
    const g = this.bg!;
    g.clear();
    const w = TILE_BUFF_CARD.width;
    const h = TILE_BUFF_CARD.height;
    g.fillColor = BG_FILL;
    g.roundRect(-w / 2, -h / 2, w, h, 12);
    g.fill();
    g.strokeColor = border;
    g.lineWidth = 2;
    g.roundRect(-w / 2, -h / 2, w, h, 12);
    g.stroke();
  }
}
