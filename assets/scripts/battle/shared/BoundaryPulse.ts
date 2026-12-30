/**
 * BoundaryPulse — 邊界傷害的縮放脈衝與抬升取樣（PROG-2-11110）。不碰 cc，單元測試可直接跑。
 *
 * 時序與 3D 後備相同：前 40% 上升（ease-out）、後 60% 回落（ease-in）。
 * Spine 單位由 SpineUnitOverlay 每幀呼叫，併入位置與縮放計算；不能再靠隱藏的 visualNode tween。
 */

/** 40% 時間拉到峰值，其餘回落（與 3D 後備 tween 的 0.4／0.6 切分一致）。 */
const RISE_FRACTION = 0.4;
/** Y 方向的縮放振幅比例（原本 X/Z 放大 5%、Y 放大 3%）。 */
const PULSE_Y_RATIO = 0.6;

export interface BoundaryPulseSample {
  scaleX: number;
  scaleY: number;
  /** 往上抬的像素量（0 = 原位）。 */
  dyPx: number;
}

const REST: BoundaryPulseSample = { scaleX: 1, scaleY: 1, dyPx: 0 };

/**
 * 取樣脈衝。elapsed 超出 [0, durationSec) 或數值不合法時回到原位。
 * scaleAmp 為 0（例如減少動態）時只剩抬升；liftPx 為 0 時只剩縮放。
 */
export function sampleBoundaryPulse(elapsed: number, durationSec: number, liftPx: number, scaleAmp: number): BoundaryPulseSample {
  if (!(durationSec > 0) || !Number.isFinite(elapsed) || elapsed < 0 || elapsed >= durationSec) return REST;
  const amp = Number.isFinite(scaleAmp) && scaleAmp > 0 ? scaleAmp : 0;
  const lift = Number.isFinite(liftPx) && liftPx > 0 ? liftPx : 0;
  const k = elapsed / durationSec;
  const phase = k < RISE_FRACTION
    ? Math.sin((k / RISE_FRACTION) * Math.PI / 2)
    : Math.cos(((k - RISE_FRACTION) / (1 - RISE_FRACTION)) * Math.PI / 2);
  return {
    scaleX: 1 + amp * phase,
    scaleY: 1 + amp * PULSE_Y_RATIO * phase,
    dyPx: lift * phase,
  };
}
