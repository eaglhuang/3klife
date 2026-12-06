// PROG-2-10393：戰場天氣視覺層的資料解析與粒子推進，純 TS、不依賴 cc，供單元測試。
// 只管「畫面氛圍」；天氣對戰鬥的數值影響在 core/systems 的天氣規則，這裡完全不碰。
// 座標為戰場疊層中心原點、y 向上（與 Cocos UI 節點一致），速度單位 px/秒。
// Unity 對照：像 ParticleSystem 的 Emission＋Velocity over Lifetime＋Wrap，自己算位置、交給 View 畫。

export type WeatherFxTier = 'high' | 'low';

export interface FxRange { min: number; max: number }
export interface FxColor { r: number; g: number; b: number }

export interface WeatherTintSpec { color: FxColor; alpha: number }
export interface WeatherStreakSpec {
  count: number; color: FxColor; alpha: FxRange; length: FxRange; width: number; speed: FxRange;
  /** 行進方向與正下方的夾角（度）；0 = 垂直落下，90 = 水平往右 */
  angleDeg: number;
}
export interface WeatherDotSpec {
  count: number; color: FxColor; alpha: FxRange; size: FxRange; vx: FxRange; vy: FxRange;
  swayPx: number; swayPeriodSec: number; twinkle: boolean;
  /** 外緣光暈（淡色較大的圓，畫在小點後面）；沒有則不畫 */
  halo: { color: FxColor; scale: number; alpha: number } | null;
}
export interface WeatherBlobSpec {
  count: number; color: FxColor; alpha: FxRange; size: FxRange; vx: FxRange; vy: FxRange; breathePeriodSec: number;
}
export interface WeatherFlashSpec { color: FxColor; alpha: number; intervalSec: FxRange; durationSec: number }
/** 水窪漣漪：地面上一圈圈向外擴散的扁橢圓，擴散完再於隨機位置重生（單層重用，不增建節點） */
export interface WeatherRippleSpec {
  count: number; color: FxColor; alpha: FxRange; radius: FxRange; lifeSec: FxRange; strokeWidth: number;
}

/** 某天氣在某畫質下的最終規格（粒子數已乘畫質倍率） */
export interface WeatherFxSpec {
  tint: WeatherTintSpec | null;
  streaks: WeatherStreakSpec | null;
  dots: WeatherDotSpec | null;
  blobs: WeatherBlobSpec | null;
  ripples: WeatherRippleSpec | null;
  flash: WeatherFlashSpec | null;
  /** 推進間隔秒；0 = 每幀。低畫質約 30Hz，累積時間一次推進，速度不變 */
  stepIntervalSec: number;
}

/**
 * 小視窗分級：實體視窗寬度 ≤ maxFrameWidth 時，線條加粗、透明度與小點放大（沿用現有降級邏輯，不寫死解析度）。
 * 原因：戰場以高度適配縮放，812x375 時設計像素再乘約 0.35，線寬與小點幾乎看不見。
 */
export interface WeatherSmallScreenRule {
  maxFrameWidth: number;
  lineWidthScale: number;
  alphaScale: number;
  sizeScale: number;
}

export interface WeatherFxConfig {
  seed: number;
  tiers: Record<WeatherFxTier, { countScale: number; stepIntervalSec: number }>;
  weathers: Record<string, Partial<Omit<WeatherFxSpec, 'stepIntervalSec'>>>;
  smallScreen: WeatherSmallScreenRule | null;
}

/** 單一天氣同時存在的粒子數硬上限（資料填再大也不超過，保手機記憶體與 CPU） */
export const WEATHER_FX_MAX_STREAKS = 140;
export const WEATHER_FX_MAX_DOTS = 100;
export const WEATHER_FX_MAX_BLOBS = 10;
export const WEATHER_FX_MAX_RIPPLES = 12;
/** 漣漪橢圓的縱橫比（地面透視壓扁） */
export const RIPPLE_FLATNESS = 0.4;

/**
 * 實體畫面高度比例（物理像素／畫面高）與夾制範圍。
 * 1080 高 → 線條約 2.4px、小點約 3px；375 高（812x375）仍落在下限，不改變小視窗既有效果。
 */
