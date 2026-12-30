// @spec-source → 12/08 敵方回合可讀性稽核第 1、3 項；PROG-2-11101
/**
 * EnemyFocusFx — 敵方行動焦點環與出兵路線箭頭（View 層）。
 *
 * 零貼圖：焦點環整場只用一個 Graphics 節點，路線箭頭另一個；只在事件發生時重畫一次，
 * 淡入淡出用 tween 改 UIOpacity，不逐幀重畫。減少動態效果時不淡入淡出、不閃，只顯示再收掉。
 * 兩個節點放在地面層（壓在單位底下），座標由呼叫端換算好（與單位疊層同一座標系）。
 *
 * Unity 對照：兩個常駐的 LineRenderer 物件，用 CanvasGroup 控制透明度。
 */
import { Color, Graphics, Node, Tween, tween, UIOpacity, UITransform } from 'cc';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { ENEMY_FOCUS, ENEMY_LANE_HINT, nextFocusMarks, type FocusMark } from '../shared/EnemyReadability';

const ACTOR_COLOR = new Color(255, 82, 70, 255);
const TARGET_COLOR = new Color(255, 214, 80, 255);

/** 一條路線的入口箭頭：從 (x, y) 沿單位向量 (dx, dy) 指向我方，size 為一格畫面寬 */
export interface LaneArrow {
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
}

interface Layer {
  node: Node;
  g: Graphics;
  opacity: UIOpacity;
}

export class EnemyFocusFx {
  private ring: Layer | null = null;
  private lane: Layer | null = null;
  private marks: FocusMark[] = [];
  private shownAtMs = 0;

  constructor(
    private readonly getParent: () => Node | null,
    private readonly getLayer: () => number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** 給單位疊層排序用：固定壓在單位底下 */
  public groundNodes(): Node[] {
    return [this.ring?.node, this.lane?.node].filter((n): n is Node => !!n?.isValid);
  }

  public showFocus(added: readonly FocusMark[], action: 'move' | 'attack'): void {
    if (added.length === 0) return;
    const layer = this.ensure(this.ring, 'EnemyFocusRing');
    if (!layer) return;
    this.ring = layer;
    const elapsed = layer.node.active ? (this.now() - this.shownAtMs) / 1000 : Number.POSITIVE_INFINITY;
    this.marks = nextFocusMarks(this.marks, elapsed, added, action);
    this.shownAtMs = this.now();

    const g = layer.g;
    g.clear();
    for (const mark of this.marks) {
      g.strokeColor = mark.kind === 'actor' ? ACTOR_COLOR : TARGET_COLOR;
      g.lineWidth = Math.max(2, mark.radius * ENEMY_FOCUS.lineRatio);
      g.ellipse(mark.x, mark.y, mark.radius, mark.radius * ENEMY_FOCUS.squash);
      g.stroke();
    }
    this.present(layer, ENEMY_FOCUS.holdSec, ENEMY_FOCUS.fadeInSec, ENEMY_FOCUS.fadeOutSec, 1);
  }

  public showLaneArrows(arrows: readonly LaneArrow[]): void {
    if (arrows.length === 0) return;
    const layer = this.ensure(this.lane, 'EnemyLaneArrows');
    if (!layer) return;
    this.lane = layer;

    const g = layer.g;
    g.clear();
    g.strokeColor = ACTOR_COLOR;
    for (const a of arrows) {
      const half = a.size * 0.22;
      g.lineWidth = Math.max(3, a.size * 0.08);
      // 三個箭羽沿行進方向排開
      for (let i = -1; i <= 1; i++) {
        const tipX = a.x + a.dx * a.size * 0.28 * i;
        const tipY = a.y + a.dy * a.size * 0.28 * i;
        const backX = tipX - a.dx * half;
        const backY = tipY - a.dy * half;
        g.moveTo(backX - a.dy * half, backY + a.dx * half);
        g.lineTo(tipX, tipY);
        g.lineTo(backX + a.dy * half, backY - a.dx * half);
        g.stroke();
      }
    }
    this.present(layer, ENEMY_LANE_HINT.holdSec, ENEMY_LANE_HINT.fadeSec, ENEMY_LANE_HINT.fadeSec, ENEMY_LANE_HINT.pulses);
  }

  /** 立即收掉（節點保留重用） */
  public clear(): void {
    this.marks = [];
    for (const layer of [this.ring, this.lane]) {
      if (!layer?.node.isValid) continue;
      Tween.stopAllByTarget(layer.opacity);
      layer.node.active = false;
    }
  }

  private present(layer: Layer, holdSec: number, fadeInSec: number, fadeOutSec: number, pulses: number): void {
    const { node, opacity } = layer;
    Tween.stopAllByTarget(opacity);
    node.active = true;
    const hide = () => { if (node.isValid) node.active = false; };
    if (loadReduceMotionPref()) {
      opacity.opacity = 255;
      tween(opacity).delay(holdSec).call(hide).start();
      return;
    }
    opacity.opacity = 0;
    const chain = tween(opacity).to(fadeInSec, { opacity: 255 });
    for (let i = 1; i < pulses; i++) chain.to(fadeOutSec, { opacity: 90 }).to(fadeInSec, { opacity: 255 });
    const used = fadeInSec + (pulses - 1) * (fadeInSec + fadeOutSec) + fadeOutSec;
    chain.delay(Math.max(0, holdSec - used)).to(fadeOutSec, { opacity: 0 }).call(hide).start();
  }

  private ensure(layer: Layer | null, name: string): Layer | null {
    const parent = this.getParent();
    if (!parent?.isValid) return null;
    if (layer?.node.isValid && layer.node.parent === parent) return layer;
    if (layer?.node.isValid) layer.node.destroy();
    const node = new Node(name);
    node.layer = this.getLayer();
    node.addComponent(UITransform);
    const opacity = node.addComponent(UIOpacity);
    const g = node.addComponent(Graphics);
    parent.addChild(node);
    node.setSiblingIndex(0);
    node.active = false;
    return { node, g, opacity };
  }
}
