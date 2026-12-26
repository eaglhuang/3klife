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

/**
 * 勝利版面要不要重建：列高、欄寬是百分比，只在建立當下換算成固定數字，
 * 畫面尺寸變了 Widget 不會重算這些列（直式建好轉橫，按鈕列會留在直式的高度而掉出畫面）。
 */
export function victoryPanelNeedsRebuild(built: FitSize | null, now: FitSize): boolean {
    if (!built || now.w <= 0 || now.h <= 0) return false;
    return Math.abs(built.w - now.w) > 1 || Math.abs(built.h - now.h) > 1;
}

/** 結算卡最高占結算窗高度的比例 */
const CARD_MAX_HEIGHT_RATIO = 0.98;

/** 明細放不下時，明細區與結算卡可以一起長高多少（不超過畫面）。 */
export function resultDetailGrowth(content: number, scroll: number, card: number, screen: number): number {
    return Math.max(0, Math.min(content - scroll, Math.floor(screen * CARD_MAX_HEIGHT_RATIO - card)));
}

/** 右欄要折超過兩行時，欄名改放上一行，內容用整列寬度。 */
export function stackResultRow(valueHeight: number, lineHeight: number): boolean {
    return valueHeight > lineHeight * 2.5;
}

/** 直式勝利版面的設計寬 */
const VICTORY_PORTRAIT_DESIGN_W = 1080;

/**
 * 勝利版面用哪一種、要放大多少。戰場的設計寬固定是橫式的 1920，直拿時可見寬仍是 1920，
 * 直式版面（1080 寬設計）要跟著放大，字和按鈕才不會只剩一半大。橫拿維持原樣。
 */
export function victoryPanelFit(visible: FitSize): { orientation: 'landscape' | 'portrait'; scale: number } {
    if (!(visible.w > 0) || visible.h <= visible.w) return { orientation: 'landscape', scale: 1 };
    return { orientation: 'portrait', scale: visible.w / VICTORY_PORTRAIT_DESIGN_W };
}

/** 舊結算卡（敗北、平手）直拿時佔畫面寬的比例 */
const CARD_PORTRAIT_WIDTH_RATIO = 0.9;

/**
 * 舊結算卡整張的縮放：版面是橫式 1920 設計，直拿時可見寬仍是 1920，卡片要放大到畫面寬 9 成；
 * 任何方向都不超出畫面。
 */
export function classicCardZoom(visible: FitSize, card: FitSize): number {
    if (!(visible.w > 0 && visible.h > 0 && card.w > 0 && card.h > 0)) return 1;
    const wanted = visible.h > visible.w ? visible.w * CARD_PORTRAIT_WIDTH_RATIO / card.w : 1;
    return Math.min(wanted, visible.w / card.w, visible.h * CARD_MAX_HEIGHT_RATIO / card.h);
}
