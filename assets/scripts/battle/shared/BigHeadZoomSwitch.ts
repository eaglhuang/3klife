// 直屏大頭版：斜角縮放自動切換（段③，第④步純邏輯）。
// 不 import cc。縮放最小／最大由呼叫端傳入（PhonePortraitBoard 用 pinchZoomMin 與 PINCH_ZOOM_MAX）。
// 遲滯：放大過 enterAt 才切全身，縮回 exitAt 以下才切大頭，中間維持原狀，避免邊界抖動。

/** 自動切換開關（段③「AUTO_SWITCH」；預設關，關閉時縮放不換圖） */
export const BIGHEAD_ZOOM_SWITCH = { enabled: false };

/** 切換比例（0＝最小縮放，1＝最大縮放）。進全身門檻高於退回門檻。建議值，待驗收定。 */
export const BIGHEAD_ZOOM_THRESHOLDS = { enterFrac: 0.6, exitFrac: 0.4 };

export type BigHeadZoomShow = 'full' | 'head';

/**
 * 依縮放值決定顯示。
 * - 開關關閉：回 prev（沿用目前狀態，不自動換）。
 * - 最小或更小：大頭。最大以上：全身（超出範圍仍夾住）。
 * - 中間區：超過 enterFrac 才切全身；低於 exitFrac 才切大頭；之間維持 prev。
 * prev 為 null（尚未決定）時，中間區視為大頭。
 */
export function bigHeadZoomShow(
  zoom: number,
  minZoom: number,
  maxZoom: number,
  prev: BigHeadZoomShow | null,
  enabled: boolean = BIGHEAD_ZOOM_SWITCH.enabled,
  thresholds: { enterFrac: number; exitFrac: number } = BIGHEAD_ZOOM_THRESHOLDS,
): BigHeadZoomShow {
  if (!enabled) return prev ?? 'head';
  if (!(maxZoom > minZoom) || !Number.isFinite(zoom) || !Number.isFinite(minZoom) || !Number.isFinite(maxZoom)) {
    return prev ?? 'head';
  }
  const frac = (zoom - minZoom) / (maxZoom - minZoom);
  if (frac >= 1) return 'full';
  if (frac <= 0) return 'head';
  if (frac >= thresholds.enterFrac) return 'full';
  if (frac <= thresholds.exitFrac) return 'head';
  return prev ?? 'head';
}
