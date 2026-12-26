// @spec-source → Issue #2139（奧義漫畫分鏡 cut-in）；1226-d 收尾重做（刀光 → 衝出 → 落地震波）
/**
 * UltOutroTimeline — 奧義特寫收尾與落地震波的時間軸、貼圖像素（純函式，不碰 cc）。
 *
 * 收尾（特寫疊層，約 0.3 秒）：一道金白刀光 0.12 秒內掃過並收掉 → 招名先淡出 → 立繪帶殘影衝出畫面，背景回到戰場。
 * 落地（戰場，0.45 秒）：地面裂光、震波、塵土、碎石，播完才接傷害演出。
 * 減少動態：不衝出、沒有刀光、不飛石，只留淡出與一圈淡震波。
 *
 * Unity 對照：Timeline 上的曲線取樣，加上兩張程式產生的粒子貼圖。
 */

/** 刀光從出現到收掉的秒數 */
export const BLADE_SECONDS = 0.12;
/** 招名與武將名淡出秒數：要在立繪衝出前收完 */
export const TITLE_FADE_SECONDS = 0.08;
/** 落地震波總秒數 */
export const LANDING_SECONDS = 0.45;

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
const easeIn = (u: number): number => u * u;
const easeOut = (u: number): number => 1 - (1 - u) * (1 - u);

export interface OutroSample {
  /** 刀光：掃過的長度比例與透明度 */
  bladeSweep: number;
  bladeAlpha: number;
  /** 招名與武將名 */
  titleAlpha: number;
  /** 立繪往刀光方向位移（佔畫面寬的比例）與透明度 */
  dash: number;
  heroAlpha: number;
}

/** t：進入收尾後的秒數；total：收尾總秒數（重播、組合奧義會縮短，各段等比縮） */
export function sampleOutro(t: number, total: number, reduceMotion: boolean): OutroSample {
  const span = total > 0 ? total : 0.001;
  const u = clamp01(t / span);
  if (reduceMotion) return { bladeSweep: 0, bladeAlpha: 0, titleAlpha: 1 - u, dash: 0, heroAlpha: 1 - u };
  const scale = Math.min(1, span / 0.3);
  const b = t / (BLADE_SECONDS * scale);
  const start = TITLE_FADE_SECONDS * scale;
  const d = clamp01((t - start) / Math.max(0.001, span - start));
  return {
    bladeSweep: easeOut(clamp01(b * 1.6)),
    bladeAlpha: b >= 1 ? 0 : b < 0.6 ? 1 : 1 - (b - 0.6) / 0.4,
    titleAlpha: 1 - clamp01(t / start),
    dash: easeIn(d) * 0.9,
    heroAlpha: 1 - easeIn(d),
  };
}

export interface LandingSample {
  /** 中心熱光 */
  core: number;
  /** 地面暗痕 */
  scorch: number;
  /** 震波半徑（相對基準半徑）與透明度 */
  ring: number;
  ringAlpha: number;
  /** 塵土展開 0～1 與透明度 */
  dust: number;
  dustAlpha: number;
  /** 碎石飛行進度 0～1 */
  rock: number;
  rockAlpha: number;
}

export function sampleLanding(t: number, reduceMotion: boolean): LandingSample {
  const u = clamp01(t / LANDING_SECONDS);
  const fade = clamp01((1 - u) / 0.45);
  return {
    core: reduceMotion ? 0 : Math.pow(1 - u, 2.4),
    scorch: reduceMotion ? 0 : 0.7 * clamp01(u / 0.08) * fade,
    ring: reduceMotion ? 1 : 0.25 + 1.55 * easeOut(u),
    ringAlpha: (reduceMotion ? 0.35 : 0.9) * Math.pow(1 - u, 1.2),
    dust: easeOut(u),
    dustAlpha: reduceMotion ? 0 : 0.9 * clamp01(u / 0.12) * fade,
    rock: u,
    rockAlpha: reduceMotion ? 0 : fade,
  };
}

/** 一顆塵土或碎石的固定參數；用黃金分割排開，不用亂數，畫面可重現 */
export interface LandingPiece { angle: number; reach: number; size: number; lift: number; shade: number }

export function landingPieces(count: number, seed: number): LandingPiece[] {
  const frac = (v: number): number => v - Math.floor(v);
  const out: LandingPiece[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      angle: frac(i * 0.618034 + seed) * Math.PI * 2,
      reach: 0.45 + 0.65 * frac(i * 0.7548777 + seed * 1.7),
      size: 0.6 + 0.8 * frac(i * 0.5698403 + seed * 2.3),
      lift: 0.35 + 0.65 * frac(i * 0.4301597 + seed * 3.1),
      shade: frac(i * 0.2451223 + seed * 0.9),
    });
  }
  return out;
}

const hash = (x: number, y: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function valueNoise(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const top = hash(x0, y0) + (hash(x0 + 1, y0) - hash(x0, y0)) * sx;
  const bottom = hash(x0, y0 + 1) + (hash(x0 + 1, y0 + 1) - hash(x0, y0 + 1)) * sx;
  return top + (bottom - top) * sy;
}

export const LANDING_TEX_SIZE = 64;
export type LandingTexture = 'dust' | 'ring' | 'rock' | 'flat';

/** 程式產生的粒子貼圖（RGBA）：塵團有雜訊破邊、震波環粗細不均、碎石有明暗面；flat 是純白底（暗幕、黑邊用） */
export function buildLandingPixels(kind: LandingTexture, size: number = LANDING_TEX_SIZE): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x - c) / (size / 2);
      const ny = (y - c) / (size / 2);
      const d = Math.sqrt(nx * nx + ny * ny);
      const n = 0.6 * valueNoise(x / 9, y / 9) + 0.4 * valueNoise(x / 4 + 31, y / 4 + 17);
      let light = 1;
      let alpha = 1;
      if (kind === 'dust') {
        alpha = clamp01((1 - d) * 1.5) * clamp01((n - 0.22) * 2.4);
        light = 0.62 + 0.38 * clamp01(0.55 - ny * 0.6 + (n - 0.5));
      } else if (kind === 'ring') {
        const w = 0.05 + 0.07 * n;
        const e = (d - 0.82) / w;
        alpha = Math.exp(-e * e) * (0.45 + 0.75 * n);
      } else if (kind === 'rock') {
        const a = Math.atan2(ny, nx);
        const edge = 0.62 + 0.14 * Math.cos(a * 3 + 0.7) + 0.1 * Math.cos(a * 5 + 2.1);
        alpha = clamp01((edge - d) * 14);
        light = nx * 0.5 - ny * 0.8 > 0.12 ? 1 : 0.5;
      }
      const o = (y * size + x) * 4;
      const v = Math.round(clamp01(light) * 255);
      data[o] = v;
      data[o + 1] = v;
      data[o + 2] = v;
      data[o + 3] = Math.round(clamp01(alpha) * 255);
    }
  }
  return data;
}
