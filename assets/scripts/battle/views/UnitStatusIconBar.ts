// @spec-source → 見 docs/cross-reference-index.md；主戰場UI規格書 §3.2 頭頂狀態圖示（PROG-2-9399）
/**
 * UnitStatusIconBar — 單位頭頂資訊列右側的 buff／debuff 小圖示（View 層）。
 *
 * - 圖示以程式繪製：圓底＋一個中文字；增益金邊、減益紅紫邊，日後可換美術圖。
 * - 每個單位名牌只配 4 格圖示槽＋1 個「+N」標籤，需要時才建立，之後重用，不每幀 new。
 * - 只在狀態簽名改變時重畫；新增圖示時播放「放大再回彈」（約 0.2 秒）。
 * - StatusHaloPool：腳下光環（約 0.5 秒淡出）的節點池，全場共用。
 *
 * Unity 對照：Buff 圖示列的 HorizontalLayoutGroup＋對象池。
 */
import { Color, Graphics, Label, Layers, Node, Sprite, SpriteFrame, tween, Tween, UIOpacity, UITransform, Vec3, isValid } from 'cc';
import { setCacheModeDeferred } from '../../ui/core/LabelLayoutDeferral';
import { BADGE_ATLAS_SCALE, loadBadgeAtlasFrames } from '../../ui/shared/TroopTypeBadge';
import { BATTLE_DISC_FRAME, BATTLE_PX_FRAME, BATTLE_RING_FRAME, loadBattleBoxFrame, peekBattleBoxFrame } from '../../ui/components/BattleBoxSprite';
import {
  STATUS_ICON_DEFS,
  STATUS_ICON_MAX_VISIBLE,
  isNearStatusRow,
  STATUS_ICON_GAP,
  statusBadgeLocalRect,
  statusCompensation,
  statusDiscLayers,
  statusGlyphFontSize,
  type StatusIconEntry,
  type StatusLocalRect,
  type StatusIconKind,
  type UnitStatusIconList,
} from '../shared/UnitStatusIcons';
import type { LocalExtent } from '../shared/GeneralPlateAvoidance';
import { getBattleUiFeedback, statusBadgeTexts, type Rgba } from '../shared/BattleUiFeedback';
import { battleGlyphLabel } from '../shared/BattleLogLabel';
import { battleTr } from '../../core/managers/BattleTr';

/**
 * 圖示邊長（名牌座標）。名牌本身縮 0.7、再乘戰場透視，36 實際只剩約 22px、手機約 9px 看不清，
 * PROG-2-9436 放大到 48（實際約 30px）；名牌寬 180 只容得下 3 格，超過顯示「+N」。
 */
export const STATUS_ICON_SIZE = 48;
const ICON_SIZE = STATUS_ICON_SIZE;
/** 相鄰圖示間距（PROG-2-12792：由 3 拉到 20，字不再黏成一串；定義在 shared/UnitStatusIcons.ts） */
const ICON_GAP = STATUS_ICON_GAP;
/**
 * 狀態圓盤圖集戰前預熱開關（預設關）。開：戰前預載 TroopTypeBadge 圖集，圓盤第一格就走圖集、不先畫 Graphics 退路。
 * 關：行為與改前完全相同。由 UnitRenderer.prewarmTroopSpines 讀取。
 */
export const STATUS_DISC_PREWARM = false;
/** 「+N」溢位字的估計寬度（名牌座標），只用於部隊框避讓（PROG-2-9701） */
const OVERFLOW_TEXT_EST_WIDTH = 40;
const GLYPH_OUTLINE = new Color(20, 10, 20, 255);
/** 彈出動畫：放大到 1.35 再回彈到 1，共約 0.2 秒 */
const POP_UP_SEC = 0.09;
const POP_BACK_SEC = 0.11;
/** 光環：約 0.5 秒淡出 */
const HALO_SEC = 0.5;
const HALO_POOL_MAX = 8;

