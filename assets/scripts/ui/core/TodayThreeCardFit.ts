// @spec-source → 大廳「今天三件事」小卡（PROG-2-10752）：位置與大小依視窗換算
/**
 * TodayThreeCardFit — 小卡的位置、寬高與字級（純函式，不依賴 cc）。
 * 橫屏：放在左右任務牆之間、首年目標列下方（矮螢幕任務牆會放大，中間只剩窄窄一條，所以做成直卡）。
 * 直屏：首年目標列下方、左側圖示欄右邊、靠右。
 * 橫屏收合時，頂列「幕府大廳」牌與資源列之間放得下就把收合條放在那裡（todayThreeDock）。
 * 可按的列高至少 44 css px、字至少 16 css px。座標為設計單位，left／top 從畫布左上角量起。
 */
import themeData from '../../../resources/data/hall-map/hall-theme.json';
import { landscapeSideMargin, resolveHallLandscapeChrome, resolveHallLandscapeText, type HallLandscapeChromeConfig } from '../../core/systems/HallLandscapeChrome';
import { year1CardFit } from './Year1CardFit';

export interface TodayThreeFitInput {
    canvasWidth: number;
    canvasHeight: number;
    /** 1 設計單位＝幾個 css px */
    cssScale: number;
    portrait: boolean;
    /** 瀏海等上方安全區（設計單位） */
    safeTop?: number;
}

export interface TodayThreeFit {
    left: number;
    top: number;
    width: number;
    headerHeight: number;
    rowHeight: number;
    font: number;
    lineHeight: number;
    padding: number;
    /** 兩列按鈕之間的空隙 */
    rowGap: number;
    /** 列右端小箭頭的寬度 */
    arrowWidth: number;
    /** 列左端勾選框的寬度 */
    checkWidth: number;
    /** 寬度放不下「收起／展開」字樣時，整條標題列就是開關 */
    narrow: boolean;
    portrait: boolean;
}

const MIN_TAP_CSS = 44;
const MIN_FONT_CSS = 16;
/** 橫屏展開時卡寬下限（任務牆之間更窄時，展開的卡可蓋到牆上，點卡外就收） */
const MIN_OPEN_LANDSCAPE_CSS = 220;
/** 頂列收合條的寬度下限與上限、與兩側的間距 */
const DOCK_MIN_CSS = 130;
const DOCK_MAX_CSS = 220;
const DOCK_GAP_CSS = 3;
const ROW_GAP_CSS = 4;
/** 版面檔的原值：任務牆寬與左右邊距、首年目標牌上緣與高 */
const WALL_WIDTH = 400;
const WALL_MARGIN = 24;
const YEAR1_TOP = 130;
const YEAR1_HEIGHT = 92;
const YEAR1_PORTRAIT_BOTTOM = 254 + 122;
/** 直屏左側圖示欄右緣（20 + 140）再留縫 */
const PORTRAIT_LEFT_LIMIT = 176;
const PORTRAIT_RIGHT = 20;

/** 估算換行數：全形字算 1 個字寬、其餘 0.6；英文不拆單字 */
export function todayThreeTextLines(text: string, width: number, font: number): number {
    const size = (s: string): number => Array.from(s).reduce((sum, c) => sum + (c.charCodeAt(0) > 0x2e7f ? 1 : 0.6) * font, 0);
    const units = text.match(/[\u2e80-\uffff]|[^\s\u2e80-\uffff]+\s*|\s+/g) ?? [];
    let lines = 1;
    let used = 0;
    for (const unit of units) {
        const w = size(unit);
        if (used > 0 && used + size(unit.trimEnd()) > width) { lines += 1; used = 0; }
        used += w;
    }
    return lines;
}

/** 列內文字可用寬：列寬扣勾選框、箭頭與右內距 */
export function todayThreeTextWidth(fit: TodayThreeFit): number {
    return fit.width - 3 * fit.padding - fit.checkWidth - fit.arrowWidth;
}