export const WEATHER_LINE_PX_PER_FRAME_H = 0.0022;
export const WEATHER_LINE_PX_MIN = 2;
export const WEATHER_LINE_PX_MAX = 3.2;
export const WEATHER_DOT_PX_PER_FRAME_H = 0.0028;
export const WEATHER_DOT_PX_MIN = 2.5;
export const WEATHER_DOT_PX_MAX = 4.5;

/**
 * 粒子可視區（棋盤畫面）：畫布大於設計解析度時（如 812x375 高度適配會露出左右黑邊），
 * 只用設計解析度範圍撒點、繞回，避免粒子飄進黑邊。畫布小於設計時用畫布本身。
 */
export function weatherPlayfieldSize(canvasW: number, canvasH: number, designW: number, designH: number): { w: number; h: number } {
  const w = designW > 0 ? Math.min(canvasW, designW) : canvasW;
  const h = designH > 0 ? Math.min(canvasH, designH) : canvasH;
  return { w: Math.max(0, w), h: Math.max(0, h) };
}

/** 依畫面實體高度算目標物理像素，並夾在 [min, max] */
export function weatherPhysicalPx(frameH: number, perFrameH: number, min: number, max: number): number {
  const v = frameH > 0 ? frameH * perFrameH : min;
  return Math.min(max, Math.max(min, v));
}

/** 物理像素換成設計像素（設計像素 × scale = 物理像素）；scale 無效時回傳 0（不設下限） */
export function weatherMinDesignSize(physicalPx: number, scale: number): number {
  return scale > 0 ? physicalPx / scale : 0;
}

/** 把一個數夾在 ±half 之內（粒子半徑留邊用） */
export function clampToHalf(v: number, half: number): number {
  return Math.min(half, Math.max(-half, v));
}

/** 線條尾端夾在可視區內（頭已由繞回保證在內）：尾巴不伸進黑邊 */
export function clampStreakTail(x: number, y: number, dx: number, dy: number, len: number, hw: number, hh: number): { x: number; y: number } {
  return { x: clampToHalf(x - dx * len, hw), y: clampToHalf(y - dy * len, hh) };
}

/** 週期繞回：超出 ±half 的值平移一個週期回到另一側 */
export function wrapInto(v: number, half: number): number {
  if (v > half) return v - 2 * half;
  if (v < -half) return v + 2 * half;
  return v;
}

const DEFAULT_TIERS: WeatherFxConfig['tiers'] = {
  high: { countScale: 1, stepIntervalSec: 0 },
  low: { countScale: 0.5, stepIntervalSec: 1 / 30 },
};

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function range(v: unknown, d: FxRange): FxRange {
  if (Array.isArray(v) && v.length >= 2) {
    const a = num(v[0], d.min);
    const b = num(v[1], d.max);
    return { min: Math.min(a, b), max: Math.max(a, b) };
  }
  return d;
}

/** "#rrggbb" → 0~255 三色；格式不對回傳白色 */
export function parseFxColor(v: unknown): FxColor {
  if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) {
    return { r: parseInt(v.slice(1, 3), 16), g: parseInt(v.slice(3, 5), 16), b: parseInt(v.slice(5, 7), 16) };
  }
  return { r: 255, g: 255, b: 255 };
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

