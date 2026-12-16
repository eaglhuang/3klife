/**
 * GeneralHeadroom — 武將頭頂被畫面上方資訊列蓋住時，算「顯示位置往下移多少、必要時再縮多少」（純函式，只動顯示）。
 *
 * 規則：頭頂 = 腳底 + 身高；超出資訊列下緣（topLimitY）才動，沒被蓋住的不動。
 * 先往下移（最多 maxShift，免得踩到前一排），移到上限仍被蓋住就改為等比縮小（不低於 minScale）。
 * 座標 y 向上為正（與 UI 圖層一致）。不影響格位、射程、碰撞與戰鬥計算。
 */
export interface HeadroomTuning {
  /** 資訊列下緣離 UI 圖層頂端的比例（0～0.3） */
  topLimitRatio: number;
  /** 最多往下移多少（UI 圖層高度比例，約一排格子） */
  maxShiftRatio: number;
  /** 移到上限仍被蓋住時，最小等比縮放 */
  minScale: number;
}

export const DEFAULT_HEADROOM_TUNING: HeadroomTuning = { topLimitRatio: 0.1, maxShiftRatio: 0.06, minScale: 0.7 };

export function headroomAdjust(footY: number, bodyHeight: number, topLimitY: number, maxShift: number, minScale: number): { dy: number; scale: number } {
  if (!(bodyHeight > 0) || !Number.isFinite(footY) || !Number.isFinite(topLimitY)) return { dy: 0, scale: 1 };
  const over = footY + bodyHeight - topLimitY;
  if (over <= 0) return { dy: 0, scale: 1 };
  const dy = Math.min(over, Math.max(0, maxShift));
  const remaining = over - dy;
  if (remaining <= 0) return { dy, scale: 1 };
  const floor = Math.min(1, Math.max(0.1, minScale));
  const scale = Math.max(floor, (topLimitY - (footY - dy)) / bodyHeight);
  return { dy, scale: Math.min(1, scale) };
}

/** 解析資料檔的 headroom 區塊；缺漏或不合理的欄位退回預設。 */
export function parseHeadroomTuning(raw: unknown): HeadroomTuning {
  const r = (raw ?? {}) as Partial<HeadroomTuning>;
  const pick = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : d);
  return {
    topLimitRatio: pick(r.topLimitRatio, 0, 0.3, DEFAULT_HEADROOM_TUNING.topLimitRatio),
    maxShiftRatio: pick(r.maxShiftRatio, 0, 0.2, DEFAULT_HEADROOM_TUNING.maxShiftRatio),
    minScale: pick(r.minScale, 0.3, 1, DEFAULT_HEADROOM_TUNING.minScale),
  };
}
