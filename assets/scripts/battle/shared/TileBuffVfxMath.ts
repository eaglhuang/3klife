// @spec-source → docs/agent-briefs/tasks/PROG/PROG-2-9734.md（buff 格靜態光圈＋部隊吃到 buff 腳下特效）
/**
 * TileBuffVfxMath — buff 格特效的純計算（不碰 cc，單元測試可直接跑）。
 *
 * 1. 疊層分級：倍數 → 第幾級（光圈圈數、刻度數、亮度），3 倍與 5 倍必須落在不同級。
 * 2. 腳下特效時間軸：吃到 buff 當下開始循環，持續 durationSec，最後 fadeOutSec 淡出；回傳 0～1 的整體透明度。
 * 3. 腳下特效插槽表：同一部隊重複吃到只重啟不疊加；插槽滿了回收最舊的；時間到自動釋放（供 View 層節點池重用）。
 *
 * Unity 對照：Tier 查表是 ScriptableObject 取值；插槽表是 ParticleSystem 池的「誰在用哪一個」登記簿。
 */

/** 格子 buff 字字級（棋盤座標，世界縮放 1）：「命」等圖示字 20→24，有效 ≥24px；圖示圓 36 內放得下，不溢出 */
export const TILE_BUFF_GLYPH_FONT_SIZE = 24;
/** 格子 buff 數量字（×2、×4）字級：維持 30，≥24px */
export const TILE_BUFF_AMOUNT_FONT_SIZE = 30;

export interface TileBuffTier { minFactor: number }

/** 倍數落在第幾級（0 起算）：取 minFactor 不超過倍數的最後一級 */
export function tileBuffTierIndex(tiers: readonly TileBuffTier[], factor: number): number {
  const f = Number.isFinite(factor) ? factor : 1;
  let idx = 0;
  for (let i = 0; i < tiers.length; i++) if (f >= tiers[i].minFactor) idx = i;
  return idx;
}

/**
 * 格子底框的裝飾種類（PROG-2-9950）：只有增益才畫刻度／刃形三角（攻）或玉符（命）；
 * 減益一律素面，不把金色刃形疊上紫色底框（修前攻÷N 會畫出金刃與刻度，像鋸齒鑲邊）。
 */
export function tileDecorationOf(kind: 'attack' | 'hp', isDebuff: boolean): { ticksAndBlades: boolean; gems: boolean } {
  return { ticksAndBlades: kind === 'attack' && !isDebuff, gems: kind === 'hp' && !isDebuff };
}

