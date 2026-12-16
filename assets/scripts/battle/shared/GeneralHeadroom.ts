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

/** 頂部資訊列（軍勢／糧草／我敵軍血條）避讓設定；以資訊列實際下緣為上界，不是畫面頂。 */
export interface InfoBarTuning {
  /** 資訊列下緣再留的空隙（UI 圖層高度比例） */
  marginRatio: number;
  /** 武將左右各算多寬（UI 圖層寬度比例）；腳底 x 加減此值與資訊列有重疊才避讓 */
  halfWidthRatio: number;
  /** 被資訊列蓋住時最多往下移（UI 圖層高度比例）；要小於半格，腳（馬蹄）才一定還在自己的格子上 */
  maxShiftRatio: number;
  /** 移到上限仍被蓋住時，最小等比縮放（1＝不縮小，保住騎馬武將比例） */
  minScale: number;
  /** 位移後頭部仍被資訊列蓋住時，資訊列淡成的不透明度（0.2～1；1＝不淡出） */
  fadeOpacity: number;
}

export const DEFAULT_INFOBAR_TUNING: InfoBarTuning = { marginRatio: 0.015, halfWidthRatio: 0.03, maxShiftRatio: 0.03, minScale: 1, fadeOpacity: 0.45 };

export interface InfoBarRect { left: number; right: number; bottom: number }

/**
 * 腳底 x 左右 halfWidth 內與哪些資訊列重疊，回傳其中最低的下緣（再扣空隙）；沒重疊回傳 null。
 * 座標與 headroomAdjust 相同（y 向上為正）。
 */
export function infoBarLimitY(footX: number, halfWidth: number, rects: readonly InfoBarRect[], margin: number): number | null {
  if (!Number.isFinite(footX)) return null;
  let low: number | null = null;
  for (const r of rects) {
    if (!(footX + halfWidth > r.left && footX - halfWidth < r.right) || !Number.isFinite(r.bottom)) continue;
    if (low === null || r.bottom < low) low = r.bottom;
  }
  return low === null ? null : low - Math.max(0, margin);
}

export function parseInfoBarTuning(raw: unknown): InfoBarTuning {
  const r = (raw ?? {}) as Partial<InfoBarTuning>;
  const pick = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : d);
  return {
    marginRatio: pick(r.marginRatio, 0, 0.1, DEFAULT_INFOBAR_TUNING.marginRatio),
    halfWidthRatio: pick(r.halfWidthRatio, 0, 0.2, DEFAULT_INFOBAR_TUNING.halfWidthRatio),
    maxShiftRatio: pick(r.maxShiftRatio, 0, 0.05, DEFAULT_INFOBAR_TUNING.maxShiftRatio),
    minScale: pick(r.minScale, 0.3, 1, DEFAULT_INFOBAR_TUNING.minScale),
    fadeOpacity: pick(r.fadeOpacity, 0.2, 1, DEFAULT_INFOBAR_TUNING.fadeOpacity),
  };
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
