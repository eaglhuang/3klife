// @spec-source → docs/agent-briefs/tasks/PROG/PROG-2-10926.md（格子 buff 踏入回饋，複審條目 vfx-ux-backlog 第 10 項）
/**
 * TileBuffStepFxMath — 部隊踏入 buff 格時的格面回饋時間軸（純計算，不碰 cc，單元測試可直接跑）。
 *
 * 畫面由 TileBuffStepFx（View 層）依這裡的結果畫：光環擴散淡出、噴出粒子、倍數字跳動一次。
 * 所有時間都是 0～1 的進度 k，由呼叫端用「已過秒數 ÷ 總秒數」算出；數值來自 tile-buff-step-fx.json。
 *
 * Unity 對照：一組 Tween（ring、particle、text punch）的曲線函式，不掛任何元件。
 */

/** 單顆粒子在某一刻的位置與透明度（相對於踏入點，單位 px，UI 座標） */
export interface StepFxParticle { x: number; y: number; alpha: number; radius: number }

/** 光環半徑（0～1 → startRadius～endRadius），先快後慢（easeOut），透明度線性淡出 */
export function stepFxRing(k: number, startRadius: number, endRadius: number): { radius: number; alpha: number } {
  const t = clamp01(k);
  const eased = 1 - (1 - t) * (1 - t);
  return { radius: startRadius + (endRadius - startRadius) * eased, alpha: 1 - t };
}

/** 倍數字跳動：0 → 峰值 → 0，回傳縮放倍率（峰值 = peakScale，持續 sec 秒，之後為 1） */
export function stepFxBumpScale(elapsedSec: number, peakScale: number, sec: number): number {
  if (!(sec > 0) || !(elapsedSec >= 0) || elapsedSec >= sec) return 1;
  const t = elapsedSec / sec;
  return 1 + (peakScale - 1) * Math.sin(Math.PI * t);
}

/**
 * 第 i 顆粒子在進度 k 的位置：均勻分散在圓周上（每顆角度固定，彼此不重疊），
 * 沿角度向外飛、受一點重力往下墜，透明度隨壽命遞減。
 * @param seed 同一次踏入的隨機種子（避免每次踏入都同一個方向；用格座標即可）
 */
export function stepFxParticleAt(
  i: number,
  count: number,
  k: number,
  opts: { speedPx: number; gravityPx: number; radiusPx: number; spreadX?: number; spreadY?: number },
  seed: number,
  out: StepFxParticle,
): StepFxParticle {
  const n = Math.max(1, Math.floor(count));
  const t = clamp01(k);
  const angle = (i / n) * Math.PI * 2 + hash01(seed * 31 + i) * 0.5;
  const dist = opts.speedPx * t;
  out.x = Math.cos(angle) * dist * (opts.spreadX ?? 0.9);
  out.y = Math.sin(angle) * dist * (opts.spreadY ?? 0.45) - opts.gravityPx * t * t;
  out.alpha = 1 - t;
  out.radius = opts.radiusPx * (1 - 0.5 * t);
  return out;
}

/** 依是否為減益選顏色組（回傳 'loss' 或 'gain'，對應 json 的 gain／loss 區塊） */
export function stepFxToneOf(isDebuff: boolean): 'gain' | 'loss' {
  return isDebuff ? 'loss' : 'gain';
}

// ───────────── 設定檔：逐欄解析與預設退回 ─────────────
// 長度類數值一律是「格寬單位」的比例（unit = 格面半寬，由 View 傳入），不寫死像素，換解析度／縮放時跟著走。

interface ToneConfig { ring: string; particle: string; text: string }
export interface TileBuffStepFxConfig {
  version: number;
  durationSec: number;
  /** 節點底板邊長 ÷ unit（光環與粒子都畫在這個框內，只影響節點大小） */
  boxRatio: number;
  ring: { startRatio: number; endRatio: number; lineWidthRatio: number; ry: number };
  particles: { count: number; speedRatio: number; gravityRatio: number; lifeSec: number; radiusRatio: number; spreadX: number; spreadY: number };
  bump: { scale: number; sec: number };
  label: { fontRatio: number; widthRatio: number; heightRatio: number; riseRatio: number; fadeStartK: number };
  poolMax: number;
  gain: ToneConfig;
  loss: ToneConfig;
}

export const DEFAULT_TILE_BUFF_STEP_FX_CONFIG: Readonly<TileBuffStepFxConfig> = Object.freeze({
  version: 1,
  durationSec: 0.6,
  boxRatio: 2.7,
  ring: { startRatio: 0.23, endRatio: 1, lineWidthRatio: 0.07, ry: 0.42 },
  particles: { count: 10, speedRatio: 1.83, gravityRatio: 1, lifeSec: 0.55, radiusRatio: 0.053, spreadX: 0.9, spreadY: 0.45 },
  bump: { scale: 1.5, sec: 0.3 },
  label: { fontRatio: 0.5, widthRatio: 1.33, heightRatio: 0.6, riseRatio: 0.3, fadeStartK: 0.6 },
  poolMax: 3,
  gain: { ring: '#8BFFA8', particle: '#6EE88C', text: '#E8FFD0' },
  loss: { ring: '#C07BFF', particle: '#B050E6', text: '#F0D8FF' },
});

function obj(v: unknown): Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** 有限數字且在範圍內才採用，否則退回預設（NaN、字串、Infinity、超出範圍都退回） */
function num(v: unknown, fallback: number, min: number, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fallback;
}

function hex(v: unknown, fallback: string): string {
  return typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v) ? v : fallback;
}

function tone(raw: unknown, d: ToneConfig): ToneConfig {
  const r = obj(raw);
  return { ring: hex(r.ring, d.ring), particle: hex(r.particle, d.particle), text: hex(r.text, d.text) };
}