/** 由倍數文字（「×3」「÷5」「×2.3」）取出倍數；讀不出來回 1 */
export function tileBuffFactorFromText(amountText: string): number {
  const n = parseFloat(amountText.slice(1));
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/**
 * 腳下特效整體透明度：開頭 fadeInSec 淡入、結尾 fadeOutSec 淡出、中間 1；超過 durationSec 回 0。
 */
export function pickupEnvelope(t: number, durationSec: number, fadeInSec: number, fadeOutSec: number): number {
  if (!Number.isFinite(t) || t < 0 || t >= durationSec) return 0;
  const fin = fadeInSec > 0 ? Math.min(1, t / fadeInSec) : 1;
  const fout = fadeOutSec > 0 ? Math.min(1, (durationSec - t) / fadeOutSec) : 1;
  return Math.min(fin, fout);
}

export interface PickupSlot { index: number; key: string; elapsed: number; busy: boolean }

/** 腳下特效插槽登記簿；View 層用 index 對應節點池 */
export class PickupSlotTable {
  public readonly slots: PickupSlot[];
  /** 統計（QA 讀取）：累計開始次數、累計到期回收次數 */
  public started = 0;
  public expired = 0;

  constructor(capacity: number, private readonly durationSec: number) {
    this.slots = Array.from({ length: capacity }, (_, index) => ({ index, key: '', elapsed: 0, busy: false }));
  }

  /** 開始（或重啟）某部隊的特效；回傳插槽。同一 key 已在播就重啟同一槽；滿了回收播最久的 */
  public start(key: string): PickupSlot {
    let slot = this.slots.find(s => s.busy && s.key === key);
    if (!slot) slot = this.slots.find(s => !s.busy);
    if (!slot) slot = this.slots.reduce((a, b) => (b.elapsed > a.elapsed ? b : a));
    slot.key = key;
    slot.elapsed = 0;
    slot.busy = true;
    this.started++;
    return slot;
  }

  /** 推進時間；回傳本次到期而釋放的插槽（呼叫端據此隱藏節點） */
  public step(dt: number, out: PickupSlot[] = []): PickupSlot[] {
    out.length = 0;
    const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
    for (const s of this.slots) {
      if (!s.busy) continue;
      s.elapsed += d;
      if (s.elapsed >= this.durationSec) { s.busy = false; this.expired++; out.push(s); }
    }
    return out;
  }

  public activeCount(): number {
    let n = 0;
    for (const s of this.slots) if (s.busy) n++;
    return n;
  }

  public releaseAll(): void {
    for (const s of this.slots) s.busy = false;
  }
}

/**
 * 生成過場（PROG-2-10770）：路上 buff 格剛生成時，由小到大回彈並淡入。
 * 數值在 tile-buff-vfx.json 的 spawnFx；設定沒載入或缺欄位時用這裡的預設。
 */
export interface TileBuffSpawnFx {
  durationSec: number;
  startScale: number;
  overshootScale: number;
  rareOvershootScale: number;
  /** 同一批多格依序錯開的秒數 */
  staggerSec: number;
}

export const TILE_BUFF_SPAWN_FX_DEFAULT: TileBuffSpawnFx = {
  durationSec: 0.35,
  startScale: 0.4,
  overshootScale: 1.15,
  rareOvershootScale: 1.3,
  staggerSec: 0.08,
};

/** 同一類音效的最短間隔（毫秒）：同回合連續生成只響一次 */
export const TILE_BUFF_SPAWN_AUDIO_COOLDOWN_MS = 120;

function finitePositive(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback;
}

/** 把設定檔的 spawnFx 補成完整參數；壞值一律退回預設 */
export function resolveTileBuffSpawnFx(raw: Partial<TileBuffSpawnFx> | null | undefined): TileBuffSpawnFx {
  const d = TILE_BUFF_SPAWN_FX_DEFAULT;
  const stagger = typeof raw?.staggerSec === 'number' && Number.isFinite(raw.staggerSec) && raw.staggerSec >= 0 ? raw.staggerSec : d.staggerSec;
  return {
    durationSec: finitePositive(raw?.durationSec, d.durationSec),
    startScale: finitePositive(raw?.startScale, d.startScale),
    overshootScale: finitePositive(raw?.overshootScale, d.overshootScale),
    rareOvershootScale: finitePositive(raw?.rareOvershootScale, d.rareOvershootScale),
    staggerSec: stagger,
  };
}

/**
 * 出場姿態：elapsedSec 小於 0 代表還在錯開等待（隱藏）。前 60% 時間放大到頂點（稀有格頂點較高），
 * 後 40% 回落到 1；透明度前 40% 時間由 0 淡入到 1。
 */
export function tileBuffSpawnPose(elapsedSec: number, fx: TileBuffSpawnFx, rare: boolean): { scale: number; alpha: number; done: boolean } {
  const t = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  if (t < 0) return { scale: fx.startScale, alpha: 0, done: false };
  const k = Math.min(1, t / fx.durationSec);
  const peak = rare ? fx.rareOvershootScale : fx.overshootScale;
  const rise = 0.6;
  const easeOut = (x: number): number => 1 - (1 - x) * (1 - x) * (1 - x);
  const scale = k < rise
    ? fx.startScale + (peak - fx.startScale) * easeOut(k / rise)
    : peak + (1 - peak) * easeOut((k - rise) / (1 - rise));
  return { scale, alpha: Math.min(1, k / 0.4), done: k >= 1 };
}

/**
 * 踩上瞬間的爆發環（PROG-2-11068）：只在 buff 被吃到的當下播一次，時長 PICKUP_BURST_SEC，
 * 獨立於 2.5 秒的循環之外（不延長循環、也不計入循環的淡出）。
 * 回傳 scale（相對於腳下橢圓的倍率，0.45 往外擴到 1.2）與 alpha（先亮後快速淡出）。
 * 減少動態（reduceMotion）時呼叫端不播，這裡不判斷偏好。
 */
export const PICKUP_BURST_SEC = 0.3;

export function pickupBurstFrame(t: number, burstSec: number = PICKUP_BURST_SEC): { scale: number; alpha: number } {
  if (!Number.isFinite(t) || t < 0 || !(burstSec > 0) || t >= burstSec) return { scale: 0, alpha: 0 };
  const u = t / burstSec;
  const e = 1 - (1 - u) * (1 - u);
  return { scale: 0.45 + 0.75 * e, alpha: Math.pow(1 - u, 1.5) };
}
