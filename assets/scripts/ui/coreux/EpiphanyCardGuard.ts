// @spec-source → 放走俘虜頓悟改成先問再扣（PROG-2-12450）
/** EpiphanyCardGuard — 頓悟小卡防誤扣規則（純 TS）：先讓放走結果露出來，小卡在最上層且看得夠久，「學」才算數。 */

/** 放走結果先顯示多久才開詢問窗 */
export const EPIPHANY_SHOW_DELAY_MS = 900;
/** 小卡出現後多久內按「學」不算（避免連點放走時順手點到） */
export const EPIPHANY_ARM_MS = 600;

/** 「學」要扣錢：小卡沒開、剛跳出來、或被別的窗蓋住時都不接受；「先不要」不受限 */
export function acceptEpiphanyYes(shownAt: number | null, now: number, onTop: boolean): boolean {
    return shownAt !== null && onTop && now - shownAt >= EPIPHANY_ARM_MS;
}
