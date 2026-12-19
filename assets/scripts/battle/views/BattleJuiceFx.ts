// @spec-source → 主戰場UI規格書.md (doc_ui_0001)；PROG-2-10243 戰場打擊感第二批（衝擊環、輝光、刀光拖尾、殘影）
/**
 * BattleJuiceFx — 命中衝擊環／輝光、刀光拖尾、攻擊殘影（View 層，純表現）。
 *
 * 全部畫在「同一個」加色混合的 Graphics 節點上：整場最多 1 個節點、1 次繪製批次；
 * 特效資料放固定大小的陣列（槽位重用），播放中限 30Hz 重畫（累積 dt，動畫速度不變）、閒置時完全不動（不 clear、不配置物件）。
 * 外觀與數量上限全在 data/battle-juice.json；關閉對應開關就不會產生任何特效。
 * 座標是畫面層（uiRoot）座標，與 AttackVfxPlayer 同一套。
 *
 * Unity 對照：像一個共用的 Additive 材質 LineRenderer 池，每個特效只是池裡一格的計時與參數。
 */
import { Color, Graphics, Node, gfx, isValid } from 'cc';
import { calmParticleCount, decorativeFxEnabled, freezeFxTime, reduceMotionFlashAlpha } from '../shared/ReduceMotionGate';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { burstColor, castProfileSpecFor, easeValue, fxSpecFor, getBattleJuice, sampleGather, sampleRing, sparkReachScale, sparkSpecFor, type CastProfile, type GatherSample, type HitKind, type RingSample, type Rgb } from '../shared/BattleJuice';

const enum FxKind { Ring, Glow, Trail, Ghost, Sparks, Shards, Gather, Burst, Shock, Lines }

interface Slot {
  active: boolean;
  kind: FxKind;
  x: number;
  y: number;
  /** 左右方向：+1 往右、-1 往左（刀光與殘影用）。 */
  dir: number;
  t: number;
  dur: number;
  /** 命中種類（衝擊環／輝光取外觀用）。 */
  hit: HitKind;
  /** 火花亂數種子。 */
  seed: number;
  /** 放招類型（蓄力收束／放招爆發用）。 */
  prof: CastProfile;
  /** 死亡碎光：true 為武將（較大一團）。 */
  big: boolean;
}

/** 槽位池：平常 24 格；奧義（衝擊波＋速度線）期間擴到 40 格（PROG-2-11068），仍受各類 maxActive 上限約束。 */
export const JUICE_FX_SLOTS_BASE = 24;
export const JUICE_FX_SLOTS_ULT = 40;
/** 依是否有奧義特效在播，回傳本幀可用的槽位數（純函式，供測試）。 */
export function juiceFxPoolLimit(ultActive: boolean): number {
  return ultActive ? JUICE_FX_SLOTS_ULT : JUICE_FX_SLOTS_BASE;
}
const hash = (n: number): number => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
/** 刀光尾巴切成幾段畫（段數越多越圓滑，也越多描邊指令）。 */
const TRAIL_SEGMENTS = 8;
/** 播放中重畫間隔（秒）：最多 30 次 clear＋重畫（PROG-2-10736）。 */
export const JUICE_REDRAW_SEC = 1 / 30 - 0.001;

/**
 * 重畫節流的純計算：這一幀的 dt 先累進 pending；未達間隔 due=false（不清、不畫、不推進），
 * 達到就回傳整段累積的 step（位移與壽命用它推進，動畫速度不變）並把 pending 歸零。
 */
export function juiceRedrawPacer(pending: number, dt: number): { due: boolean; pending: number; step: number } {
  const next = pending + (dt > 0 ? dt : 0);
  if (next < JUICE_REDRAW_SEC) return { due: false, pending: next, step: 0 };
  return { due: true, pending: 0, step: next };
}
/** 減少動態時光暈凍結的進度（0～1）：取在淡出前段，呈現一團靜態光暈 */
const REDUCE_GLOW_FROZEN_U = 0.3;

/** 播放統計（QA 與單元測試用，不影響畫面）。 */
export const juiceFxStats = { ring: 0, glow: 0, trail: 0, ghost: 0, sparks: 0, shards: 0, gather: 0, burst: 0, shock: 0, lines: 0 };
// 除錯探針（無頭瀏覽器實測用），與 __BATTLE_JUICE__ 同類，不影響邏輯。
(globalThis as { __BATTLE_JUICE_FX__?: unknown }).__BATTLE_JUICE_FX__ = juiceFxStats;

