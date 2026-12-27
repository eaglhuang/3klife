// @spec-source → 見 docs/cross-reference-index.md
/** YearReportLayout — 年報整頁的版位（純邏輯）。尺寸以 css px 訂，px = 1 css px 的設計單位。座標原點在畫面中心。 */
export interface YearReportBox { x: number; y: number; w: number; h: number }

export const YEAR_REPORT_CSS = { pad: 16, title: 56, row: 64, button: 52, buttonWide: 200, avatar: 44, titleFont: 22, bodyFont: 16, valueFont: 20, buttonFont: 18 } as const;

export interface YearReportLayout {
    title: YearReportBox;
    list: YearReportBox;
    button: YearReportBox;
    columns: number;
    rowHeight: number;
    contentHeight: number;
}

export function yearReportLayout(
    width: number, height: number, insets: { top: number; bottom: number; left?: number; right?: number }, px: number, rowCount: number,
): YearReportLayout {
    const c = YEAR_REPORT_CSS;
    const landscape = width > height;
    const pad = c.pad * px;
    const left = -width / 2 + (insets.left ?? 0) + pad;
    const right = width / 2 - (insets.right ?? 0) - pad;
    const top = height / 2 - insets.top;
    const bottom = -height / 2 + insets.bottom + pad;
    const inner = right - left;
    const titleH = c.title * px;
    const buttonH = c.button * px;
    const buttonW = landscape ? Math.min(inner, c.buttonWide * px) : inner;
    const columns = landscape ? 2 : 1;
    const rowHeight = c.row * px;
    const contentHeight = Math.ceil(rowCount / columns) * rowHeight;
    const room = Math.max(0, top - titleH - (bottom + buttonH + pad));
    // 超過一屏時底部露半列，看得出可以往下滑
    const listH = contentHeight > room ? Math.max(rowHeight / 2, (Math.floor(room / rowHeight - 0.5) + 0.5) * rowHeight) : room;
    return {
        title: { x: (left + right) / 2, y: top - titleH / 2, w: inner, h: titleH },
        list: { x: (left + right) / 2, y: top - titleH - listH / 2, w: inner, h: listH },
        button: { x: landscape ? right - buttonW / 2 : (left + right) / 2, y: bottom + buttonH / 2, w: buttonW, h: buttonH },
        columns, rowHeight, contentHeight,
    };
}