const BUFF_FILL = new Color(40, 60, 40, 235);
const BUFF_EDGE = new Color(255, 215, 90, 255);
const BUFF_TEXT = new Color(255, 240, 170, 255);
const DEBUFF_FILL = new Color(60, 24, 70, 235);
const DEBUFF_EDGE = new Color(200, 60, 80, 255);
const DEBUFF_TEXT = new Color(255, 170, 200, 255);

/**
 * 畫一個狀態圖示的圓底（增益金邊、減益紅紫邊）。頭頂圖示列與棋盤 buff 格（PROG-2-9411）共用，
 * 兩邊看起來才是同一套圖示。
 */
export function drawStatusIconDisc(g: Graphics, radius: number, isDebuff: boolean, tint: Color | null = null): void {
  g.fillColor = tint ? new Color(tint.r, tint.g, tint.b, 235) : isDebuff ? DEBUFF_FILL : BUFF_FILL;
  g.circle(0, 0, radius - 1);
  g.fill();
  // 邊框隨尺寸變粗：頭頂 48px 圖示約 3px，棋盤 44px 圖示約 2.75px
  g.lineWidth = Math.max(2, radius / 8);
  g.strokeColor = tint ?? (isDebuff ? DEBUFF_EDGE : BUFF_EDGE);
  g.circle(0, 0, radius - 1);
  g.stroke();
}

/**
 * 控場減益的固定色塊（PROG-2-12500）：暈紅、定琥珀、緩藍、奧義標記金；遠排只靠這個色塊辨識。
 * 其餘圖示維持增益金／減益紫。
 */
export const STATUS_SYMBOL_TINT: Partial<Record<StatusIconKind, Color>> = {
  stun: new Color(230, 60, 50, 255),
  rooted: new Color(230, 150, 40, 255),
  slow: new Color(70, 140, 230, 255),
  marked: new Color(214, 170, 40, 255),
};

/** 準星：外圈、四向短線、中心點；先描深色粗邊再畫白線，縮小後仍看得出來 */
export function drawCrosshair(g: Graphics, radius: number): void {
  const ring = radius * 0.5;
  for (const [color, width, dot] of [[GLYPH_OUTLINE, radius * 0.3, radius * 0.2], [Color.WHITE, radius * 0.15, radius * 0.12]] as const) {
    g.strokeColor = color;
    g.fillColor = color;
    g.lineWidth = width;
    g.circle(0, 0, ring);
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      g.moveTo(x * ring * 0.6, y * ring * 0.6);
      g.lineTo(x * radius * 0.82, y * radius * 0.82);
    }
    g.stroke();
    g.circle(0, 0, dot);
    g.fill();
  }
}

/**
 * 圖集白色圖染色成一個子節點（同名重用）。frame 為 null 時把同名節點藏起來，回 false，呼叫端退回 Graphics。
 * index 只在新建時生效，用來控制層序（圓盤要在字與準星的下面）。
 */
function paintWhiteShape(parent: Node, name: string, frame: SpriteFrame, color: Color, w: number, h: number, x: number, y: number, index = -1): void {
  let node = parent.getChildByName(name);
  if (!node) {
    node = new Node(name);
    node.layer = parent.layer;
    parent.addChild(node);
    node.addComponent(UITransform);
    if (index >= 0) node.setSiblingIndex(Math.min(index, parent.children.length - 1));
  }
  const sprite = node.getComponent(Sprite) ?? node.addComponent(Sprite);
  sprite.sizeMode = Sprite.SizeMode.CUSTOM;
  sprite.type = Sprite.Type.SIMPLE;
  sprite.spriteFrame = frame;
  sprite.color = color;
  node.getComponent(UITransform)!.setContentSize(w, h);
  node.setPosition(x, y, 0);
  node.active = true;
}

function hideNamed(parent: Node, names: readonly string[]): void {
  for (const name of names) {
    const node = parent.getChildByName(name);
    if (node) node.active = false;
  }
}

