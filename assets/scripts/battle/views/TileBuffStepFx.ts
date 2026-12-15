import { Color, Graphics, JsonAsset, Label, Node, UITransform, Vec3, isValid, resources } from 'cc';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import {
  DEFAULT_TILE_BUFF_STEP_FX_CONFIG,
  acquirePoolSlot,
  parseTileBuffStepFxConfig,
  stepFxBumpScale,
  stepFxParticleAt,
  stepFxRing,
  stepFxStaticFrame,
  stepFxToneOf,
  type StepFxParticle,
  type TileBuffStepFxConfig,
} from '../shared/TileBuffStepFxMath';
import type { TileBuffBadge } from '../shared/TileBuffBadge';

export type { TileBuffStepFxConfig };

interface Slot {
  node: Node;
  g: Graphics;
  labelNode: Node;
  label: Label;
  busy: boolean;
  elapsed: number;
  x: number;
  y: number;
  seed: number;
  tone: 'gain' | 'loss';
  /** 踏入當下取的長度基準（UI 座標），播放期間固定，update 不再重取 */
  unit: number;
  /** 踏入當下的減少動態偏好：true 只畫靜態光環與倍數字 */
  calm: boolean;
}

let loaded: TileBuffStepFxConfig | null = null;
let loading = false;
const particleScratch: StepFxParticle = { x: 0, y: 0, alpha: 0, radius: 0 };
/** 粒子參數暫存：draw 每幀重用，不每幀配置 */
const particleOptsScratch = { speedPx: 0, gravityPx: 0, radiusPx: 0, spreadX: 0, spreadY: 0 };
const colorCache = new Map<string, Color>();
const colorScratch = Array.from({ length: 8 }, () => new Color());
let colorScratchIdx = 0;

/**
 * 讀 resources/data/tile-buff-step-fx.json（只讀一次，逐欄解析）。
 * 還沒讀到、讀取失敗、內容壞掉時都回傳預設值，不略過特效；讀到後自動換成設定檔數值。
 * TileBuffMarkers 建構時先呼叫一次預載，第一次踏入前通常已讀好。
 */
export function getTileBuffStepFxConfig(): TileBuffStepFxConfig {
  if (!loaded && !loading) {
    loading = true;
    resources.load('data/tile-buff-step-fx', JsonAsset, (err, asset) => {
      // 失敗也標成已載入（用預設值），避免每次踏入都重試讀檔
      loaded = parseTileBuffStepFxConfig(!err && asset ? asset.json : null);
    });
  }
  return loaded ?? (DEFAULT_TILE_BUFF_STEP_FX_CONFIG as TileBuffStepFxConfig);
}

/** 回傳暫存顏色（輪流使用 8 個物件，不每幀配置）；只能立刻拿去設色 */
function hexColor(hex: string, alpha: number): Color {
  let base = colorCache.get(hex);
  if (!base) {
    const v = parseInt(hex.slice(1), 16);
    base = new Color((v >> 16) & 255, (v >> 8) & 255, v & 255, 255);
    colorCache.set(hex, base);
  }
  const out = colorScratch[colorScratchIdx = (colorScratchIdx + 1) % colorScratch.length];
  out.set(base.r, base.g, base.b, Math.max(0, Math.min(255, Math.round(alpha * 255))));
  return out;
}

export class TileBuffStepFx {
  private readonly slots: Slot[] = [];

  /**
   * @param getParent 掛載的父節點（建議用地面層：壓在單位底下，與格子標記同一座標系）
   * @param getLayer 節點 layer
   * @param getUnit 長度基準（格面半寬，UI 座標；每次踏入取一次，取不到由呼叫端退預設）；光環、粒子、字級都是它的比例，不寫死像素
   */
  constructor(
    private readonly getParent: () => Node | null,
    private readonly getLayer: () => number,
    private readonly getUnit: () => number,
  ) {}

  /** 部隊踏入格子的當下呼叫。pos 為格子在 UI（根節點）座標系的位置。 */
  public play(pos: Vec3, badge: TileBuffBadge): void {
    const cfg = getTileBuffStepFxConfig();
    const parent = this.getParent();
    if (!parent || !isValid(parent)) return;
    const unit = this.unit();
    const slot = this.acquire(cfg, parent);
    slot.node.getComponent(UITransform)?.setContentSize(unit * cfg.boxRatio, unit * cfg.boxRatio);
    slot.labelNode.getComponent(UITransform)?.setContentSize(unit * cfg.label.widthRatio, unit * cfg.label.heightRatio);
    slot.label.fontSize = Math.max(8, Math.round(unit * cfg.label.fontRatio));
    slot.label.lineHeight = Math.round(slot.label.fontSize * 1.13);
    slot.x = pos.x;
    slot.y = pos.y;
    slot.seed = Math.round(pos.x) * 7 + Math.round(pos.y) * 13;
    slot.tone = stepFxToneOf(badge.isDebuff);
    slot.unit = unit;
    slot.calm = loadReduceMotionPref(); // 減少動態：照樣標示，但改靜態呈現（PROG-2-11203）
    slot.elapsed = 0;
    slot.busy = true;
    slot.node.setPosition(pos.x, pos.y, 0);
    slot.node.setScale(1, 1, 1);
    slot.label.string = badge.amountText;
    slot.label.color = hexColor(cfg[slot.tone].text, 1);
    slot.labelNode.setPosition(0, 0, 0);
    slot.labelNode.setScale(1, 1, 1);
    slot.node.active = true;
    slot.labelNode.active = true;
    this.draw(slot, cfg, 0, unit);
  }

