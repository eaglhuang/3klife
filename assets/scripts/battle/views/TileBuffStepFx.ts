// @spec-source → docs/agent-briefs/tasks/PROG/PROG-2-10926.md（格子 buff 踏入回饋）
/**
 * TileBuffStepFx — 部隊踏入有 buff 的格子時，格面上的一次性回饋（View 層）。
 *
 * 一次踏入播：格面光環（橢圓、往外擴散淡出）＋ 噴出一圈色粒子 ＋ 倍數字（×3、÷5）跳動一次。
 * 增益綠、減益紫（顏色與數值在 resources/data/tile-buff-step-fx.json）。
 *
 * - 純計算在 shared/TileBuffStepFxMath.ts；這裡只負責節點與繪製。
 * - 節點池：最多 poolMax 個（預設 3）同時播放，滿了回收最早那個；播完隱藏留著重用，不 new／destroy。
 * - 不建貼圖、不用 CHAR 圖集；粒子是 Graphics 圓點，每幀只重畫播放中的那幾個。
 * - 可關閉：玩家在 localStorage 存 REDUCE_MOTION_KEY = '1' 時整個效果略過。
 * - 設定檔還沒讀到時略過（戰鬥開始就會載入，實務上不會發生），不阻塞戰鬥。
 *
 * Unity 對照：一組一次性 Particle Burst＋Sprite Punch，掛在地面層上、用物件池重用。
 */
import { Color, Graphics, JsonAsset, Label, Node, UITransform, Vec3, isValid, resources } from 'cc';
import { readReduceMotionPref } from '../../core/systems/BattleSettingsView';
import {
  stepFxBumpScale,
  stepFxParticleAt,
  stepFxRing,
  stepFxToneOf,
  type StepFxParticle,
} from '../shared/TileBuffStepFxMath';
import type { TileBuffBadge } from '../shared/TileBuffBadge';

interface ToneConfig { ring: string; particle: string; text: string }
export interface TileBuffStepFxConfig {
  version: number;
  durationSec: number;
  ring: { startRadius: number; endRadius: number; lineWidth: number; ry: number };
  particles: { count: number; speedPx: number; gravityPx: number; lifeSec: number; radiusPx: number };
  bump: { scale: number; sec: number };
  poolMax: number;
  gain: ToneConfig;
  loss: ToneConfig;
}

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
}

let loaded: TileBuffStepFxConfig | null = null;
let loading = false;
const particleScratch: StepFxParticle = { x: 0, y: 0, alpha: 0, radius: 0 };
const colorCache = new Map<string, Color>();
const colorScratch = Array.from({ length: 8 }, () => new Color());
let colorScratchIdx = 0;

/** 讀 resources/data/tile-buff-step-fx.json（只讀一次）。讀到前回傳 null，呼叫端略過這一次。 */
export function getTileBuffStepFxConfig(): TileBuffStepFxConfig | null {
  if (!loaded && !loading) {
    loading = true;
    resources.load('data/tile-buff-step-fx', JsonAsset, (err, asset) => {
      if (!err && asset) loaded = asset.json as TileBuffStepFxConfig;
      else loading = false;
    });
  }
  return loaded;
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
   */
  constructor(
    private readonly getParent: () => Node | null,
    private readonly getLayer: () => number,
  ) {}

  /** 部隊踏入格子的當下呼叫。pos 為格子在 UI（根節點）座標系的位置。 */
  public play(pos: Vec3, badge: TileBuffBadge): void {
    const cfg = getTileBuffStepFxConfig();
    const parent = this.getParent();
    if (!cfg || !parent || !isValid(parent) || readReduceMotionPref()) return;
    const slot = this.acquire(cfg, parent);
    slot.x = pos.x;
    slot.y = pos.y;
    slot.seed = Math.round(pos.x) * 7 + Math.round(pos.y) * 13;
    slot.tone = stepFxToneOf(badge.isDebuff);
    slot.elapsed = 0;
    slot.busy = true;
    slot.node.setPosition(pos.x, pos.y, 0);
    slot.node.setScale(1, 1, 1);
    slot.label.string = badge.amountText;
    slot.label.color = hexColor(cfg[slot.tone].text, 1);
    slot.labelNode.setPosition(0, 0, 0);
    slot.node.active = true;
    slot.labelNode.active = true;
    this.draw(slot, cfg, 0);
  }

  /** 每幀推進播放中的特效；播完就收起來 */
  public update(dt: number): void {
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (step === 0) return;
    const cfg = loaded;
    if (!cfg) return;
    for (const slot of this.slots) {
      if (!slot.busy || !isValid(slot.node)) continue;
      slot.elapsed += step;
      if (slot.elapsed >= cfg.durationSec) {
        this.hide(slot);
        continue;
      }
      this.draw(slot, cfg, slot.elapsed);
    }
  }

  /** 換場／重開戰鬥：全部收起來（節點保留重用） */
  public clear(): void {
    for (const slot of this.slots) this.hide(slot);
  }

  private acquire(cfg: TileBuffStepFxConfig, parent: Node): Slot {
    let slot = this.slots.find(s => !s.busy || !isValid(s.node));
    if (!slot && this.slots.length < Math.max(1, cfg.poolMax)) slot = this.createSlot(parent);
    if (!slot) {
      // 池滿：回收播得最久的那一個
      slot = this.slots.reduce((a, b) => (b.elapsed > a.elapsed ? b : a));
    }
    if (slot.node.parent !== parent) parent.addChild(slot.node);
    slot.node.setSiblingIndex(parent.children.length - 1);
    return slot;
  }

  private createSlot(parent: Node): Slot {
    const layer = this.getLayer();
    const node = new Node('TileBuffStepFx');
    node.layer = layer;
    node.addComponent(UITransform).setContentSize(160, 160);
    const g = node.addComponent(Graphics);
    parent.addChild(node);

    const labelNode = new Node('StepFxAmount');
    labelNode.layer = layer;
    labelNode.addComponent(UITransform).setContentSize(80, 36);
    node.addChild(labelNode);
    const label = labelNode.addComponent(Label);
    label.fontSize = 30;
    label.lineHeight = 34;
    label.isBold = true;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.NONE;

    const slot: Slot = { node, g, labelNode, label, busy: false, elapsed: 0, x: 0, y: 0, seed: 0, tone: 'gain' };
    node.active = false;
    this.slots.push(slot);
    return slot;
  }

  private draw(slot: Slot, cfg: TileBuffStepFxConfig, elapsed: number): void {
    const k = elapsed / cfg.durationSec;
    const tone = cfg[slot.tone];
    const g = slot.g;
    g.clear();

    // 格面光環（橢圓，貼地）
    const ring = stepFxRing(k, cfg.ring.startRadius, cfg.ring.endRadius);
    g.lineWidth = cfg.ring.lineWidth;
    g.strokeColor = hexColor(tone.ring, ring.alpha * 0.9);
    g.ellipse(0, 0, ring.radius, ring.radius * cfg.ring.ry);
    g.stroke();

    // 噴出粒子
    const opts = { speedPx: cfg.particles.speedPx, gravityPx: cfg.particles.gravityPx, radiusPx: cfg.particles.radiusPx };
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
    slot.labelNode.setPosition(0, 18 * k, 0);
    slot.label.color = hexColor(tone.text, 1 - Math.max(0, k - 0.6) / 0.4);
  }

  private hide(slot: Slot): void {
    slot.busy = false;
    if (!isValid(slot.node)) return;
    slot.g.clear();
    slot.node.active = false;
  }
}
