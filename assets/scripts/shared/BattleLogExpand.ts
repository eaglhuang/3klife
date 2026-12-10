// @spec-source → 主戰場UI規格書 §2.5「戰鬥紀錄貼右側邊緣、展開高度 ~38%H、32×32 📋 收合鈕」；PROG-2-10569 展開詳細戰報、PROG-2-10576 對齊規格
/** 日誌面板展開後的高度占畫面高度比例（規格 §2.5，約 38%H） */
export const BATTLE_LOG_EXPANDED_HEIGHT_RATIO = 0.38;

/** 底排（軍師／參謀官／後勤官槽）頂緣占畫面高度比例（由上往下量）；日誌面板底緣不可越過它 */
export const BATTLE_BOTTOM_ROW_TOP_RATIO = 0.898;

/** 日誌面板頂緣離畫面頂的比例（右側邊緣，落在智謀條與 📋 鈕下方）；版面 JSON 的 top: "20%" 必須同值 */
export const BATTLE_LOG_TOP_RATIO = 0.2;

/** 📋 收合鈕可視尺寸（規格 §2.5：32×32）；觸控範圍另由版面給 72×72 */
export const BATTLE_LOG_TOGGLE_VISUAL_SIZE = 32;

/** 捲動區頂端留白：最舊一行不要貼著標題列（PROG-2-10576） */
export const BATTLE_LOG_SCROLL_TOP_GAP = 8;

/** 捲動區底端留白：對應日誌文字節點離內容底 12px */
export const BATTLE_LOG_SCROLL_BOTTOM_PAD = 12;

/** 面板底緣占畫面高度比例（由上往下量）= 頂緣比例 + 面板高度 / 畫面高度 */
export function battleLogBottomEdgeRatio(panelHeight: number, canvasHeight: number): number {
    return BATTLE_LOG_TOP_RATIO + panelHeight / Math.max(1, canvasHeight);
}

export interface BattleLogPanelHeights {
    /** 面板整體高度 */
    panel: number;
    /** 捲動區高度（面板扣掉標題列） */
    scroll: number;
}

/**
 * 日誌面板高度：收合時回到原始高度；展開時取「畫面高度 × 比例」，但不小於原始高度，
 * 也不讓底緣越過底排頂緣。給 lineHeight 時捲動區吃成「整數行＋上下留白」，
 * 貼底捲動時最舊那行不會被捲動區上緣切掉一半。
 * bounds 可改面板頂緣與底緣上限（小螢幕面板下移時用）。
 * 全部走相對比例，不寫死像素，直式／平板／手機橫式都跟著畫面高度走。
 */
export function computeBattleLogHeights(baseHeight: number, headerHeight: number, canvasHeight: number, expanded: boolean, lineHeight = 0,
    bounds: { topRatio: number; maxBottomRatio: number } = { topRatio: BATTLE_LOG_TOP_RATIO, maxBottomRatio: BATTLE_BOTTOM_ROW_TOP_RATIO }): BattleLogPanelHeights {
    const base = Math.max(headerHeight + 1, Math.round(baseHeight));
    const ceiling = Math.round(canvasHeight * (bounds.maxBottomRatio - bounds.topRatio));
    let panel = expanded ? Math.max(base, Math.round(canvasHeight * BATTLE_LOG_EXPANDED_HEIGHT_RATIO)) : base;
    panel = Math.max(headerHeight + 1, Math.min(panel, Math.max(ceiling, headerHeight + 1)));
    let scroll = Math.max(1, panel - headerHeight);
    if (lineHeight > 0) {
        const edges = BATTLE_LOG_SCROLL_TOP_GAP + BATTLE_LOG_SCROLL_BOTTOM_PAD;
        const rows = Math.max(1, Math.floor((scroll - edges) / lineHeight));
        scroll = Math.round(rows * lineHeight + edges);
        panel = headerHeight + scroll;
    }
    return { panel, scroll };
}
