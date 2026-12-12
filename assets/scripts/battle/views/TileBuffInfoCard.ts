/**
 * TileBuffInfoCard — 點空格子時，說明該 buff 格的增減、倍數與來源（PROG-2-10858，View 層）。
 *
 * 只保留一個節點重用：第一次需要時建立，之後只改文字與位置、切換顯示，不逐次 new／destroy。
 * 位置走根節點的相對比例（純函式 computeTileBuffCardPlacement）：優先格子上方，放不下改下方／側邊，
 * 並避開頂列兵力條與常駐提示；底板高度涵蓋四行文字，812x375 與 1920x1080 都成立。
 *
 * Unity 對照：一個掛在 UI Overlay 上的單例 Tooltip Panel，由外部給內容、自己只負責版面。
 */
import { Color, Graphics, Label, Node, UIOpacity, UITransform, Vec3, isValid } from 'cc';

export const TILE_BUFF_CARD = {
  width: 260,
  /** 四行（標題、倍數、說明、來源）各自的高度，由上往下排；底板高度由此加總，內容必在底板內 */
  rowHeights: [26, 30, 40, 36] as readonly number[],
  /** 行與行的間距、底板上下內距 */
  rowGap: 4,
  padding: 12,
  /** 與格子錨點的間距，佔根節點高度的比例 */
  gapRatio: 0.1,
  /** 左右並排時與格子錨點的水平間距，佔根節點寬度的比例 */
  sideGapRatio: 0.06,
  /** 卡片邊緣離根節點邊緣的最小距離，佔根節點寬度的比例 */
  edgeRatio: 0.02,
  /** 卡片整體縮放 = 根節點高度 / 參考高度，夾在下限與 1 之間（小畫面縮小、不放大） */
  refHeight: 540,
  minScale: 0.6,
  /** 頂列兵力條與常駐提示佔據的上緣範圍，佔根節點高度的比例（卡片不可蓋進這段） */
  topReserveRatio: 0.26,
  /** 下緣保留，佔根節點高度的比例 */
  bottomReserveRatio: 0.02,
} as const;

/** 底板總高 = 上下內距 + 各行高 + 行距；四行都在這個範圍內 */
export function tileBuffCardHeight(): number {
  const rows = TILE_BUFF_CARD.rowHeights;
  const sum = rows.reduce((a, b) => a + b, 0);
  return TILE_BUFF_CARD.padding * 2 + sum + TILE_BUFF_CARD.rowGap * (rows.length - 1);
}

/** 各行中心的 y（卡片本地座標，卡片中心為原點，由上往下） */
export function tileBuffCardRowCenters(): number[] {
  const h = tileBuffCardHeight();
  const out: number[] = [];
  let top = h / 2 - TILE_BUFF_CARD.padding;
  for (const rh of TILE_BUFF_CARD.rowHeights) {
    out.push(top - rh / 2);
    top -= rh + TILE_BUFF_CARD.rowGap;
  }
  return out;
}

export type TileBuffCardSide = 'above' | 'below' | 'right' | 'left';

export interface TileBuffCardPlacement { x: number; y: number; side: TileBuffCardSide; scale: number }

/** 卡片縮放：依根節點高度的比例 */
export function tileBuffCardScale(rootH: number): number {
  return Math.min(1, Math.max(TILE_BUFF_CARD.minScale, rootH / TILE_BUFF_CARD.refHeight));
}

/**
 * 純函式：算卡片中心位置（根節點座標，原點在根節點中心）。
 * 優先放格子上方，其次下方、右側、左側；第一個完整落在「可視範圍」內者勝，
 * 可視範圍 = 根節點扣掉頂列／常駐提示保留帶與下緣保留帶。都放不下就夾進可視範圍（以下方為準）。
 */
export function computeTileBuffCardPlacement(rootW: number, rootH: number, ax: number, ay: number): TileBuffCardPlacement {
  const scale = tileBuffCardScale(rootH);
  const w = TILE_BUFF_CARD.width * scale;
  const h = tileBuffCardHeight() * scale;
  const edge = rootW * TILE_BUFF_CARD.edgeRatio;
  const minX = -rootW / 2 + edge + w / 2;
  const maxX = rootW / 2 - edge - w / 2;
  const topLimit = rootH / 2 - rootH * TILE_BUFF_CARD.topReserveRatio;
  const bottomLimit = -rootH / 2 + rootH * TILE_BUFF_CARD.bottomReserveRatio;
  const clampX = (x: number): number => (minX > maxX ? 0 : Math.min(maxX, Math.max(minX, x)));
  const clampY = (y: number): number => {
    const lo = bottomLimit + h / 2;
    const hi = topLimit - h / 2;
    return lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, y));
  };
  const gap = rootH * TILE_BUFF_CARD.gapRatio;
  const sideGap = rootW * TILE_BUFF_CARD.sideGapRatio;
  const fitsY = (y: number): boolean => y + h / 2 <= topLimit && y - h / 2 >= bottomLimit;
  const fitsX = (x: number): boolean => x >= minX && x <= maxX;

  const aboveY = ay + gap + h / 2;
  if (fitsY(aboveY)) return { x: clampX(ax), y: aboveY, side: 'above', scale };
  const belowY = ay - gap - h / 2;
  if (fitsY(belowY)) return { x: clampX(ax), y: belowY, side: 'below', scale };
  const rightX = ax + sideGap + w / 2;
  if (fitsX(rightX)) return { x: rightX, y: clampY(ay), side: 'right', scale };
  const leftX = ax - sideGap - w / 2;
  if (fitsX(leftX)) return { x: leftX, y: clampY(ay), side: 'left', scale };
  return { x: clampX(ax), y: clampY(belowY), side: 'below', scale };
}

