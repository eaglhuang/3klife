// @spec-source → 見 docs/cross-reference-index.md
import { view } from 'cc';

/**
 * 戰場小面板在窄螢幕（例如手機橫向 812x375）的可讀性縮放。
 *
 * 面板以設計解析度（1920x1080）排版，FIXED_HEIGHT 時實際像素 = 設計像素 × s（s = 視窗高 / 1080）。
 * 812x375 時 s≈0.347，20 設計字高只剩約 7px，44 設計像素的鈕只剩約 15px。
 * 這裡依「實際像素 / 設計像素」算出面板要放大的倍數 k，讓字與觸控目標達到下限；
 * 1920x1080（s=1）時 k=1、觸控尺寸回到原值，外觀不變。不寫死橫式，全部由可視比例推得。
 */

/** 觸控目標的實際像素下限 */
export const TOUCH_MIN_REAL_PX = 40;
/** 面板放大倍數上限，避免大螢幕以外的極端比例把面板撐滿畫面 */
const READABLE_MAX_SCALE = 2;

/**
 * 純函式（可單元測試）：realPerDesign = 實際像素／設計像素。
 * target 為「設計字高 × k × s」希望達到的實際像素比（例如 0.6 表示 20 設計字 → 約 12px）。
 */
export function readableScaleFor(realPerDesign: number, target: number, maxScale = READABLE_MAX_SCALE): number {
    if (!(realPerDesign > 0)) return 1;
    return Math.min(maxScale, Math.max(1, target / realPerDesign));
}

/** 觸控目標在面板局部座標的尺寸：實際像素 ≥ minReal（預設 TOUCH_MIN_REAL_PX）；不足時放大，原尺寸夠大就不動 */
export function touchLocalSizeFor(realPerDesign: number, k: number, baseLocal: number, minReal = TOUCH_MIN_REAL_PX): number {
    const real = realPerDesign * k;
    if (!(real > 0) || real >= 1) return baseLocal;
    return Math.max(baseLocal, Math.ceil(minReal / real));
}

/** 目前視窗的實際像素／設計像素（FIXED_HEIGHT 與 FIXED_WIDTH 皆取較小者，等同 showAll 的比例） */
export function currentRealPerDesign(): number {
    const frame = view?.getFrameSize?.();
    const design = view?.getDesignResolutionSize?.();
    if (!frame || !design || frame.width <= 0 || frame.height <= 0 || design.width <= 0 || design.height <= 0) return 1;
    return Math.min(frame.width / design.width, frame.height / design.height);
}

/** 面板倍數：target 預設 0.7（字級 16～22 設計字都落在 11px 以上） */
export function readablePanelScale(target = 0.7, maxScale = READABLE_MAX_SCALE): number {
    return readableScaleFor(currentRealPerDesign(), target, maxScale);
}

/** 觸控目標局部尺寸（依目前視窗） */
export function touchLocalSize(k: number, baseLocal: number, minReal = TOUCH_MIN_REAL_PX): number {
    return touchLocalSizeFor(currentRealPerDesign(), k, baseLocal, minReal);
}