function parseTint(v: unknown): WeatherTintSpec | null {
  if (!isRec(v)) return null;
  const alpha = clamp01(num(v.alpha, 0));
  return alpha > 0 ? { color: parseFxColor(v.color), alpha } : null;
}
function parseStreaks(v: unknown): WeatherStreakSpec | null {
  if (!isRec(v)) return null;
  const count = Math.max(0, Math.floor(num(v.count, 0)));
  if (count === 0) return null;
  return {
    count, color: parseFxColor(v.color), alpha: range(v.alpha, { min: 0.3, max: 0.5 }),
    length: range(v.length, { min: 20, max: 40 }), width: Math.max(0.5, num(v.width, 1.5)),
    speed: range(v.speed, { min: 800, max: 1000 }), angleDeg: num(v.angleDeg, 0),
  };
}
function parseDots(v: unknown): WeatherDotSpec | null {
  if (!isRec(v)) return null;
  const count = Math.max(0, Math.floor(num(v.count, 0)));
  if (count === 0) return null;
  return {
    count, color: parseFxColor(v.color), alpha: range(v.alpha, { min: 0.3, max: 0.6 }),
    size: range(v.size, { min: 3, max: 5 }), vx: range(v.vx, { min: 0, max: 0 }), vy: range(v.vy, { min: 0, max: 0 }),
    swayPx: Math.max(0, num(v.swayPx, 0)), swayPeriodSec: Math.max(0.2, num(v.swayPeriodSec, 4)), twinkle: v.twinkle === true,
    halo: isRec(v.halo) ? { color: parseFxColor(v.halo.color), scale: Math.max(1, num(v.halo.scale, 1.6)), alpha: Math.min(1, Math.max(0, num(v.halo.alpha, 0.3))) } : null,
  };
}
function parseBlobs(v: unknown): WeatherBlobSpec | null {
  if (!isRec(v)) return null;
  const count = Math.max(0, Math.floor(num(v.count, 0)));
  if (count === 0) return null;
  return {
    count, color: parseFxColor(v.color), alpha: range(v.alpha, { min: 0.1, max: 0.2 }),
    size: range(v.size, { min: 600, max: 900 }), vx: range(v.vx, { min: 0, max: 0 }), vy: range(v.vy, { min: 0, max: 0 }),
    breathePeriodSec: Math.max(0, num(v.breathePeriodSec, 0)),
  };
}
function parseRipples(v: unknown): WeatherRippleSpec | null {
  if (!isRec(v)) return null;
  const count = Math.max(0, Math.floor(num(v.count, 0)));
  if (count === 0) return null;
  return {
    count, color: parseFxColor(v.color), alpha: range(v.alpha, { min: 0.2, max: 0.4 }),
    radius: range(v.radius, { min: 14, max: 30 }), lifeSec: range(v.lifeSec, { min: 1.2, max: 2.4 }),
    strokeWidth: Math.max(0.5, num(v.strokeWidth, 1.5)),
  };
}
function parseFlash(v: unknown): WeatherFlashSpec | null {
  if (!isRec(v)) return null;
  const alpha = clamp01(num(v.alpha, 0));
  if (alpha <= 0) return null;
  return { color: parseFxColor(v.color), alpha, intervalSec: range(v.intervalSec, { min: 4, max: 9 }), durationSec: Math.max(0.1, num(v.durationSec, 0.4)) };
}

/** 讀 battle-weather-fx.json；缺欄位補預設，整份壞掉回傳 null（呼叫端就不畫天氣） */
export function parseWeatherFxConfig(raw: unknown): WeatherFxConfig | null {
  if (!isRec(raw) || !isRec(raw.weathers)) return null;
  const tiers = { high: { ...DEFAULT_TIERS.high }, low: { ...DEFAULT_TIERS.low } };
  if (isRec(raw.tiers)) {
    for (const key of ['high', 'low'] as const) {
      const t = raw.tiers[key];
      if (isRec(t)) tiers[key] = { countScale: Math.max(0, num(t.countScale, tiers[key].countScale)), stepIntervalSec: Math.max(0, num(t.stepIntervalSec, tiers[key].stepIntervalSec)) };
    }
  }
  const weathers: WeatherFxConfig['weathers'] = {};
  for (const [code, entry] of Object.entries(raw.weathers)) {
    if (!isRec(entry)) continue;
    weathers[code] = {
      tint: parseTint(entry.tint), streaks: parseStreaks(entry.streaks), dots: parseDots(entry.dots),
      blobs: parseBlobs(entry.blobs), ripples: parseRipples(entry.ripples), flash: parseFlash(entry.flash),
    };
  }
  return { seed: Math.floor(num(raw.seed, 1)), tiers, weathers, smallScreen: parseSmallScreen(raw.smallScreen) };
}