export class BattleJuiceFx {
  private node: Node | null = null;
  private g: Graphics | null = null;
  private readonly slots: Slot[] = [];
  private activeCount = 0;
  /** 本幀新特效可用的槽位數（只影響 spawn 取格，不影響已在播放中的特效）。 */
  private poolLimit = JUICE_FX_SLOTS_BASE;
  private dirty = false;
  /** 距離上次重畫累計的 dt（秒）。 */
  private pendingDt = 0;
  /** 放招閃白的透明度倍率：減少動態時 ×0.4（每幀於 update 讀一次偏好）。 */
  private flashK = 1;
  private needAdditive = true;
  private prewarmed = false;
  private readonly color = new Color();
  private readonly ring: RingSample = { radius: 0, alpha: 0, width: 0 };
  private readonly rgbTmp: Rgb = [0, 0, 0];
  private seedCounter = 1;
  private readonly gather: GatherSample = { radius: 0, alpha: 0, core: 0 };

  constructor(private readonly getParent: () => Node | null, private readonly layer: () => number) {
    for (let i = 0; i < JUICE_FX_SLOTS_ULT; i++) this.slots.push({ active: false, kind: FxKind.Ring, x: 0, y: 0, dir: 1, t: 0, dur: 1, hit: 'normal', seed: 0, prof: 'single', big: false });
  }

  /** 蓄力光環收束（PROG-2-10317）：sec 秒內由大收束到施放者身上；dir +1 往右看、-1 往左。 */
  public playGather(x: number, y: number, dir: number, sec: number, prof: CastProfile): boolean {
    const c = getBattleJuice().cast;
    if (!c.enabled || !(sec > 0)) return false;
    if (!this.spawn(FxKind.Gather, x, y, dir, sec, 'normal', c.maxActive, false, prof)) return false;
    juiceFxStats.gather++;
    return true;
  }

  /** 放招瞬間爆發：閃白星芒＋衝擊環（單體再加朝前光束；輔助改柔和上升環）。 */
  public playBurst(x: number, y: number, dir: number, prof: CastProfile): boolean {
    const c = getBattleJuice().cast;
    if (!c.enabled) return false;
    const spec = castProfileSpecFor(prof);
    if (!this.spawn(FxKind.Burst, x, y, dir, Math.max(spec.flashSec, spec.ringSec * 1.15), 'normal', c.maxActive, false, prof)) return false;
    juiceFxStats.burst++;
    return true;
  }

  /** 奧義衝擊波（多道錯開外擴大環）＋速度線；由 CastJuiceFx 的暗幕與大字搭配。 */
  public playUltBurst(x: number, y: number, dir: number): boolean {
    const c = getBattleJuice().cast;
    if (!c.enabled) return false;
    const u = c.ult;
    this.poolLimit = juiceFxPoolLimit(true);
    let ok = false;
    for (let i = 0; i < u.shockwave.count; i++) {
      if (this.spawn(FxKind.Shock, x, y, dir, u.shockwave.sec, 'ultimate', c.maxActive, false, 'area', -i * u.shockwave.staggerSec)) { juiceFxStats.shock++; ok = true; }
    }
    if (u.speedLines.count > 0 && this.spawn(FxKind.Lines, x, y, dir, u.speedLines.sec, 'ultimate', c.maxActive, false, 'area')) { juiceFxStats.lines++; ok = true; }
    return ok;
  }

  /** 命中衝擊環。 */
  public playRing(x: number, y: number, kind: HitKind): boolean {
    const c = getBattleJuice().impactRing;
    if (!c.enabled) return false;
    if (!this.spawn(FxKind.Ring, x, y, 1, fxSpecFor('impactRing', kind).sec, kind, c.maxActive)) return false;
    juiceFxStats.ring++;
    return true;
  }

  /** 命中輝光（短促的加色光團）。 */
  public playGlow(x: number, y: number, kind: HitKind): boolean {
    const c = getBattleJuice().glow;
    if (!c.enabled) return false;
    if (!this.spawn(FxKind.Glow, x, y, 1, fxSpecFor('glow', kind).sec, kind, c.maxActive)) return false;
    juiceFxStats.glow++;
    return true;
  }

  /** 飛濺火花：一次爆出 N 顆帶重力的小碎光（單一槽位，不逐顆配置物件）。dir 為被打飛的方向（+1 往右、-1 往左），火花往那邊噴成扇形。 */
  public playSparks(x: number, y: number, kind: HitKind, dir = 1): boolean {
    const c = getBattleJuice().sparks;
    if (!c.enabled) return false;
    if (!this.spawn(FxKind.Sparks, x, y, dir >= 0 ? 1 : -1, Math.max(sparkSpecFor(kind).sec, c.aim.enabled ? c.aim.streakSec : 0), kind, c.maxActive)) return false;
    juiceFxStats.sparks++;
    return true;
  }

  /** 死亡碎光：單位倒下時一團往上飄散的暖色碎光（單一槽位）。 */
  public playShards(x: number, y: number, isGeneral: boolean): boolean {
    const c = getBattleJuice().deathFx;
    if (!c.enabled) return false;
    const spec = isGeneral ? c.general : c.troop;
    if (spec.count <= 0 || !this.spawn(FxKind.Shards, x, y, 1, spec.sec, 'normal', c.maxActive, isGeneral)) return false;
    juiceFxStats.shards++;
    return true;
  }

