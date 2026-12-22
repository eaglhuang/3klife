// @spec-source → PROG-2-12618（詳情／機率視窗尺寸抽成純資料，好做版面測試）
/**
 * 轉蛋「詳情／紀錄」清單視窗的尺寸（純函式，不依賴 cc）。
 * 直屏畫面寬 1080、手機約縮到 0.36 倍：視窗收窄、字放大、關閉鈕留在畫面內。GachaDevOverlay 的 buildListModal 用同一份。
 */
export interface GachaListModalSize {
    panelW: number; panelH: number; headerH: number; bodyW: number; rowW: number; titleFont: number; font: number; closeW: number; closeH: number;
}

export function gachaListModalSize(portrait: boolean, canvasHeight: number): GachaListModalSize {
    return portrait
        ? { panelW: 1040, panelH: Math.min(1560, canvasHeight - 120), headerH: 130, bodyW: 1000, rowW: 976, titleFont: 44, font: 34, closeW: 200, closeH: 122 }
        : { panelW: 1180, panelH: 760, headerH: 56, bodyW: 1120, rowW: 1050, titleFont: 24, font: 18, closeW: 110, closeH: 36 };
}

/** 一列要多高：標題與內文各自換行後的行數（全形字寬＝字級） */
export function gachaListRowHeight(title: string, detail: string, rowWidth: number, font: number): number {
    const perLine = Math.max(1, Math.floor((rowWidth - 24) / font));
    const lines = `${title}\n${detail}`.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil([...line].length / perLine)), 0);
    return Math.max(88, lines * (font + 4) + 24);
}

/** 一行放得下幾個全形字 */
export function gachaListCharsPerLine(rowWidth: number, font: number): number {
    return Math.max(1, Math.floor((rowWidth - 24) / font));
}
