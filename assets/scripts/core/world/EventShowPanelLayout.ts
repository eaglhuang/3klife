/**
 * 事件特寫說明面板的高度與排版（純函式，不碰 cc）。
 *
 * 座標以面板底為 0、往上為正。字行依實際行數排；有圖示列時圖示在最下方，字行不得壓到圖示。
 * 沒有任何字行時面板只留日期、標題與（若有）圖示，最低也要有 PANEL_MIN_H，不畫成大空框。
 */

/** 日期與標題離面板頂的距離 */
const DATE_FROM_TOP = 20;
const TITLE_FROM_TOP = 45;
/** 第一行字離面板頂的距離，之後每行往下 ROW_GAP */
const ROW_FROM_TOP = 74;
const ROW_GAP = 21;
/** 字行中心到字底的距離（給文字高度用） */
const ROW_HALF_H = 8;
/** 只有標題時，標題底離面板頂的距離 */
const HEADER_BOTTOM_FROM_TOP = 60;
/** 圖示列：圖示中心、圖示頂、與字底之間的留白 */
const ICON_CENTER = 48;
const ICON_TOP = 75;
const ICON_GAP = 8;
/** 沒有圖示時，字底離面板底的留白 */
const NO_ICON_PAD = 16;
export const PANEL_MIN_H = 96;

export interface EventPanelLayout {
    /** 面板總高（點） */
    readonly height: number;
    readonly dateY: number;
    readonly titleY: number;
    /** 每行字中心，依行序由上往下 */
    readonly rowY: readonly number[];
    /** 圖示列中心；沒有圖示時為 null */
    readonly iconY: number | null;
    /** 字區最低點（最後一行字底；只有標題時為標題底） */
    readonly textBottom: number;
    /** 圖示列頂；沒有圖示時為 null */
    readonly iconTop: number | null;
}

/**
 * rows：實際要顯示的字行數（0～3）；hasIcons：有沒有影響圖示。
 * 高度由內容推算，最低為 PANEL_MIN_H。
 */
export function eventPanelLayout(rows: number, hasIcons: boolean): EventPanelLayout {
    const n = Math.max(0, Math.floor(rows));
    const textBottomFromTop = n > 0 ? ROW_FROM_TOP + (n - 1) * ROW_GAP + ROW_HALF_H + 4 : HEADER_BOTTOM_FROM_TOP;
    const bottomBlock = hasIcons ? ICON_TOP + ICON_GAP : NO_ICON_PAD;
    const height = Math.max(PANEL_MIN_H, textBottomFromTop + bottomBlock);
    const rowY = Array.from({ length: n }, (_v, i) => height - ROW_FROM_TOP - i * ROW_GAP);
    const textBottom = n > 0 ? rowY[n - 1] - ROW_HALF_H : height - HEADER_BOTTOM_FROM_TOP;
    return {
        height,
        dateY: height - DATE_FROM_TOP,
        titleY: height - TITLE_FROM_TOP,
        rowY,
        iconY: hasIcons ? ICON_CENTER : null,
        textBottom,
        iconTop: hasIcons ? ICON_TOP : null,
    };
}