  /** 每幀推進播放中的特效；播完就收起來 */
  public update(dt: number): void {
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (step === 0) return;
    const cfg = getTileBuffStepFxConfig();
    for (const slot of this.slots) {
      if (!slot.busy || !isValid(slot.node)) continue;
      slot.elapsed += step;
      if (slot.elapsed >= cfg.durationSec) {
        this.hide(slot);
        continue;
      }
      this.draw(slot, cfg, slot.elapsed, slot.unit);
    }
  }

  /** 換場／重開戰鬥：全部收起來（節點保留重用） */
  public clear(): void {
    for (const slot of this.slots) this.hide(slot);
  }

  private unit(): number {
    const u = this.getUnit();
    return Number.isFinite(u) && u > 0 ? u : 60;
  }

  /** 取槽：已銷毀的節點（換場後地面層被清掉）由 acquirePoolSlot 移出陣列，再重建新的 */
  private acquire(cfg: TileBuffStepFxConfig, parent: Node): Slot {
    const slot = acquirePoolSlot(
      this.slots,
      cfg.poolMax,
      s => isValid(s.node),
      s => s.busy,
      s => s.elapsed,
      () => this.createSlot(parent),
    );
    if (slot.node.parent !== parent) parent.addChild(slot.node);
    slot.node.setSiblingIndex(parent.children.length - 1);
    return slot;
  }

  private createSlot(parent: Node): Slot {
    const layer = this.getLayer();
    const node = new Node('TileBuffStepFx');
    node.layer = layer;
    node.addComponent(UITransform);
    const g = node.addComponent(Graphics);
    parent.addChild(node);

    const labelNode = new Node('StepFxAmount');
    labelNode.layer = layer;
    labelNode.addComponent(UITransform);
    node.addChild(labelNode);
    const label = labelNode.addComponent(Label);
    label.isBold = true;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.NONE;

    const slot: Slot = { node, g, labelNode, label, busy: false, elapsed: 0, x: 0, y: 0, seed: 0, tone: 'gain', unit: 60, calm: false };
    node.active = false;
    return slot;
  }

  private draw(slot: Slot, cfg: TileBuffStepFxConfig, elapsed: number, unit: number): void {
    const k = elapsed / cfg.durationSec;
    const tone = cfg[slot.tone];
    const g = slot.g;
    g.clear();

    if (slot.calm) {
      const still = stepFxStaticFrame(k, cfg.ring.startRatio * unit, cfg.ring.endRatio * unit, cfg.label.fadeStartK);
      g.lineWidth = Math.max(1, cfg.ring.lineWidthRatio * unit);
      g.strokeColor = hexColor(tone.ring, still.alpha * 0.9);
      g.ellipse(0, 0, still.radius, still.radius * cfg.ring.ry);
      g.stroke();
      slot.labelNode.setPosition(0, cfg.label.riseRatio * unit, 0);
      slot.label.color = hexColor(tone.text, still.alpha);
      return;
    }

    // 格面光環（橢圓，貼地）
    const ring = stepFxRing(k, cfg.ring.startRatio * unit, cfg.ring.endRatio * unit);
    g.lineWidth = Math.max(1, cfg.ring.lineWidthRatio * unit);
    g.strokeColor = hexColor(tone.ring, ring.alpha * 0.9);
    g.ellipse(0, 0, ring.radius, ring.radius * cfg.ring.ry);
    g.stroke();

    // 噴出粒子
    const opts = particleOptsScratch;
    opts.speedPx = cfg.particles.speedRatio * unit;
    opts.gravityPx = cfg.particles.gravityRatio * unit;
    opts.radiusPx = cfg.particles.radiusRatio * unit;
    opts.spreadX = cfg.particles.spreadX;
    opts.spreadY = cfg.particles.spreadY;
    const pk = elapsed / cfg.particles.lifeSec;
    if (pk <= 1) {
      for (let i = 0; i < cfg.particles.count; i++) {
        const p = stepFxParticleAt(i, cfg.particles.count, pk, opts, slot.seed, particleScratch);
        g.fillColor = hexColor(tone.particle, p.alpha);
        g.circle(p.x, p.y, p.radius);
        g.fill();
      }
    }

    // 倍數字跳動一次（縮放＋從格面往上浮一點）
    const bump = stepFxBumpScale(elapsed, cfg.bump.scale, cfg.bump.sec);
    slot.labelNode.setScale(bump, bump, 1);
    slot.labelNode.setPosition(0, cfg.label.riseRatio * unit * k, 0);
    slot.label.color = hexColor(tone.text, 1 - Math.max(0, k - cfg.label.fadeStartK) / (1 - cfg.label.fadeStartK));
  }

  private hide(slot: Slot): void {
    slot.busy = false;
    if (!isValid(slot.node)) return;
    slot.g.clear();
    slot.node.active = false;
  }
}