/** 頂列可用的空位（設計單位，從畫布左上角量）：牌子右緣、資源列左緣、牌子中線 */
export interface TodayThreeTopRow {
    left: number;
    right: number;
    centerY: number;
}

export interface TodayThreeDock {
    left: number;
    top: number;
    width: number;
}

/** 頂列空位夠寬（至少約 130 css）才把收合條放上去；不夠回 null（留在原位置，不疊、不藏牌子） */
export function todayThreeDock(row: TodayThreeTopRow | null, fit: TodayThreeFit, cssScale: number): TodayThreeDock | null {
    if (!row || fit.portrait) return null;
    const scale = Math.max(0.01, cssScale);
    const gap = Math.ceil(DOCK_GAP_CSS / scale);
    const free = row.right - row.left - 2 * gap;
    if (free < Math.ceil(DOCK_MIN_CSS / scale)) return null;
    return { left: row.left + gap, top: Math.max(0, row.centerY - fit.headerHeight / 2), width: Math.min(free, Math.ceil(DOCK_MAX_CSS / scale)) };
}

/** 標題列高度：窄的時候換行，不縮字 */
export function todayThreeHeaderHeight(fit: TodayThreeFit, text: string, width: number): number {
    return Math.max(fit.headerHeight, todayThreeTextLines(text, width, fit.font) * fit.lineHeight + fit.padding);
}

/** 這一列的高度：至少 rowHeight，窄卡上長字串換行多了就長高，不靠縮字 */
export function todayThreeRowHeight(fit: TodayThreeFit, text: string): number {
    return Math.max(fit.rowHeight, todayThreeTextLines(text, todayThreeTextWidth(fit), fit.font) * fit.lineHeight + fit.padding);
}

export function todayThreeCardFit(input: TodayThreeFitInput): TodayThreeFit {
    const scale = Math.max(0.01, input.cssScale);
    const tap = Math.ceil(MIN_TAP_CSS / scale);
    const font = Math.max(18, Math.ceil(MIN_FONT_CSS / scale));
    const lineHeight = Math.ceil(font * 1.25);
    const headerHeight = Math.max(56, tap);
    const rowHeight = Math.max(56, tap);
    let left: number;
    let top: number;
    let width: number;
    let padding = 8;
    if (input.portrait) {
        width = Math.min(input.canvasWidth - PORTRAIT_LEFT_LIMIT - PORTRAIT_RIGHT, Math.max(360, Math.ceil(280 / scale)));
        left = input.canvasWidth - PORTRAIT_RIGHT - width;
        top = YEAR1_PORTRAIT_BOTTOM + 24 + (input.safeTop ?? 0);
    } else {
        const cfg = (themeData as unknown as { landscape: { chrome: HallLandscapeChromeConfig } }).landscape.chrome;
        const wallWidth = resolveHallLandscapeText(cfg, scale).find((s) => s.name === 'LobbyHallScreen_section_1')?.width ?? WALL_WIDTH;
        const wallRight = landscapeSideMargin(WALL_MARGIN, resolveHallLandscapeChrome(cfg, scale)) + wallWidth;
        const gap = input.canvasWidth - wallRight * 2;
        width = Math.max(Math.min(gap - 4, Math.max(360, Math.ceil(150 / scale))), Math.ceil(MIN_OPEN_LANDSCAPE_CSS / scale));
        padding = 6;
        // 比任務牆之間寬時往左長（靠右牆邊），右下的季報信箱才不會被蓋到
        left = width > gap - 4 ? (input.canvasWidth + gap) / 2 - 2 - width : (input.canvasWidth - width) / 2;
        const year1 = year1CardFit(null, scale);
        top = YEAR1_TOP + (year1.compact ? year1.height : YEAR1_HEIGHT) + 12;
    }
    const rowGap = Math.ceil(ROW_GAP_CSS / scale);
    const arrowWidth = font + padding;
    const checkWidth = font + padding;
    return { left, top, width, headerHeight, rowHeight, font, lineHeight, padding, rowGap, arrowWidth, checkWidth, narrow: width * scale < 190, portrait: input.portrait };
}
