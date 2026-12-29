// @spec-source → PROG-2-12389 轉蛋畫面字收進框內（橫屏保底字、我的餘額、十連原價）
/**
 * GachaTextFit — 轉蛋畫面「字收進框內」的純算式（不依賴 cc，可單測）。
 *
 * 字的實際縮放交給引擎 Label.Overflow.SHRINK（字寬、字高都收進固定框）；
 * 這裡只算「這個字能用的寬度」：父框內寬扣掉左右內距、扣掉同排其他兄弟與間距。
 */

export interface FrameParent {
    /** 父框寬 */
    width: number;
    paddingLeft: number;
    paddingRight: number;
    /** 橫排才會扣兄弟寬；直排（或無排版）整寬給子節點 */
    horizontal: boolean;
    spacingX: number;
}

/**
 * 子節點可用寬。siblingWidths 為同父框其他「有顯示」的兄弟寬度（不含自己）。
 * 結果下限 0。
 */
export function slotWidth(parent: FrameParent, siblingWidths: readonly number[]): number {
    const inner = parent.width - parent.paddingLeft - parent.paddingRight;
    if (!parent.horizontal) return Math.max(0, inner);
    const used = siblingWidths.reduce((sum, w) => sum + w, 0);
    const gaps = siblingWidths.length * parent.spacingX;
    return Math.max(0, inner - used - gaps);
}
