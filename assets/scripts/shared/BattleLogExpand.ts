// @spec-source → 主戰場UI規格書 §2.5「戰鬥紀錄展開高度 ~38%H」；PROG-2-10569 展開詳細戰報
/** 日誌面板展開後的高度占畫面高度比例（規格 §2.5，約 38%H） */
export const BATTLE_LOG_EXPANDED_HEIGHT_RATIO = 0.38;

/** 底排（軍師／參謀官／後勤官槽）頂緣占畫面高度比例（由上往下量）；日誌面板底緣不可越過它 */
export const BATTLE_BOTTOM_ROW_TOP_RATIO = 0.898;

/** 日誌面板底緣離畫面底的比例（相對父節點高度）：剛好停在底排頂緣上方 */
export function battleLogBottomRatio(): number {
    return Number((1 - BATTLE_BOTTOM_ROW_TOP_RATIO).toFixed(4));
}

export interface BattleLogPanelHeights {
    /** 面板整體高度 */
    panel: number;
    /** 捲動區高度（面板扣掉標題列） */
    scroll: number;
}

/**
 * 日誌面板高度：收合時回到原始高度；展開時取「畫面高度 × 比例」，但不小於原始高度。
 * 全部走相對比例，不寫死像素，直式／平板／手機橫式都跟著畫面高度走。
 */
export function computeBattleLogHeights(baseHeight: number, headerHeight: number, canvasHeight: number, expanded: boolean): BattleLogPanelHeights {
    const base = Math.max(headerHeight + 1, Math.round(baseHeight));
    const panel = expanded ? Math.max(base, Math.round(canvasHeight * BATTLE_LOG_EXPANDED_HEIGHT_RATIO)) : base;
    return { panel, scroll: Math.max(1, panel - headerHeight) };
}
