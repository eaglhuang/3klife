// @spec-source → 直屏版面第二批（PROG-2-12295）：榮譽牆入口鈕在直屏要夠大、避開「推進一季」
/**
 * LobbyEntryLayout — 榮譽牆入口鈕尺寸／位置（純函式，不依賴 cc，tests 直接跑）。
 * 橫屏數值與原本程式內的常數逐項相同（測試鎖住）；直屏高 ≥88、字級 ≥32。
 */
export type EntryOrientation = 'landscape' | 'portrait';

export interface EntryButtonLayout {
    button: { width: number; height: number; radius: number };
    hint: { width: number; height: number };
    labelFont: number;
    hintFont: number;
    /** 距畫面底緣 */
    bottom: number;
    /** 距畫面右緣 */
    right: number;
}

export const ENTRY_LAYOUT_LANDSCAPE: EntryButtonLayout = {
    button: { width: 168, height: 48, radius: 10 },
    hint: { width: 360, height: 28 },
    labelFont: 20,
    hintFont: 18,
    bottom: 130,
    right: 24,
};

/**
 * 直屏：與「推進一季」同一列（下緣 124、高 88），入口鈕靠右 24、寬 260，推進一季在右 400～600，水平不重疊；
 * 上方是 y 1536～1700 的兩張卡，列高 1708～1796 剛好在卡與底欄（1804 起）之間。
 */
export const ENTRY_LAYOUT_PORTRAIT: EntryButtonLayout = {
    button: { width: 260, height: 88, radius: 14 },
    hint: { width: 520, height: 36 },
    labelFont: 32,
    hintFont: 28,
    bottom: 124,
    right: 24,
};

export function entryButtonLayout(orientation: EntryOrientation = 'landscape'): EntryButtonLayout {
    return orientation === 'portrait' ? ENTRY_LAYOUT_PORTRAIT : ENTRY_LAYOUT_LANDSCAPE;
}
