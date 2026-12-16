/**
 * 單位接地陰影的純計算（表現層）。
 * 依單位離地高度，回傳陰影的縮放倍率與透明度。不碰引擎節點，方便單元測試。
 */

/** 離地高度達 refHeight 時，陰影縮到的最小倍率 */
export const GROUND_SHADOW_MIN_SCALE = 0.45;
/** 離地高度達 refHeight 時，陰影的最低透明度（0～1） */
export const GROUND_SHADOW_MIN_ALPHA = 0.35;
/** 陰影基準不透明度（與既有 blob 材質的 mainColor.a 一致） */
export const GROUND_SHADOW_BASE_ALPHA = 90;

export interface GroundShadowPose {
  /** 相對於靜止時陰影尺寸的倍率，靜止為 1 */
  readonly scale: number;
  /** 相對於基準不透明度的倍率，靜止為 1 */
  readonly alpha: number;
}

const REST_POSE: GroundShadowPose = { scale: 1, alpha: 1 };

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * 計算陰影姿態。
 * - height <= 0 或非有限數：視為貼地，回傳靜止姿態。
 * - refHeight <= 0：無法換算比例，同樣回傳靜止姿態。
 * - 高度越高，縮放與透明度線性下降，到達下限後停住。
 */
export function groundShadowPose(height: number, refHeight: number): GroundShadowPose {
  if (!Number.isFinite(height) || !Number.isFinite(refHeight) || refHeight <= 0 || height <= 0) return REST_POSE;
  const ratio = height / refHeight;
  return {
    scale: clamp(1 - 0.5 * ratio, GROUND_SHADOW_MIN_SCALE, 1),
    alpha: clamp(1 - 0.65 * ratio, GROUND_SHADOW_MIN_ALPHA, 1),
  };
}

/** 把姿態的透明度倍率換算成材質 mainColor.a（0～255 整數） */
export function groundShadowAlphaByte(alpha: number): number {
  return Math.round(GROUND_SHADOW_BASE_ALPHA * clamp(alpha, 0, 1));
}