const DISC_SHAPES = ['DiscFill', 'DiscEdge'] as const;

/** 圓盤（填色＋邊框）用圖集白色圓盤與白色圓環染色；圖沒載到回 false（呼叫端退回 Graphics） */
function paintDiscAtlas(parent: Node, radius: number, isDebuff: boolean, tint: Color | null): boolean {
  const disc = peekBattleBoxFrame(BATTLE_DISC_FRAME);
  const ring = peekBattleBoxFrame(BATTLE_RING_FRAME);
  if (!disc || !ring) {
    hideNamed(parent, DISC_SHAPES);
    return false;
  }
  const d = 2 * (radius - 1);
  const fill = tint ? new Color(tint.r, tint.g, tint.b, 235) : isDebuff ? DEBUFF_FILL : BUFF_FILL;
  const edge = tint ?? (isDebuff ? DEBUFF_EDGE : BUFF_EDGE);
  paintWhiteShape(parent, 'DiscFill', disc, fill, d, d, 0, 0, 0);
  paintWhiteShape(parent, 'DiscEdge', ring, edge, d, d, 0, 0, 1);
  return true;
}

const CROSS_SHAPES = ['Ring', 'SpokeH0', 'SpokeH1', 'SpokeV0', 'SpokeV1', 'Dot'] as const;

/** 準星用圖集白色圖（圓環＋四向短線＋中心點），兩道：深色描邊、白色；圖沒載到回 false（呼叫端退回 Graphics） */
function paintCrosshairAtlas(parent: Node, radius: number): boolean {
  const ringF = peekBattleBoxFrame(BATTLE_RING_FRAME);
  const px = peekBattleBoxFrame(BATTLE_PX_FRAME);
  const dotF = peekBattleBoxFrame(BATTLE_DISC_FRAME);
  if (!ringF || !px || !dotF) {
    for (const pass of ['O', 'W']) hideNamed(parent, CROSS_SHAPES.map((n) => n + pass));
    return false;
  }
  const ring = radius * 0.5;
  for (const [pass, color, width, dot] of [['O', GLYPH_OUTLINE, radius * 0.3, radius * 0.2], ['W', Color.WHITE, radius * 0.15, radius * 0.12]] as const) {
    const dia = 2 * (ring + width / 2);
    paintWhiteShape(parent, `Ring${pass}`, ringF, color, dia, dia, 0, 0);
    // 四向短線：中心在 0.56 radius，長 0.52 radius（與 Graphics 版的 0.3～0.82 段相同）
    const mid = radius * 0.56;
    const len = radius * 0.52;
    paintWhiteShape(parent, `SpokeH0${pass}`, px, color, len, width, mid, 0);
    paintWhiteShape(parent, `SpokeH1${pass}`, px, color, len, width, -mid, 0);
    paintWhiteShape(parent, `SpokeV0${pass}`, px, color, width, len, 0, mid);
    paintWhiteShape(parent, `SpokeV1${pass}`, px, color, width, len, 0, -mid);
    paintWhiteShape(parent, `Dot${pass}`, dotF, color, dot * 2, dot * 2, 0, 0);
  }
  return true;
}

/** 圖示中央字的顏色 */
export function statusIconTextColor(isDebuff: boolean): Color {
  return isDebuff ? DEBUFF_TEXT : BUFF_TEXT;
}

/** 光環顏色：增益金、減益紫 */
export const STATUS_HALO_BUFF = new Color(255, 214, 90, 255);
export const STATUS_HALO_DEBUFF = new Color(176, 80, 230, 255);