/** 點一下的最大位移（螢幕像素）；超過視為拖曳，不開格子說明 */
export const TILE_BUFF_TAP_SLOP_PX = 14;

/** 點格判斷的輸入（BattleUIBridge 收集後交給純函式決定） */
export interface TileBuffTapInput {
  /** 按下位置；沒有（只收到放開）時不處理 */
  press: { x: number; y: number } | null;
  release: { x: number; y: number };
  slopPx: number;
  /** 放置／選目標／回合推進／單挑／奧義演出中：不處理 */
  flowBusy: boolean;
  /** 點到的是否為棋盤格（射線有命中） */
  onBoardCell: boolean;
  /** 該格是否有 buff 格 */
  cellHasBuff: boolean;
  /** 該格是否已有單位（吃到或站著） */
  cellOccupied: boolean;
  /** 點到可互動 UI（按鈕、會擋輸入的面板或彈窗）；惰性求值，只在短點擊時才呼叫 */
  onUi: () => boolean;
}

/** ignore：不動卡片；hide：收起卡片；show：顯示該格說明 */
export type TileBuffTapAction = 'ignore' | 'hide' | 'show';

/**
 * 純函式：決定這次點擊對 buff 格小卡要做什麼（PROG-2-10858；PROG-2-11116 補收起時機）。
 * 拖曳（位移超過點擊範圍）與沒有按下位置時不動卡片；短點擊若落在流程忙碌中、可互動 UI 上，
 * 或不是可說明的 buff 空格，一律收起小卡。
 */
export function decideTileBuffTap(input: TileBuffTapInput): TileBuffTapAction {
  if (!input.press) return 'ignore';
  if (Math.hypot(input.release.x - input.press.x, input.release.y - input.press.y) > input.slopPx) return 'ignore';
  if (input.flowBusy || input.onUi()) return 'hide';
  if (!input.onBoardCell || !input.cellHasBuff || input.cellOccupied) return 'hide';
  return 'show';
}

/** 可掛點擊監聽的最小節點介面（正式是 cc.Node，測試用假節點） */
export interface UiTapSource {
  isValid?: boolean;
  on(type: string, callback: () => void): unknown;
  off(type: string, callback: () => void): unknown;
}

/**
 * 監看一批可互動 UI 節點的點擊（PROG-2-11116）。Cocos 的 UI 節點會吃掉觸控，全域 input 收不到，
 * 所以小卡顯示期間要直接掛在這些節點上。只能傳入本來就會接觸控的節點（Button、BlockInputEvents），
 * 否則會改變原本的點擊命中。回傳取消監看的函式。
 */
export function watchUiTaps(sources: UiTapSource[], eventType: string, onTap: () => void): () => void {
  const listener = () => onTap();
  for (const source of sources) source.on(eventType, listener);
  return () => {
    for (const source of sources) {
      if (source.isValid !== false) source.off(eventType, listener);
    }
  };
}

/** 純函式：點的是否為「空地格」（棋盤格、無 buff、無單位）；只有這種格才顯示地形效果說明 */
export function isEmptyTerrainTap(input: Pick<TileBuffTapInput, 'onBoardCell' | 'cellHasBuff' | 'cellOccupied'>): boolean {
  return input.onBoardCell && !input.cellHasBuff && !input.cellOccupied;
}

/** 純函式：點是否落在矩形內（含邊界） */
export function pointInRect(x: number, y: number, r: { x: number; y: number; width: number; height: number }): boolean {
  return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
}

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

    // 位置由純函式算：上方→下方→右側→左側，並避開頂列與常駐提示、夾在可視範圍內
    const p = computeTileBuffCardPlacement(rootW, rootH, anchor.x, anchor.y);
    this.node.setPosition(p.x, p.y, 0);
    this.node.setScale(p.scale, p.scale, 1);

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
    node.addComponent(UITransform).setContentSize(TILE_BUFF_CARD.width, tileBuffCardHeight());
    this.fade = node.addComponent(UIOpacity);
    this.bg = node.addComponent(Graphics);
    root.addChild(node);
    this.node = node;
    const ys = tileBuffCardRowCenters();
    const rh = TILE_BUFF_CARD.rowHeights;
    const lw = TILE_BUFF_CARD.width - TILE_BUFF_CARD.padding * 2;
    this.titleLabel = this.makeLabel('Title', 22, 26, 0, ys[0], lw, rh[0], false);
    this.amountLabel = this.makeLabel('Amount', 26, 30, 0, ys[1], lw, rh[1], true);
    this.effectLabel = this.makeLabel('Effect', 17, 20, 0, ys[2], lw, rh[2], false);
    this.sourceLabel = this.makeLabel('Source', 14, 17, 0, ys[3], lw, rh[3], false);
    this.node.active = false;
  }

  private makeLabel(name: string, fontSize: number, lineHeight: number, x: number, y: number, width: number, height: number, bold: boolean): Label {
    const n = new Node(name);
    n.layer = this.getLayer();
    n.addComponent(UITransform).setContentSize(width, height);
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
    const h = tileBuffCardHeight();
    g.fillColor = BG_FILL;
    g.roundRect(-w / 2, -h / 2, w, h, 12);
    g.fill();
    g.strokeColor = border;
    g.lineWidth = 2;
    g.roundRect(-w / 2, -h / 2, w, h, 12);
    g.stroke();
  }
}