function parseSmallScreen(v: unknown): WeatherSmallScreenRule | null {
  if (!isRec(v)) return null;
  const rule: WeatherSmallScreenRule = {
    maxFrameWidth: Math.max(0, num(v.maxFrameWidth, 0)),
    lineWidthScale: Math.max(1, num(v.lineWidthScale, 1)),
    alphaScale: Math.max(1, num(v.alphaScale, 1)),
    sizeScale: Math.max(1, num(v.sizeScale, 1)),
  };
  return rule.maxFrameWidth > 0 ? rule : null;
}

/** 依實體視窗寬度套用小視窗分級；寬度超過門檻或沒有規則就原樣回傳（大視窗維持細淡） */
export function applySmallScreen(spec: WeatherFxSpec | null, rule: WeatherSmallScreenRule | null, frameWidth: number): WeatherFxSpec | null {
  if (!spec || !rule || !(frameWidth > 0) || frameWidth > rule.maxFrameWidth) return spec;
  const a = (r: FxRange): FxRange => ({ min: Math.min(1, r.min * rule.alphaScale), max: Math.min(1, r.max * rule.alphaScale) });
  const s = (r: FxRange): FxRange => ({ min: r.min * rule.sizeScale, max: r.max * rule.sizeScale });
  return {
    ...spec,
    streaks: spec.streaks ? { ...spec.streaks, width: spec.streaks.width * rule.lineWidthScale, alpha: a(spec.streaks.alpha) } : null,
    dots: spec.dots ? { ...spec.dots, size: s(spec.dots.size), alpha: a(spec.dots.alpha) } : null,
    ripples: spec.ripples ? { ...spec.ripples, strokeWidth: spec.ripples.strokeWidth * rule.lineWidthScale, radius: s(spec.ripples.radius), alpha: a(spec.ripples.alpha) } : null,
  };
}

/**
 * 畫質檔位：手機走 low；網址參數 weatherFx=low／high 可強制（測試與除錯用）。
 * 「off」由呼叫端另外判斷（不畫天氣）。
 */
export function weatherFxTierFor(isMobile: boolean, forced?: string | null): WeatherFxTier {
  if (forced === 'low' || forced === 'high') return forced;
  return isMobile ? 'low' : 'high';
}

/** 依天氣代碼與畫質取規格；沒有這種天氣或沒有任何效果回傳 null */
export function resolveWeatherFxSpec(config: WeatherFxConfig, weather: string, tier: WeatherFxTier): WeatherFxSpec | null {
  const entry = config.weathers[weather];
  if (!entry) return null;
  const t = config.tiers[tier];
  const scaled = <T extends { count: number }>(s: T | null | undefined, cap: number): T | null => {
    if (!s) return null;
    const count = Math.min(cap, Math.max(1, Math.round(s.count * t.countScale)));
    return { ...s, count };
  };
  const spec: WeatherFxSpec = {
    tint: entry.tint ?? null,
    streaks: scaled(entry.streaks, WEATHER_FX_MAX_STREAKS),
    dots: scaled(entry.dots, WEATHER_FX_MAX_DOTS),
    blobs: scaled(entry.blobs, WEATHER_FX_MAX_BLOBS),
    ripples: scaled(entry.ripples, WEATHER_FX_MAX_RIPPLES),
    flash: entry.flash ?? null,
    stepIntervalSec: t.stepIntervalSec,
  };
  return spec.tint || spec.streaks || spec.dots || spec.blobs || spec.ripples || spec.flash ? spec : null;
}

// ─── 偽亂數與粒子 ─────────────────────────────────────────────────────────────

/** mulberry32：固定種子，同一天氣每次撒出一樣的分布（測試可重現） */
export function makeFxRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lerp = (r: FxRange, u: number): number => r.min + (r.max - r.min) * u;

export interface StreakParticle { x: number; y: number; len: number; speed: number; /** 0~2 透明度檔，View 依檔位分批畫 */ tone: number }
export interface DotParticle { x: number; y: number; size: number; alpha: number; vx: number; vy: number; phase: number; sway: number }
export interface BlobParticle { x: number; y: number; size: number; alpha: number; vx: number; vy: number; phase: number }