interface IconSlot {
  /** 圓底節點（合批時在 bg 圖層下）；彈出動畫縮放它 */
  node: Node;
  /** 文字節點（合批時在 text 圖層下，與 node 同位置同縮放）；沒合批時就是 node 本身 */
  textNode: Node;
  /** 合批：圓底用徽章圖集的圓章精靈；沒合批用 Graphics 畫 */
  disc: Sprite | null;
  /** 合批：圖集 disc 還沒載到時的 Graphics 退路（PROG-2-12792）；載到後隱藏 */
  fallback: Graphics | null;
  graphics: Graphics | null;
  label: Label;
  /** 不寫字、改畫圖形的狀態（準星）；第一次用到才建立 */
  symbol: Graphics | null;
  /** 右下角剩餘回合數、右上角層數「×N」（PROG-2-9731）；字級顏色讀 data/battle-ui-feedback.json */
  turnsLabel: Label;
  stackLabel: Label;
  /** 目前畫的是哪一種；用來避免重複重畫 */
  drawnKey: string;
}

const toColor = (c: Rgba): Color => new Color(c[0], c[1], c[2], c[3]);

export interface StatusBarApplyResult {
  /** 是否有內容變動（簽名不同） */
  changed: boolean;
}

/** 合批用的兩個圖層代理（BadgeBatchLayers.proxyFor）：圓底進 bg、字進 text，同圖同材質的元素才連得起來（PROG-2-10274） */
export interface StatusBarLayers {
  bg: Node;
  text: Node;
}

/** 圖集圓章是金圈深底；減益用偏紅的相乘色把金圈染紅（增益維持原色）。 */
const DEBUFF_DISC_TINT = new Color(255, 120, 150, 255);

export class UnitStatusIconBar {
  private root: Node | null = null;
  private textRoot: Node | null = null;
  private readonly slots: IconSlot[] = [];
  private overflowLabel: Label | null = null;
  private lastSignature = '';
  /** 最近一次 apply 的參數；圖集圖晚到時用來重畫一次 */
  private lastApply: { list: UnitStatusIconList; worldScale: number; screenScale: number } | null = null;
  /** 圖集重畫的額度：圖缺檔時只重試一次，避免無限載入 */
  private atlasRetryBudget = 1;
  private atlasRetryQueued = false;
  /** 目前實際顯示中的 slot 對應種類，供彈出動畫找節點 */
  private shownKinds: string[] = [];
  /** 近排（有文字）與補償倍率；由 apply 依世界縮放算出 */
  private near = false;
  private comp = 1;

  /**
   * @param parent 名牌節點（labelNode）
   * @param startX 圖示列起點 x（名牌右緣之外）
   * @param y 圖示列中心 y
   */
  constructor(private readonly parent: Node, private readonly startX: number, private readonly y: number, private readonly layers: StatusBarLayers | null = null) {}

  /**
   * 依新清單更新圖示；簽名與版面（近排／補償）都相同才略過（事件驅動，不重畫）。
   * @param worldScale 名牌世界縮放（近排判斷用）
   * @param screenScale 名牌設計單位→螢幕 CSS px 倍率（補償用）
   */
  public apply(list: UnitStatusIconList, worldScale = 1, screenScale = 1): StatusBarApplyResult {
    const near = isNearStatusRow(worldScale);
    const comp = statusCompensation(screenScale, near);
    const key = `${list.signature}@${near ? 'n' : 'f'}${comp.toFixed(2)}`;
    this.lastApply = { list, worldScale, screenScale };
    if (key === this.lastSignature) return { changed: false };
    this.lastSignature = key;
    this.near = near;
    this.comp = comp;

    if (list.icons.length === 0 && !this.root) return { changed: true };
    const root = this.ensureRoot();
    root.active = list.icons.length > 0;
    if (this.textRoot) this.textRoot.active = root.active;
    root.setScale(comp, comp, 1);
    if (this.textRoot) this.textRoot.setScale(comp, comp, 1);

    this.shownKinds = [];
    for (let i = 0; i < STATUS_ICON_MAX_VISIBLE; i++) {
      const entry = list.icons[i];
      const slot = this.ensureSlot(i);
      if (!entry) { slot.node.active = false; continue; }
      slot.node.active = true;
      this.drawSlot(slot, entry);
      // 遠排只顯示色塊符號：文字與角標關掉
      slot.label.node.active = near && !STATUS_ICON_DEFS[entry.kind].symbol;
      if (!near) { slot.turnsLabel.node.active = false; slot.stackLabel.node.active = false; }
      this.shownKinds[i] = entry.kind;
    }

    const label = this.ensureOverflowLabel();
    if (list.overflow > 0) {
      label.string = list.overflowText;
      label.node.active = true;
      const x = this.startX + list.icons.length * (ICON_SIZE + ICON_GAP) + 8;
      label.node.setPosition(x, this.y, 0);
    } else {
      label.node.active = false;
    }
    return { changed: true };
  }

