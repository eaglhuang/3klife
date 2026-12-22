// @spec-source → 結算窗轉向重排（直拿↔橫拿）
/**
 * 結算窗重排時用的尺寸：優先取畫布可見尺寸（轉向當下就是新的），父層 Popup 可能較晚才更新，
 * 只有可見尺寸不可用時才退回父層尺寸，最後才用設計解析度 1920x1080。
 */
export interface FitSize { w: number; h: number }

export function pickResultFitSize(visible: FitSize | null, parent: FitSize | null): FitSize {
    if (visible && visible.w > 0 && visible.h > 0) return { w: visible.w, h: visible.h };
    if (parent && parent.w > 0 && parent.h > 0) return { w: parent.w, h: parent.h };
    return { w: 1920, h: 1080 };
}