export interface RippleParticle { x: number; y: number; age: number; life: number; maxR: number; alpha: number }
export interface WeatherParticles { streaks: StreakParticle[]; dots: DotParticle[]; blobs: BlobParticle[]; ripples: RippleParticle[]; rng: () => number }

/** 以區域 width×height（中心原點）撒點 */
export function spawnWeatherParticles(spec: WeatherFxSpec, width: number, height: number, seed: number): WeatherParticles {
  const rng = makeFxRng(seed);
  const hw = width / 2;
  const hh = height / 2;
  const out: WeatherParticles = { streaks: [], dots: [], blobs: [], ripples: [], rng: makeFxRng(seed ^ 0x51ed270b) };
  if (spec.ripples) {
    const r = spec.ripples;
    for (let i = 0; i < r.count; i++) {
      // 初始相位隨機，免得所有漣漪同一拍擴散
      const life = lerp(r.lifeSec, rng());
      out.ripples.push({ x: (rng() * 2 - 1) * hw * 0.9, y: (rng() * 2 - 1) * hh * 0.9, age: rng() * life, life, maxR: lerp(r.radius, rng()), alpha: lerp(r.alpha, rng()) });
    }
  }
  if (spec.streaks) {
    const s = spec.streaks;
    for (let i = 0; i < s.count; i++) {
      out.streaks.push({ x: (rng() * 2 - 1) * hw, y: (rng() * 2 - 1) * hh, len: lerp(s.length, rng()), speed: lerp(s.speed, rng()), tone: Math.min(2, Math.floor(rng() * 3)) });
    }
  }
  if (spec.dots) {
    const d = spec.dots;
    for (let i = 0; i < d.count; i++) {
      out.dots.push({ x: (rng() * 2 - 1) * hw, y: (rng() * 2 - 1) * hh, size: lerp(d.size, rng()), alpha: lerp(d.alpha, rng()), vx: lerp(d.vx, rng()), vy: lerp(d.vy, rng()), phase: rng() * Math.PI * 2, sway: 0.6 + rng() * 0.8 });
    }
  }
  if (spec.blobs) {
    const b = spec.blobs;
    for (let i = 0; i < b.count; i++) {
      out.blobs.push({ x: (rng() * 2 - 1) * hw, y: (rng() * 2 - 1) * hh * 0.8, size: lerp(b.size, rng()), alpha: lerp(b.alpha, rng()), vx: lerp(b.vx, rng()), vy: lerp(b.vy, rng()), phase: rng() * Math.PI * 2 });
    }
  }
  return out;
}

/** 線條粒子的單位行進向量：往下偏右 angleDeg 度（y 向上，所以 y 為負） */
export function streakDirection(angleDeg: number): { dx: number; dy: number } {
  const a = (angleDeg * Math.PI) / 180;
  return { dx: Math.sin(a), dy: -Math.cos(a) };
}

/** 推進一步；出區域的粒子從另一側繞回，數量不變 */
export function stepWeatherParticles(ps: WeatherParticles, spec: WeatherFxSpec, width: number, height: number, dt: number): void {
  const hw = width / 2;
  const hh = height / 2;
  if (spec.streaks) {
    const { dx, dy } = streakDirection(spec.streaks.angleDeg);
    for (const p of ps.streaks) {
      // 頭一律留在可視區內；尾巴由繪製端夾住（clampStreakTail），不伸進黑邊
      p.x = wrapInto(p.x + dx * p.speed * dt, hw);
      p.y = wrapInto(p.y + dy * p.speed * dt, hh);
    }
  }
  for (const p of ps.dots) {
    p.x = wrapInto(p.x + p.vx * dt, hw);
    p.y = wrapInto(p.y + p.vy * dt, hh);
    p.phase += dt;
  }
  for (const p of ps.blobs) {
    p.x = wrapInto(p.x + p.vx * dt, Math.max(0, hw - p.size / 2));
    p.y = wrapInto(p.y + p.vy * dt, Math.max(0, hh - p.size / 2));
    p.phase += dt;
  }
  if (spec.ripples) {
    const r = spec.ripples;
    for (const p of ps.ripples) {
      p.age += dt;
      if (p.age < p.life) continue;
      // 擴散完：於隨機位置重生（沿用同一物件，不配置新記憶體）
      p.x = (ps.rng() * 2 - 1) * hw * 0.9;
      p.y = (ps.rng() * 2 - 1) * hh * 0.9;
      p.age = 0;
      p.life = lerp(r.lifeSec, ps.rng());
      p.maxR = lerp(r.radius, ps.rng());
      p.alpha = lerp(r.alpha, ps.rng());
    }
  }
}