  /**
   * 圖示列在名牌本地座標的外框（PROG-2-9701），供部隊框避讓把圖示列算進去；沒有圖示時回傳 null。
   * 「+N」溢位字以約 40 寬估算。
   */
  public localExtent(): LocalExtent | null {
    if (!this.root || !isValid(this.root) || !this.root.active) return null;
    let count = 0;
    for (const kind of this.shownKinds) if (kind) count += 1;
    if (count === 0) return null;
    let right = this.startX + (count * (ICON_SIZE + ICON_GAP) - ICON_GAP) * this.comp;
    const overflow = this.overflowLabel;
    if (overflow && isValid(overflow.node) && overflow.node.active) right += 8 + OVERFLOW_TEXT_EST_WIDTH;
    const c = this.comp;
    return { left: this.startX * c, right, top: (this.y + ICON_SIZE / 2) * c, bottom: (this.y - ICON_SIZE / 2) * c };
  }

  /** 讓指定種類（或全部）的圖示做「放大再回彈」；種類不在畫面上時略過 */
  public pop(kinds: readonly string[] | null): void {
    for (let i = 0; i < this.shownKinds.length; i++) {
      const kind = this.shownKinds[i];
      if (!kind) continue;
      if (kinds && kinds.indexOf(kind) < 0) continue;
      const slot = this.slots[i];
      if (!slot || !isValid(slot.node)) continue;
      for (const node of slot.textNode === slot.node ? [slot.node] : [slot.node, slot.textNode]) {
        Tween.stopAllByTarget(node);
        node.setScale(0.3, 0.3, 1);
        tween(node)
          .to(POP_UP_SEC, { scale: new Vec3(1.35, 1.35, 1) })
          .to(POP_BACK_SEC, { scale: new Vec3(1, 1, 1) })
          .start();
      }
    }
  }

  private ensureRoot(): Node {
    if (this.root && isValid(this.root)) return this.root;
    const node = new Node('StatusIcons');
    node.layer = this.parent.layer;
    (this.layers ? this.layers.bg : this.parent).addChild(node);
    this.root = node;
    if (this.layers) {
      const textRoot = new Node('StatusIconsText');
      textRoot.layer = this.parent.layer;
      this.layers.text.addChild(textRoot);
      this.textRoot = textRoot;
    }
    return node;
  }

