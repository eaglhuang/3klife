// @spec-source → 大廳「今天三件事」小卡（PROG-2-10752）：位置與大小依視窗換算
/**
 * TodayThreeCardFit — 小卡的位置、寬高與字級（純函式，不依賴 cc）。
 * 橫屏：放在左右任務牆之間、首年目標列下方（矮螢幕任務牆會放大，中間只剩窄窄一條，所以做成直卡）。
 * 直屏：首年目標列下方、左側圖示欄右邊、靠右。
 * 可按的列高至少 44 css px、字至少 12 css px。座標為設計單位，left／top 從畫布左上角量起。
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
    /** 寬度放不下「收起／展開」字樣時，整條標題列就是開關 */
    narrow: boolean;
    portrait: boolean;
}

const MIN_TAP_CSS = 44;
const MIN_FONT_CSS = 12;
/** 版面檔的原值：任務牆寬與左右邊距、首年目標牌上緣與高 */
const WALL_WIDTH = 400;
const WALL_MARGIN = 24;
const YEAR1_TOP = 130;
const YEAR1_HEIGHT = 92;
const YEAR1_PORTRAIT_BOTTOM = 254 + 122;
/** 直屏左側圖示欄右緣（20 + 140）再留縫 */
const PORTRAIT_LEFT_LIMIT = 176;
const PORTRAIT_RIGHT = 20;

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
        width = Math.min(gap - 4, Math.max(360, Math.ceil(150 / scale)));
        padding = 6;
        left = (input.canvasWidth - width) / 2;
        const year1 = year1CardFit(null, scale);
        top = YEAR1_TOP + (year1.compact ? year1.height : YEAR1_HEIGHT) + 12;
    }
    return { left, top, width, headerHeight, rowHeight, font, lineHeight, padding, narrow: width * scale < 190, portrait: input.portrait };
}
