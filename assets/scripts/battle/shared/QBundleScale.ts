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
  const head = typeof opts.targetHeadPx === 'number' && Number.isFinite(opts.targetHeadPx) && opts.targetHeadPx > 0 ? opts.targetHeadPx : DEFAULT_BATTLE_HEAD_PX;
  const mf = typeof opts.mountedFactor === 'number' && Number.isFinite(opts.mountedFactor) && opts.mountedFactor > 0 ? opts.mountedFactor : 1;
  const f = opts.mounted ? mf : 1;
  const s = (head / oneHPx) * f;
  const lo = opts.min ?? SCALE_MIN;
  const hi = opts.max ?? SCALE_MAX;
  return Math.min(hi, Math.max(lo, s));
}

/**
 * 工作座標（work.png 圖像座標，原點左上、y 向下；manifest.anchors 用這個）→ Spine 骨架座標（原點＝root＝腳底、y 向上）。
 * 骨架 root 骨就在腳底（實測 bundle 骨架 root 無位移、hip y=+295），所以 spine = (x - foot.x, foot.y - y)。
 * foot 缺漏回傳 null。
 */
export function imageToSpine(p: [number, number] | null | undefined, foot: [number, number] | null | undefined): { x: number; y: number } | null {
  if (!p || !foot) return null;
  return { x: p[0] - foot[0], y: foot[1] - p[1] };
}

/**
 * UnitSpineConfig.footOffset：Q 骨架的 root 就是腳底，所以偏移恆為 (0,0)。
 * 注意：不可把 manifest.anchors.foot（圖像座標、y 向下，例如 [330,1245]）直接當 footOffset——
 * 戰場以「node 位置 = 腳點 - footOffset × displayScale」擺放，會讓單位沉到地下約 1245×scale px。
 * foot 錨點缺漏仍回 (0,0)（root＝腳底是骨架合約，不依賴錨點）。
 */
export function footOffsetOf(_foot?: [number, number] | null): { x: number; y: number } {
  return { x: 0, y: 0 };
}