  private ensureSlot(index: number): IconSlot {
    const existing = this.slots[index];
    if (existing) return existing;
    const root = this.ensureRoot();
    const node = new Node(`StatusIcon_${index}`);
    node.layer = this.parent.layer;
    root.addChild(node);
    node.addComponent(UITransform).setContentSize(ICON_SIZE, ICON_SIZE);
    const slotPos = new Vec3(this.startX + ICON_SIZE / 2 + index * (ICON_SIZE + ICON_GAP), this.y, 0);
    node.setPosition(slotPos);
    let graphics: Graphics | null = null;
    let disc: Sprite | null = null;
    let fallback: Graphics | null = null;
    let textHolder = node;
    if (this.layers && this.textRoot) {
      // 合批：圓底用圖集圓章（2 倍解析度、節點縮 0.5 還原）；字放在 text 圖層下同位置的另一個節點
      // 圖集還沒載到時用 fallback 的 Graphics 畫底盤（PROG-2-12792），載到後隱藏
      const fallbackNode = new Node('DiscFallback');
      fallbackNode.layer = this.parent.layer;
      node.addChild(fallbackNode);
      fallbackNode.addComponent(UITransform).setContentSize(ICON_SIZE, ICON_SIZE);
      fallback = fallbackNode.addComponent(Graphics);
      const discNode = new Node('Disc');
      discNode.layer = this.parent.layer;
      node.addChild(discNode);
      discNode.setScale(BADGE_ATLAS_SCALE, BADGE_ATLAS_SCALE, 1);
      discNode.addComponent(UITransform).setContentSize(ICON_SIZE / BADGE_ATLAS_SCALE, ICON_SIZE / BADGE_ATLAS_SCALE);
      const sprite = discNode.addComponent(Sprite);
      disc = sprite;
      sprite.type = Sprite.Type.SIMPLE;
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      void loadBadgeAtlasFrames().then((frames) => {
        if (!frames || !isValid(discNode)) return;
        sprite.spriteFrame = frames.disc;
        discNode.active = true;
        if (isValid(fallbackNode)) fallbackNode.active = false;
      });
      textHolder = new Node(`StatusIconText_${index}`);
      textHolder.layer = this.parent.layer;
      this.textRoot.addChild(textHolder);
      textHolder.addComponent(UITransform).setContentSize(ICON_SIZE, ICON_SIZE);
      textHolder.setPosition(slotPos);
    } else {
      graphics = node.addComponent(Graphics);
    }

    const textNode = new Node('Glyph');
    textNode.layer = this.parent.layer;
    textHolder.addChild(textNode);
    textNode.addComponent(UITransform).setContentSize(ICON_SIZE, ICON_SIZE);
    const label = textNode.addComponent(Label);
    label.string = '';
    label.fontSize = statusGlyphFontSize();
    label.lineHeight = ICON_SIZE;
    label.isBold = true;
    label.enableOutline = true;
    label.outlineColor = GLYPH_OUTLINE;
    label.outlineWidth = 2;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.NONE;

    if (this.layers) setCacheModeDeferred(label, Label.CacheMode.BITMAP);
    const turnsLabel = this.makeBadgeLabel(textHolder, 'Turns', Label.HorizontalAlign.RIGHT, statusBadgeLocalRect('turns'));
    const stackLabel = this.makeBadgeLabel(textHolder, 'Stacks', Label.HorizontalAlign.RIGHT, statusBadgeLocalRect('stack'));
    const slot: IconSlot = { node, textNode: textHolder, disc, fallback, graphics, label, symbol: null, turnsLabel, stackLabel, drawnKey: '' };
    this.slots[index] = slot;
    return slot;
  }

  /** 圖示外側角落的小字（回合數在盤下緣、層數在盤上緣，右對齊）：框在盤外、不與字重疊；沒有內容時節點關掉 */
  private makeBadgeLabel(parent: Node, name: string, align: number, rect: StatusLocalRect): Label {
    const node = new Node(name);
    node.layer = this.parent.layer;
    parent.addChild(node);
    node.addComponent(UITransform).setContentSize(rect.w, rect.h);
    node.setPosition(rect.x + rect.w / 2, rect.y + rect.h / 2, 0);
    const label = node.addComponent(Label);
    label.string = ''; // Label 預設字串是 "label"，點陣快取先畫出來會漏字（PROG-2-10289）
    label.lineHeight = rect.h;
    label.isBold = true;
    label.enableOutline = true;
    label.horizontalAlign = align;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.NONE;
    node.active = false;
    if (this.layers) setCacheModeDeferred(label, Label.CacheMode.BITMAP);
    return label;
  }