  /** 刀光拖尾：從攻擊者胸前往目標方向掃一道弧形劍光。 */
  public playTrail(ax: number, ay: number, bx: number): boolean {
    const c = getBattleJuice().bladeTrail;
    if (!c.enabled) return false;
    const dir = bx >= ax ? 1 : -1;
    if (!this.spawn(FxKind.Trail, ax, ay + c.yOffsetPx, dir, c.sec, 'normal', c.maxActive)) return false;
    juiceFxStats.trail++;
    return true;
  }

  /** 攻擊殘影：攻擊者身後留幾格漸隱的色塊（不複製骨架）。 */
  public playGhost(ax: number, ay: number, bx: number): boolean {
    const c = getBattleJuice().afterimage;
    if (!c.enabled) return false;
    const dir = bx >= ax ? 1 : -1;
    if (!this.spawn(FxKind.Ghost, ax, ay + c.yOffsetPx, dir, c.sec, 'normal', c.maxActive)) return false;
    juiceFxStats.ghost++;
    return true;
  }

  /**
   * 預熱：戰場一開始就建好加色節點與材質、送出一次全透明的繪製，
   * 讓繪圖管線（pipeline／著色器）在第一次命中前就編譯完，避免第一擊那一格卡頓。只做一次。
   */
  public prewarm(): void {
    if (this.prewarmed) return;
    const g = this.ensureGraphics();
    if (!g) return;
    this.prewarmed = true;
    this.color.set(255, 255, 255, 0);
    g.strokeColor = this.color;
    g.fillColor = this.color;
    g.lineWidth = 1;
    g.circle(0, 0, 1);
    g.fill();
    g.moveTo(0, 0);
    g.lineTo(1, 0);
    g.stroke();
    this.dirty = true; // 下一次 update 沒有特效時會自動 clear
  }

  /** 目前播放中的特效數（QA 用）。 */
  public get active(): number { return this.activeCount; }