/** 漣漪進度 0~1（0 剛出現、1 擴散完） */
export function rippleProgress(p: RippleParticle): number {
  return Math.min(1, Math.max(0, p.age / p.life));
}

/** 漣漪目前半徑（橫向，設計像素）：一開始小、慢慢擴大 */
export function rippleRadiusNow(p: RippleParticle): number {
  return p.maxR * (0.3 + 0.7 * rippleProgress(p));
}

/** 漣漪目前透明度（0~1）：淡入很快、後段漸隱 */
export function rippleAlphaNow(p: RippleParticle): number {
  const u = rippleProgress(p);
  return p.alpha * Math.min(1, u * 5) * (1 - u);
}

/** 小點的水平擺動位移（疊在基準位置上） */
export function dotSwayX(spec: WeatherDotSpec, p: DotParticle): number {
  return spec.swayPx > 0 ? Math.sin((p.phase * Math.PI * 2) / spec.swayPeriodSec) * spec.swayPx * p.sway : 0;
}

/** 小點目前透明度（0~1）；twinkle 時在 45%~100% 間閃爍 */
export function dotAlphaNow(spec: WeatherDotSpec, p: DotParticle): number {
  return spec.twinkle ? p.alpha * (0.7 + 0.3 * Math.sin(p.phase * 2.4 + p.sway * 7)) : p.alpha;
}

/** 霧團目前透明度（0~1）；有 breathePeriodSec 時緩緩明滅 ±25% */
export function blobAlphaNow(spec: WeatherBlobSpec, p: BlobParticle): number {
  return spec.breathePeriodSec > 0 ? p.alpha * (1 + 0.25 * Math.sin((p.phase * Math.PI * 2) / spec.breathePeriodSec)) : p.alpha;
}

/** 線條透明度檔位（0~2）對應的透明度 */
export function streakAlphaForTone(spec: WeatherStreakSpec, tone: number): number {
  return spec.alpha.min + ((spec.alpha.max - spec.alpha.min) * Math.min(2, Math.max(0, tone))) / 2;
}

// ─── 雷閃 ────────────────────────────────────────────────────────────────────

export interface FlashState { rng: () => number; wait: number; elapsed: number; active: boolean }

export function createFlashState(spec: WeatherFlashSpec, seed: number): FlashState {
  const rng = makeFxRng(seed ^ 0x9e3779b9);
  return { rng, wait: lerp(spec.intervalSec, rng()), elapsed: 0, active: false };
}

/** 閃一下的包絡（0~1）：前半一個大閃、後段一個小回閃 */
export function flashEnvelope(u: number): number {
  const tri = (a: number, b: number): number => {
    if (u <= a || u >= b) return 0;
    const m = (a + b) / 2;
    return u < m ? (u - a) / (m - a) : (b - u) / (b - m);
  };
  return Math.max(tri(0, 0.42), 0.55 * tri(0.5, 0.85));
}

/** 推進雷閃狀態，回傳目前閃光透明度（0 ~ spec.alpha） */
export function stepFlash(st: FlashState, spec: WeatherFlashSpec, dt: number): number {
  if (!st.active) {
    st.wait -= dt;
    if (st.wait > 0) return 0;
    st.active = true;
    st.elapsed = 0;
  }
  st.elapsed += dt;
  if (st.elapsed >= spec.durationSec) {
    st.active = false;
    st.wait = lerp(spec.intervalSec, st.rng());
    return 0;
  }
  return spec.alpha * flashEnvelope(st.elapsed / spec.durationSec);
}