/**
 * 把讀到的 JSON 逐欄檢查成完整設定：缺欄位、型別錯、超出範圍的欄位退回預設，不會產生 NaN 或拋例外。
 * 整份壞掉（null、字串、陣列）就是完整預設。
 */
export function parseTileBuffStepFxConfig(raw: unknown): TileBuffStepFxConfig {
  const d = DEFAULT_TILE_BUFF_STEP_FX_CONFIG;
  const r = obj(raw);
  const ring = obj(r.ring);
  const particles = obj(r.particles);
  const bump = obj(r.bump);
  const label = obj(r.label);
  const durationSec = num(r.durationSec, d.durationSec, 0.05, 2);
  const startRatio = num(ring.startRatio, d.ring.startRatio, 0, 4);
  let endRatio = num(ring.endRatio, d.ring.endRatio, 0.01, 4);
  if (endRatio <= startRatio) endRatio = Math.max(d.ring.endRatio, startRatio + 0.1);
  return {
    version: num(r.version, d.version, 0, 1e6),
    durationSec,
    boxRatio: num(r.boxRatio, d.boxRatio, 0.5, 8),
    ring: {
      startRatio,
      endRatio,
      lineWidthRatio: num(ring.lineWidthRatio, d.ring.lineWidthRatio, 0.005, 0.5),
      ry: num(ring.ry, d.ring.ry, 0.05, 1),
    },
    particles: {
      count: Math.round(num(particles.count, d.particles.count, 1, 32)),
      speedRatio: num(particles.speedRatio, d.particles.speedRatio, 0, 8),
      gravityRatio: num(particles.gravityRatio, d.particles.gravityRatio, 0, 8),
      lifeSec: Math.min(durationSec, num(particles.lifeSec, d.particles.lifeSec, 0.05, 2)),
      radiusRatio: num(particles.radiusRatio, d.particles.radiusRatio, 0.005, 0.5),
      spreadX: num(particles.spreadX, d.particles.spreadX, 0, 2),
      spreadY: num(particles.spreadY, d.particles.spreadY, 0, 2),
    },
    bump: {
      scale: num(bump.scale, d.bump.scale, 1, 3),
      sec: Math.min(durationSec, num(bump.sec, d.bump.sec, 0.05, 2)),
    },
    label: {
      fontRatio: num(label.fontRatio, d.label.fontRatio, 0.1, 2),
      widthRatio: num(label.widthRatio, d.label.widthRatio, 0.2, 4),
      heightRatio: num(label.heightRatio, d.label.heightRatio, 0.1, 2),
      riseRatio: num(label.riseRatio, d.label.riseRatio, 0, 2),
      fadeStartK: num(label.fadeStartK, d.label.fadeStartK, 0, 0.99),
    },
    poolMax: Math.round(num(r.poolMax, d.poolMax, 1, 6)),
    gain: tone(r.gain, d.gain),
    loss: tone(r.loss, d.loss),
  };
}

// ───────────── 減少動態：靜態呈現（PROG-2-11203） ─────────────

/**
 * 減少動態時的一幀：光環固定在起訖半徑中間、倍數字固定停在上浮終點，不擴散、不位移、不縮放、沒有粒子；
 * 只有末段（fadeStartK 之後）整體淡出。總長與一般模式相同。
 */
export function stepFxStaticFrame(k: number, startRadius: number, endRadius: number, fadeStartK: number): { radius: number; alpha: number } {
  const t = clamp01(k);
  const alpha = t <= fadeStartK ? 1 : clamp01((1 - t) / (1 - fadeStartK));
  return { radius: (startRadius + endRadius) / 2, alpha };
}

// ───────────── 節點池（純邏輯，不碰 cc，節點有效性由呼叫端判斷） ─────────────

/**
 * 從池裡取一個槽：先把失效的（節點已被銷毀，例如換場後地面層被清掉）從陣列移除，
 * 再找閒置的重用；沒有閒置且未達上限就建新的；滿了回收播得最久的那個。
 * 回傳的槽一定是有效的（isAlive 為真），呼叫端不用再檢查。
 */
export function acquirePoolSlot<T>(
  slots: T[],
  max: number,
  isAlive: (slot: T) => boolean,
  isBusy: (slot: T) => boolean,
  elapsedOf: (slot: T) => number,
  create: () => T,
): T {
  for (let i = slots.length - 1; i >= 0; i--) {
    if (!isAlive(slots[i])) slots.splice(i, 1);
  }
  const free = slots.find(s => !isBusy(s));
  if (free) return free;
  if (slots.length < Math.max(1, Math.floor(max))) {
    const created = create();
    slots.push(created);
    return created;
  }
  return slots.reduce((a, b) => (elapsedOf(b) > elapsedOf(a) ? b : a));
}

function clamp01(v: number): number {
  if (!(v > 0)) return 0;
  if (v > 1) return 1;
  return v;
}

/** 固定雜湊到 [0,1)：同種子同結果，不用亂數（方便測試與重播一致） */
function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * 由相鄰兩格的投影位移估格面半寬（UI 座標）：取兩個方向水平位移較大者的一半。
 * 量不到（投影失敗、位移為 0 或非有限數）時回傳 fallback，不讓特效尺寸壞掉。
 */
export function cellHalfWidthFromProbe(dxA: number, dxB: number, fallback: number): number {
  const a = Number.isFinite(dxA) ? Math.abs(dxA) : 0;
  const b = Number.isFinite(dxB) ? Math.abs(dxB) : 0;
  const half = Math.max(a, b) / 2;
  return half > 0 ? half : fallback;
}
