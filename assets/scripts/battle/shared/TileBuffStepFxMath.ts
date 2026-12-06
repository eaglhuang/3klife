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
  opts: { speedPx: number; gravityPx: number; radiusPx: number },
  seed: number,
  out: StepFxParticle,
): StepFxParticle {
  const n = Math.max(1, Math.floor(count));
  const t = clamp01(k);
  const angle = (i / n) * Math.PI * 2 + hash01(seed * 31 + i) * 0.5;
  const dist = opts.speedPx * t;
  out.x = Math.cos(angle) * dist * 0.9;
  out.y = Math.sin(angle) * dist * 0.45 - opts.gravityPx * t * t;
  out.alpha = 1 - t;
  out.radius = opts.radiusPx * (1 - 0.5 * t);
  return out;
}

/** 依是否為減益選顏色組（回傳 'loss' 或 'gain'，對應 json 的 gain／loss 區塊） */
export function stepFxToneOf(isDebuff: boolean): 'gain' | 'loss' {
  return isDebuff ? 'loss' : 'gain';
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