  /** 角標：層數 ≥2 顯示「×N」、剩餘回合數顯示數字；字級顏色每次簽名改變時套用（設定檔載入後才生效） */
  private applyBadges(slot: IconSlot, entry: StatusIconEntry): void {
    const cfg = getBattleUiFeedback().statusBadge;
    const texts = statusBadgeTexts(entry.stacks, entry.turns, cfg.stackPrefix);
    const set = (label: Label, text: string, size: number, color: Rgba): void => {
      label.node.active = text.length > 0;
      if (!text) return;
      label.string = text;
      label.fontSize = size;
      label.color = toColor(color);
      label.outlineColor = toColor(cfg.outlineColor);
      label.outlineWidth = cfg.outlineWidth;
    };
    set(slot.turnsLabel, texts.turns, cfg.turnsFontSize, cfg.turnsColor);
    set(slot.stackLabel, texts.stack, cfg.stackFontSize, cfg.stackColor);
  }

  private ensureOverflowLabel(): Label {
    if (this.overflowLabel && isValid(this.overflowLabel.node)) return this.overflowLabel;
    const root = this.ensureRoot();
    const node = new Node('StatusOverflow');
    node.layer = this.parent.layer;
    (this.textRoot ?? root).addChild(node);
    node.addComponent(UITransform).setContentSize(40, ICON_SIZE);
    const label = node.addComponent(Label);
    label.fontSize = 28;
    label.lineHeight = ICON_SIZE;
    label.isBold = true;
    label.enableOutline = true;
    label.outlineColor = GLYPH_OUTLINE;
    label.outlineWidth = 2;
    label.color = new Color(255, 255, 255, 255);
    label.horizontalAlign = Label.HorizontalAlign.LEFT;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.NONE;
    node.active = false;
    if (this.layers) setCacheModeDeferred(label, Label.CacheMode.BITMAP);
    this.overflowLabel = label;
    return label;
  }

  private drawSlot(slot: IconSlot, entry: StatusIconEntry): void {
    this.applyBadges(slot, entry);
    const key = `${entry.kind}`;
    if (slot.drawnKey === key) return;
    slot.drawnKey = key;
    const tint = STATUS_SYMBOL_TINT[entry.kind] ?? null;
    let atlasOk = true;
    if (slot.graphics) {
      // 沒合批：圓盤改用圖集白圖染色；圖沒載到就退回 Graphics 原畫法
      slot.graphics.clear();
      if (!paintDiscAtlas(slot.node, ICON_SIZE / 2, entry.isDebuff, tint)) {
        atlasOk = false;
        drawStatusIconDisc(slot.graphics, ICON_SIZE / 2, entry.isDebuff, tint);
      }
    }
    if (slot.disc) slot.disc.color = tint ?? (entry.isDebuff ? DEBUFF_DISC_TINT : Color.WHITE);
    if (slot.disc && slot.fallback) {
      // 圖集 disc 沒載到就畫 Graphics 底盤；載到後只留圖集那層（不留雙層）
      const shown = statusDiscLayers(!!slot.disc.spriteFrame);
      slot.disc.node.active = shown.atlas;
      slot.fallback.node.active = shown.fallback;
      if (shown.fallback) {
        slot.fallback.clear();
        drawStatusIconDisc(slot.fallback, ICON_SIZE / 2, entry.isDebuff, tint);
      }
    }
    slot.label.string = battleGlyphLabel(entry.glyph, battleTr);
    slot.label.color = statusIconTextColor(entry.isDebuff);
    const symbol = STATUS_ICON_DEFS[entry.kind].symbol;
    if (symbol && !slot.symbol) {
      const node = new Node('Symbol');
      node.layer = this.parent.layer;
      slot.textNode.addChild(node);
      // 壓在回合數之下；圓盤子節點在最下層，準星要疊在圓盤之上
      node.setSiblingIndex(slot.textNode.children.filter((c) => c.name.startsWith('Disc')).length);
      node.addComponent(UITransform).setContentSize(ICON_SIZE, ICON_SIZE);
      slot.symbol = node.addComponent(Graphics);
    }
    if (slot.symbol) {
      slot.symbol.node.active = !!symbol;
      if (symbol) {
        slot.symbol.clear();
        if (!paintCrosshairAtlas(slot.symbol.node, ICON_SIZE / 2)) {
          atlasOk = false;
          drawCrosshair(slot.symbol, ICON_SIZE / 2);
        }
      }
    }
    if (atlasOk) this.atlasRetryBudget = 1;
    else this.scheduleAtlasRetry();
  }

