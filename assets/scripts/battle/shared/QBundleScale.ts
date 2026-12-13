/**
 * QBundleScale — 1H（頭高 px，manifest.one_h_px，骨架單位）→ 戰場顯示縮放。純函式。
 * 戰場顯示縮放 displayScale = 目標頭高(畫面 px) / one_h_px；與 UnitSpineConfig.displayScale 同義（node scale）。
 * one_h_px 缺漏回傳 null，由呼叫端沿用該單位既有的 displayScale 並記錄 fallback。
 */
export interface QScaleOptions {
  /** 戰場上 1H 要畫成幾 px（預設 DEFAULT_BATTLE_HEAD_PX，之後由 config 調）。 */
  targetHeadPx?: number;
  /** 騎乘武將的額外倍率（馬身讓整體變高，預設 1＝不縮）。 */
  mountedFactor?: number;
  mounted?: boolean;
  min?: number;
  max?: number;
}
/** 暫定值：戰場 0.18 縮放的小兵人高約 58px；Q 武將頭高先抓 24px，待總PM 看過實機再調。 */
export const DEFAULT_BATTLE_HEAD_PX = 24;
export const SCALE_MIN = 0.02;
export const SCALE_MAX = 2;

export function qDisplayScale(oneHPx: number | null | undefined, opts: QScaleOptions = {}): number | null {
  if (typeof oneHPx !== 'number' || !Number.isFinite(oneHPx) || oneHPx <= 0) return null;
  const head = opts.targetHeadPx ?? DEFAULT_BATTLE_HEAD_PX;
  const f = opts.mounted ? (opts.mountedFactor ?? 1) : 1;
  const s = (head / oneHPx) * f;
  const lo = opts.min ?? SCALE_MIN;
  const hi = opts.max ?? SCALE_MAX;
  return Math.min(hi, Math.max(lo, s));
}

/** 腳點錨（骨架單位、y 向上）→ UnitSpineConfig.footOffset；缺漏回傳 null。 */
export function footOffsetOf(foot: [number, number] | null | undefined): { x: number; y: number } | null {
  return foot ? { x: foot[0], y: foot[1] } : null;
}