  /** 每幀推進；沒有進行中的特效就什麼都不做。播放中限 30Hz 清除＋重畫，累積的 dt 一次推進。 */
  public update(dt: number): void {
    if (this.activeCount === 0) {
      this.pendingDt = 0;
      if (this.dirty && this.g) { this.g.clear(); this.dirty = false; }
      return;
    }
    const g = this.ensureGraphics();
    if (!g) return;
    const pace = juiceRedrawPacer(this.pendingDt, dt);
    this.pendingDt = pace.pending;
    if (!pace.due) return;
    g.clear();
    this.dirty = true;
    const reduce = loadReduceMotionPref();
    this.flashK = reduceMotionFlashAlpha(1, reduce);
    const cfg = getBattleJuice();
    const step = pace.step;
    let ultActive = false;
    for (const s of this.slots) if (s.active && (s.kind === FxKind.Shock || s.kind === FxKind.Lines)) { ultActive = true; break; }
    this.poolLimit = juiceFxPoolLimit(ultActive);
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      s.t += step;
      if (s.t >= s.dur) { s.active = false; this.activeCount--; continue; }
      if (s.t < 0) continue; // 錯開起跑的特效（衝擊波第二道）還在等
      // 光暈減少動態時凍結在固定進度（靜態光暈，時長不變）
      const u = s.kind === FxKind.Glow ? freezeFxTime(s.t / s.dur, reduce, REDUCE_GLOW_FROZEN_U) : s.t / s.dur;
      switch (s.kind) {
        case FxKind.Gather: this.drawGather(g, s, u); break;
        case FxKind.Burst: this.drawBurst(g, s); break;
        case FxKind.Shock: this.drawShock(g, s, u); break;
        case FxKind.Lines: this.drawLines(g, s, u); break;
        case FxKind.Ring: this.drawRing(g, s, u); break;
        case FxKind.Glow: this.drawGlow(g, s, u); break;
        case FxKind.Sparks: this.drawSparks(g, s, u); break;
        case FxKind.Shards: this.drawShards(g, s, u, cfg.deathFx); break;
        case FxKind.Trail: this.drawTrail(g, s, u, cfg.bladeTrail); break;
        default: this.drawGhost(g, s, u, cfg.afterimage); break;
      }
    }
    if (this.activeCount === 0) { g.clear(); this.dirty = false; }
  }

  public destroy(): void {
    if (this.node && isValid(this.node)) this.node.destroy();
    this.node = null; this.g = null;
    for (const s of this.slots) s.active = false;
    this.activeCount = 0;
  }

  private spawn(kind: FxKind, x: number, y: number, dir: number, dur: number, hit: HitKind, maxActive: number, big = false, prof: CastProfile = 'single', t0 = 0): boolean {
    // 減少動態：純裝飾粒子不生成；放招閃白（Burst，閃白已 ×0.4）與光暈（Glow，凍結為靜態）保留
    if (!decorativeFxEnabled(loadReduceMotionPref()) && kind !== FxKind.Burst && kind !== FxKind.Glow) return false;
    let used = 0;
    let free: Slot | null = null;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (s.active) { if (s.kind === kind) used++; } else if (!free && i < this.poolLimit) free = s;
    }
    if (!free || used >= maxActive) return false;
    free.active = true; free.kind = kind; free.x = x; free.y = y; free.dir = dir; free.t = t0; free.dur = dur; free.hit = hit; free.big = big; free.seed = this.seedCounter++ * 7.13; free.prof = prof;
    this.activeCount++;
    return true;
  }

  private ensureGraphics(): Graphics | null {
    const parent = this.getParent();
    if (!parent || !isValid(parent)) return null;
    if (!this.node || !isValid(this.node)) {
      const n = new Node('BattleJuiceFx');
      n.layer = this.layer();
      this.g = n.addComponent(Graphics);
      this.g.lineJoin = Graphics.LineJoin.ROUND;
      this.g.lineCap = Graphics.LineCap.ROUND;
      this.node = n;
      this.needAdditive = true;
    }
    if (this.node.parent !== parent) parent.addChild(this.node);
    this.node.setSiblingIndex(parent.children.length - 1);
    if (this.needAdditive && this.g) { this.needAdditive = false; this.applyAdditive(this.g); }
    return this.g;
  }

  /** 把這個 Graphics 的混合改成加色（SRC_ALPHA, ONE）；做法同 AttackVfxPlayer，失敗退回一般混合。 */
  private applyAdditive(g: Graphics): void {
    try {
      g.getMaterialInstance(0)?.overridePipelineStates({
        blendState: { targets: [{ blend: true, blendSrc: gfx.BlendFactor.SRC_ALPHA, blendDst: gfx.BlendFactor.ONE, blendSrcAlpha: gfx.BlendFactor.SRC_ALPHA, blendDstAlpha: gfx.BlendFactor.ONE }] },
      });
    } catch (error) { console.warn('[BattleJuiceFx] 加色材質覆寫失敗，退回一般混合', error); }
  }

  /**
   * 蓄力收束：外環由大收束到施放者身上、越收越亮，匯聚光點跟著往內衝；末段白核膨脹，在放招瞬間接上爆發。
   * 單體／範圍：向心的短光線；範圍多一圈外暈；輔助：光點改成由地面往上飄的小光球（柔和）。
   */
  private drawGather(g: Graphics, s: Slot, u: number): void {
    const spec = castProfileSpecFor(s.prof);
    const k = sampleGather(u, spec, this.gather);
    const gc = spec.gatherColor;
    const squash = 0.6;
    this.color.set(gc[0], gc[1], gc[2], 255 * k.alpha * 0.5);
    g.strokeColor = this.color;
    g.lineWidth = spec.gatherWidthPx * 3.2;
    g.ellipse(s.x, s.y, k.radius, k.radius * squash);
    g.stroke();
    this.color.set(gc[0], gc[1], gc[2], 255 * k.alpha);
    g.strokeColor = this.color;
    g.lineWidth = spec.gatherWidthPx * (0.7 + 0.8 * u);
    g.ellipse(s.x, s.y, k.radius, k.radius * squash);
    g.stroke();
    if (s.prof === 'area') {
      this.color.set(gc[0], gc[1], gc[2], 255 * k.alpha * 0.6);
      g.strokeColor = this.color;
      g.lineWidth = spec.gatherWidthPx * 0.8;
      g.ellipse(s.x, s.y, k.radius * 1.4, k.radius * 1.4 * squash);
      g.stroke();
    }
    const n = spec.motes;
    if (s.prof === 'support') {
      this.color.set(gc[0], gc[1], gc[2], 255 * k.alpha);
      g.fillColor = this.color;
      for (let i = 0; i < n; i++) {
        const a = s.seed + i * Math.PI * 2 / Math.max(1, n);
        const lift = (u * 46 + hash(s.seed + i * 4.3) * 18) % 64;
        g.circle(s.x + Math.cos(a) * k.radius * 0.9, s.y + Math.sin(a) * k.radius * 0.5 + lift, 2.2 + hash(i + s.seed) * 1.6);
        g.fill();
      }
    } else if (n > 0) {
      this.color.set(gc[0], gc[1], gc[2], 255 * k.alpha);
      g.strokeColor = this.color;
      g.lineWidth = 2;
      for (let i = 0; i < n; i++) {
        const a = s.seed + i * Math.PI * 2 / n;
        const d = k.radius * (1.05 + 0.3 * hash(s.seed + i * 2.9));
        const len = 8 + 16 * u;
        const ca = Math.cos(a), sa = Math.sin(a) * squash;
        g.moveTo(s.x + ca * d, s.y + sa * d);
        g.lineTo(s.x + ca * Math.max(0, d - len), s.y + sa * Math.max(0, d - len));
      }
      g.stroke();
    }
    if (k.core > 0.02) {
      const fc = spec.flashColor;
      this.color.set(fc[0], fc[1], fc[2], 255 * Math.min(1, k.core * 0.9));
      g.fillColor = this.color;
      g.circle(s.x, s.y, 3 + spec.flashRadiusPx * 0.5 * k.core);
      g.fill();
    }
  }

  /**
   * 放招爆發（時間 s.t）：先 flashSec 的閃白（單體＝收尖十字星芒＋朝前光束；範圍＝多芒放射；輔助＝柔和光暈），
   * 同時外擴衝擊環（範圍多一道延遲的外環；輔助的環往上飄）。
   */
  private drawBurst(g: Graphics, s: Slot): void {
    const spec = castProfileSpecFor(s.prof);
    const t = s.t;
    const fc = spec.flashColor;
    const gc = spec.gatherColor;
    if (t < spec.flashSec) {
      const fu = t / spec.flashSec;
      const fade = Math.pow(1 - fu, 1.2);
      const R = spec.flashRadiusPx * (0.8 + 0.5 * easeValue('quadOut', fu));
      if (spec.rays > 0) {
        this.color.set(fc[0], fc[1], fc[2], 255 * fade * this.flashK);
        g.fillColor = this.color;
        const rot = s.prof === 'single' ? Math.PI / 2 : s.seed;
        // 減少動態：光芒數量減半（PROG-2-12105），至少留 1 道
        const rays = calmParticleCount(spec.rays, loadReduceMotionPref());
        for (let i = 0; i < rays; i++) {
          const a = rot + i * Math.PI * 2 / rays;
          const len = R * (s.prof === 'single' ? (i & 1 ? 1.3 : 2.6) : (i & 1 ? 1.4 : 2.2));
          const hw = R * 0.14;
          const ca = Math.cos(a), sa = Math.sin(a);
          g.moveTo(s.x - sa * hw, s.y + ca * hw);
          g.lineTo(s.x + ca * len, s.y + sa * len);
          g.lineTo(s.x + sa * hw, s.y - ca * hw);
          g.close();
          g.fill();
        }
      }
      for (let L = 0; L < 2; L++) {
        const c = L === 0 ? gc : fc;
        this.color.set(c[0], c[1], c[2], 255 * fade * this.flashK * (L === 0 ? 0.5 : 0.9));
        g.fillColor = this.color;
        g.circle(s.x, s.y, R * (L === 0 ? 0.75 : 0.42));
        g.fill();
      }
    }
    if (s.prof === 'single' && spec.streakLenPx > 0) {
      const su = Math.min(1, t / 0.22);
      const head = spec.streakLenPx * easeValue('cubicOut', Math.min(1, t / 0.09));
      const fade = Math.pow(1 - su, 1.5);
      if (fade > 0.01) {
        const hw = 8 * (1 - su * 0.5);
        this.color.set(fc[0], fc[1], fc[2], 255 * fade * this.flashK);
        g.fillColor = this.color;
        g.moveTo(s.x, s.y + hw);
        g.lineTo(s.x + s.dir * head, s.y);
        g.lineTo(s.x, s.y - hw);
        g.close();
        g.fill();
      }
    }
    if (t < spec.ringSec) {
      const passes = s.prof === 'area' ? 2 : s.prof === 'support' ? 2 : 1;
      for (let p = 0; p < passes; p++) {
        const delay = p * spec.ringSec * 0.22;
        const ru = (t - delay) / (spec.ringSec - delay);
        if (ru <= 0 || ru >= 1) continue;
        const rr = spec.ringRadiusPx * (p === 0 ? 1 : 0.72) * (0.2 + 0.8 * easeValue('quadOut', ru));
        const a = Math.pow(1 - ru, 1.4) * (p === 0 ? 1 : 0.6);
        const lift = s.prof === 'support' ? ru * 34 : 0;
        const w = Math.max(0.5, spec.ringWidthPx * (1 - 0.7 * ru));
        const c = s.prof === 'support' ? gc : fc;
        this.color.set(c[0], c[1], c[2], 255 * a * 0.35);
        g.strokeColor = this.color;
        g.lineWidth = w * 2.6;
        g.ellipse(s.x, s.y + lift, rr, rr * 0.6);
        g.stroke();
        this.color.set(c[0], c[1], c[2], 255 * a);
        g.strokeColor = this.color;
        g.lineWidth = w;
        g.ellipse(s.x, s.y + lift, rr, rr * 0.6);
        g.stroke();
      }
    }
  }

  /** 奧義衝擊波：大而扁的外擴環（暖橙），先快後慢，越擴越淡越細；多道錯開起跑（t 為負時由 update 略過）。 */
  private drawShock(g: Graphics, s: Slot, u: number): void {
    const w = getBattleJuice().cast.ult.shockwave;
    const rr = w.radiusPx * (0.12 + 0.88 * easeValue('quadOut', u));
    const a = w.alpha * Math.pow(1 - u, 1.3);
    const wd = Math.max(0.8, w.widthPx * (1 - 0.65 * u));
    this.color.set(w.color[0], w.color[1], w.color[2], 255 * a * 0.35);
    g.strokeColor = this.color;
    g.lineWidth = wd * 2.8;
    g.ellipse(s.x, s.y, rr, rr * 0.6);
    g.stroke();
    this.color.set(255, 244, 220, 255 * a);
    g.strokeColor = this.color;
    g.lineWidth = wd;
    g.ellipse(s.x, s.y, rr, rr * 0.6);
    g.stroke();
  }

  /** 速度線：從施放者往四周放射的細長光線，頭端先衝出、尾端跟上，整體淡出；全部合成一次描邊。 */
  private drawLines(g: Graphics, s: Slot, u: number): void {
    const l = getBattleJuice().cast.ult.speedLines;
    const head = easeValue('quadOut', u);
    const tail = Math.max(0, head - 0.45);
    const a = l.alpha * Math.pow(1 - u, 1.1);
    if (a <= 0.01) return;
    this.color.set(l.color[0], l.color[1], l.color[2], 255 * a);
    g.strokeColor = this.color;
    g.lineWidth = l.widthPx * (1 - 0.5 * u);
    for (let i = 0; i < l.count; i++) {
      const ang = (i + hash(s.seed + i * 1.7) * 0.8) * Math.PI * 2 / l.count;
      const reach = l.lenPx * (0.65 + 0.5 * hash(s.seed + i * 6.1));
      const r0 = l.innerPx + reach * tail, r1 = l.innerPx + reach * head;
      const ca = Math.cos(ang), sa = Math.sin(ang) * 0.8;
      g.moveTo(s.x + ca * r0, s.y + sa * r0);
      g.lineTo(s.x + ca * r1, s.y + sa * r1);
    }
    g.stroke();
  }

  private drawRing(g: Graphics, s: Slot, u: number): void {
    const spec = fxSpecFor('impactRing', s.hit);
    const r = sampleRing(u, spec, this.ring);
    const rc = burstColor(u, getBattleJuice().burstPalette, this.rgbTmp);
    // 兩道疊畫：寬而淡的外暈＋細而亮的環緣，邊緣才不會是一條硬邊；透視壓扁：橫向圓環在 3/4 視角下是扁橢圓
    this.color.set(rc[0], rc[1], rc[2], 255 * r.alpha * 0.35);
    g.strokeColor = this.color;
    g.lineWidth = r.width * 2.6;
    g.ellipse(s.x, s.y, r.radius, r.radius * 0.6);
    g.stroke();
    this.color.set(rc[0], rc[1], rc[2], 255 * r.alpha);
    g.strokeColor = this.color;
    g.lineWidth = r.width;
    g.ellipse(s.x, s.y, r.radius, r.radius * 0.6);
    g.stroke();
  }

  /** 中心白熱閃光：極短（1～2 幀量級）。小而亮的白核＋8 根（長短相間）收尖放射芒，不是一塊圓盤；芒用漸細三角楔，外層暖橙、內層近白。 */
  private drawGlow(g: Graphics, s: Slot, u: number): void {
    const spec = fxSpecFor('glow', s.hit);
    const fade = Math.pow(1 - u, 1.2);
    const grow = 0.8 + 0.4 * easeValue('quadOut', u);
    const pal = getBattleJuice().burstPalette;
    const R = spec.radiusPx * grow;
    const rays = s.hit === 'normal' ? 6 : 8;
    const rot = s.seed * Math.PI;
    for (let L = 0; L < 2; L++) {
      const rc = burstColor(L === 0 ? 0.42 : 0.08, pal, this.rgbTmp);
      this.color.set(rc[0], rc[1], rc[2], 255 * spec.alpha * fade * (L === 0 ? 0.55 : 0.95));
      g.fillColor = this.color;
      for (let i = 0; i < rays; i++) {
        const a = rot + i * Math.PI * 2 / rays;
        const len = R * (i & 1 ? 1.6 : 2.5) * (L === 0 ? 1 : 0.7);
        const hw = R * (L === 0 ? 0.2 : 0.11);
        const ca = Math.cos(a), sa = Math.sin(a);
        g.moveTo(s.x - sa * hw, s.y + ca * hw);
        g.lineTo(s.x + ca * len, s.y + sa * len);
        g.lineTo(s.x + sa * hw, s.y - ca * hw);
        g.close();
        g.fill();
      }
    }
    // 小白核：兩層柔邊小圓，只當星芒的中心點
    for (let k = 0; k < 2; k++) {
      const rc = burstColor(0.04 * (1 - k), pal, this.rgbTmp);
      this.color.set(rc[0], rc[1], rc[2], 255 * spec.alpha * fade * (0.35 + 0.4 * k));
      g.fillColor = this.color;
      g.circle(s.x, s.y, R * (0.42 - k * 0.16));
      g.fill();
    }
  }

  /** 飛濺火花／碎屑：每顆是收尖的小楔形，沿速度方向，帶重力下落；色階暖白→橙→暗紅，越飛越淡。 */
  private drawSparks(g: Graphics, s: Slot, u: number): void {
    const spec = sparkSpecFor(s.hit);
    const t = s.t;
    const rc = burstColor(u, getBattleJuice().burstPalette, this.rgbTmp);
    const alpha = 255 * spec.alpha * Math.pow(1 - u, 0.8);
    this.color.set(rc[0], rc[1], rc[2], alpha);
    g.fillColor = this.color;
    const aim = getBattleJuice().sparks.aim;
    // 受擊點往「攻擊反方向」（朝攻擊者）噴的尖細亮條：0.1 秒內最亮、很快縮短淡掉；爆擊以上條數與長度加倍、再多一圈衝擊環
    const back = -s.dir;
    if (aim.enabled && aim.streakLenPx > 0 && t < aim.streakSec) {
      const k = t / aim.streakSec; // 前段（streakHold）全亮，之後淡出
      const fade = k <= aim.streakHold ? 0 : (k - aim.streakHold) / (1 - aim.streakHold);
      const mul = s.hit === 'ultimate' ? 1.8 : s.hit === 'crit' ? 1.5 : s.hit === 'heavy' ? 1.1 : s.hit === 'guard' ? 0.7 : 1;
      const reach = aim.streakLenPx * mul;
      const head = reach * (0.35 + 0.65 * easeValue('quadOut', Math.min(1, k * 4)));
      const tail = reach * 0.15 * fade;
      const hw = spec.widthPx * 1.4 * (1 - fade * 0.6);
      const sy = s.y + 2;
      const bars = s.hit === 'crit' || s.hit === 'ultimate' ? 3 : 1;
      this.color.set(255, 250, 236, 255 * spec.alpha * (1 - fade));
      g.fillColor = this.color;
      for (let b = 0; b < bars; b++) {
        const fan = bars === 1 ? 0 : (b - 1) * 0.26; // 左右各偏約 15°
        const cs = Math.cos(fan), sn = Math.sin(fan);
        const lenK = b === 1 || bars === 1 ? 1 : 0.7;
        const hx = back * cs * head * lenK, hy = sn * head * lenK;
        const tx = back * cs * tail, ty = sn * tail;
        g.moveTo(s.x + tx, sy + ty + hw);
        g.lineTo(s.x + hx, sy + hy);
        g.lineTo(s.x + tx, sy + ty - hw);
        g.close();
        g.fill();
      }
      const rk = Math.min(1, t / 0.2);
      if (bars === 3 && rk < 1) { // 爆擊衝擊環：很快長大、變細、淡掉
        const rr = 10 + 26 * easeValue('quadOut', rk);
        this.color.set(255, 244, 214, 255 * spec.alpha * (1 - rk));
        g.strokeColor = this.color;
        g.lineWidth = Math.max(1, 3 * (1 - rk));
        g.circle(s.x, sy, rr);
        g.stroke();
      }
      this.color.set(rc[0], rc[1], rc[2], alpha);
      g.fillColor = this.color;
    }
    const reachK = sparkReachScale(s.hit, spec, getBattleJuice().sparks);
    for (let i = 0; i < spec.count; i++) {
      const h1 = hash(s.seed + i * 3.1), h2 = hash(s.seed + i * 5.7 + 1), h3 = hash(s.seed + i * 9.3 + 2);
      // aim 開：以被打飛方向為中軸、上抬 liftDeg 的扇形（左右依 s.dir 鏡射）；關：舊版向上 15°～165° 的扇形
      let ang: number;
      if (aim.enabled) {
        const spread = (h1 * 2 - 1) * aim.coneDeg + aim.liftDeg;
        ang = (s.dir > 0 ? 180 - spread : spread) * Math.PI / 180; // 朝攻擊者（攻擊反方向）噴
      } else ang = (15 + h1 * 150) * Math.PI / 180;
      const sp = spec.speedPx * (0.45 + 0.75 * h2) * reachK;
      const grav = spec.gravityPx * reachK;
      const vx = Math.cos(ang) * sp, vy = Math.sin(ang) * sp;
      const px = s.x + vx * t, py = s.y + vy * t - 0.5 * grav * t * t;
      const cvx = vx, cvy = vy - grav * t; // 目前速度
      const cl = Math.hypot(cvx, cvy) || 1;
      const ux = cvx / cl, uy = cvy / cl;
      const len = spec.lenPx * (0.6 + 0.7 * h3) * Math.min(1, 0.35 + cl / (spec.speedPx * reachK));
      const hw = spec.widthPx * 0.5 * (1 - 0.5 * u);
      g.moveTo(px + ux * hw, py + uy * hw);
      g.lineTo(px - uy * hw, py + ux * hw);
      g.lineTo(px - ux * len, py - uy * len);
      g.lineTo(px + uy * hw, py - ux * hw);
      g.close();
      g.fill();
    }
  }

  /** 死亡碎光：小菱形碎片從腳邊往上飄，邊飄邊縮小淡出，色階由暖白轉淡金；沒有重力，像魂光散去。 */
  private drawShards(g: Graphics, s: Slot, u: number, c: ReturnType<typeof getBattleJuice>['deathFx']): void {
    const spec = s.big ? c.general : c.troop;
    const fade = Math.pow(1 - u, 1.1);
    const rise = easeValue('quadOut', u);
    this.color.set(c.color[0], c.color[1], c.color[2], 255 * spec.alpha * fade);
    g.fillColor = this.color;
    for (let i = 0; i < spec.count; i++) {
      const h1 = hash(s.seed + i * 4.3), h2 = hash(s.seed + i * 6.1 + 1), h3 = hash(s.seed + i * 8.9 + 2);
      const px = s.x + (h1 * 2 - 1) * spec.spreadPx * (0.4 + 0.6 * rise) + Math.sin((u * 5 + h3 * 6.28)) * 3;
      const py = s.y + spec.riseSpeedPx * spec.sec * rise * (0.45 + 0.8 * h2);
      const r = spec.sizePx * (0.6 + 0.8 * h3) * (1 - 0.65 * u);
      g.moveTo(px, py + r * 1.5);
      g.lineTo(px + r, py);
      g.lineTo(px, py - r * 1.5);
      g.lineTo(px - r, py);
      g.close();
      g.fill();
    }
  }

  /** 弧形劍光：頭端先掃過去、尾端漸隱；掃完後整條淡出。 */
  private drawTrail(g: Graphics, s: Slot, u: number, c: ReturnType<typeof getBattleJuice>['bladeTrail']): void {
    const sweep = (c.sweepDeg * Math.PI) / 180;
    const startAng = sweep * 0.5;
    const head = easeValue('cubicOut', Math.min(1, u / 0.6));
    const tailLen = 0.55;
    const fade = u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4;
    const cx = s.x + s.dir * c.arcRadiusPx * 0.35;
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const a0 = Math.max(0, head - tailLen * (1 - i / TRAIL_SEGMENTS));
      const a1 = Math.max(0, head - tailLen * (1 - (i + 1) / TRAIL_SEGMENTS));
      if (a1 <= 0) continue;
      const w = (i + 1) / TRAIL_SEGMENTS;
      const ang0 = startAng - sweep * a0;
      const ang1 = startAng - sweep * a1;
      this.color.set(c.color[0], c.color[1], c.color[2], 255 * c.alpha * fade * w);
      g.strokeColor = this.color;
      g.lineWidth = Math.max(1, c.widthPx * w);
      g.moveTo(cx + s.dir * c.arcRadiusPx * Math.cos(ang0), s.y + c.arcRadiusPx * 0.8 * Math.sin(ang0));
      g.lineTo(cx + s.dir * c.arcRadiusPx * Math.cos(ang1), s.y + c.arcRadiusPx * 0.8 * Math.sin(ang1));
      g.stroke();
    }
  }

  /** 殘影：身後幾道收尖的速度楔形（頭寬尾尖，由寬端往身後拖），越下面越短越淡，依序晚一點淡出。 */
  private drawGhost(g: Graphics, s: Slot, u: number, c: ReturnType<typeof getBattleJuice>['afterimage']): void {
    for (let i = 0; i < c.count; i++) {
      const lag = i / (c.count + 1);
      const k = u <= lag ? 0 : Math.min(1, (u - lag) / (1 - lag));
      if (k >= 1) continue;
      const a = c.alpha * 2.2 * (1 - k) * (1 - i / (c.count + 1)) * (u < 0.15 ? u / 0.15 : 1);
      if (a <= 0.003) continue;
      this.color.set(c.color[0], c.color[1], c.color[2], Math.min(255, 255 * a));
      g.fillColor = this.color;
      const yy = s.y + (i - (c.count - 1) / 2) * c.heightPx * 0.4;
      const len = c.spacingPx * 3.2 * (1 - i * 0.12) * (0.6 + 0.4 * (1 - k));
      const hw = c.widthPx * 0.5 * (1 - i * 0.15);
      const x0 = s.x - s.dir * 4;
      g.moveTo(x0, yy + hw);
      g.lineTo(x0 - s.dir * len, yy);
      g.lineTo(x0, yy - hw);
      g.close();
      g.fill();
    }
  }
}