  /** 圖集圖還在載入時先畫 Graphics；圖載好後重畫一次（只重試一輪，圖缺檔不會一直重載） */
  private scheduleAtlasRetry(): void {
    if (this.atlasRetryBudget <= 0 || this.atlasRetryQueued) return;
    this.atlasRetryBudget -= 1;
    this.atlasRetryQueued = true;
    void Promise.all([BATTLE_DISC_FRAME, BATTLE_RING_FRAME, BATTLE_PX_FRAME].map((path) => loadBattleBoxFrame(path))).then(() => {
      // 等 peek 的快取寫入之後再重畫（同一張圖的兩條載入鏈，順序不保證）
      setTimeout(() => {
        this.atlasRetryQueued = false;
        const last = this.lastApply;
        if (!last || !this.root || !isValid(this.root)) return;
        for (const slot of this.slots) if (slot) slot.drawnKey = '';
        this.lastSignature = '';
        this.apply(last.list, last.worldScale, last.screenScale);
      }, 0);
    });
  }
}

/** 腳下光環節點池：增益金、減益紫；播完回收，不反覆 new／destroy */
export class StatusHaloPool {
  private readonly free: Node[] = [];
  private active = 0;

  constructor(private readonly getRoot: () => Node | null, private readonly getLayer: () => number = () => Layers.Enum.UI_2D) {}

  /** 在 UI 根節點座標 (x, y) 放一圈光環 */
  public play(x: number, y: number, isDebuff: boolean): void {
    const root = this.getRoot();
    if (!root || !isValid(root)) return;
    if (this.active >= HALO_POOL_MAX) return; // 同時太多就略過，避免低階手機負擔
    const node = this.acquire(root);
    const color = isDebuff ? STATUS_HALO_DEBUFF : STATUS_HALO_BUFF;
    const g = node.getComponent(Graphics)!;
    g.clear();
    g.lineWidth = 4;
    g.strokeColor = color;
    g.ellipse(0, 0, 34, 14);
    g.stroke();
    g.fillColor = new Color(color.r, color.g, color.b, 60);
    g.ellipse(0, 0, 34, 14);
    g.fill();

    const opacity = node.getComponent(UIOpacity)!;
    opacity.opacity = 255;
    node.setPosition(x, y, 0);
    node.setScale(0.6, 0.6, 1);
    node.active = true;
    node.setSiblingIndex(0); // 壓在名牌與圖示之下
    this.active++;

    Tween.stopAllByTarget(node);
    Tween.stopAllByTarget(opacity);
    tween(node).to(HALO_SEC, { scale: new Vec3(1.4, 1.4, 1) }, { easing: 'quadOut' }).start();
    tween(opacity)
      .to(HALO_SEC, { opacity: 0 })
      .call(() => this.release(node))
      .start();
  }

  private acquire(root: Node): Node {
    const reuse = this.free.pop();
    if (reuse && isValid(reuse)) {
      if (reuse.parent !== root) root.addChild(reuse);
      return reuse;
    }
    const node = new Node('StatusHalo');
    node.layer = this.getLayer();
    root.addChild(node);
    node.addComponent(UITransform).setContentSize(80, 40);
    node.addComponent(Graphics);
    node.addComponent(UIOpacity);
    return node;
  }

  private release(node: Node): void {
    this.active = Math.max(0, this.active - 1);
    if (!isValid(node)) return;
    node.active = false;
    this.free.push(node);
  }
}
