// @spec-source → 戰場UI規格 battle-ui-layout §2.2 列表（佔寬約 14~18%）；PROG-2-10881 使用者裁決：卡列寬 14% 螢幕寬、卡比例 287:142、頂邊用 TopBar 高度＋間距的比例錨點
/**
 * TallyPanelLayout — 戰場左側虎符卡列的尺寸換算（純邏輯，不依賴 cc，可直接單元測試）。
 *
 * 版面 JSON（ui-spec/layouts/tiger-tally-main.json）放比例錨點；這裡只做兩件 JSON 表達不了的事：
 *   1. 窄視窗時列寬不可小於下限（避免卡內文字列互相擠壓）；
 *   2. 卡高永遠等於卡寬 × 142/287（比例鎖定，1920 與 812 都一樣）。
 * 頂邊 = TopBar 高度 112 ＋ 間距 10 = 122 設計單位 = 11.3% 設計高（1080）。
 *
 * Unity 對照：像 AspectRatioFitter + LayoutElement.minWidth。
 */
import { TALLY_CARD_HEIGHT, TALLY_CARD_WIDTH } from './TallyCardFace';

/** 列寬占螢幕（設計）寬的比例，規格下限 14% */
export const TALLY_COLUMN_WIDTH_RATIO = 0.14;
/** 列寬下限（設計單位）：低於這個寬度卡內「糧 N／共鳴」兩列會相撞 */
export const TALLY_COLUMN_MIN_WIDTH = 200;
/** 頂邊錨點：TopBar 高度 112 + 間距 10，占 1080 設計高的比例 */
export const TALLY_TOP_BAR_HEIGHT = 112;
export const TALLY_TOP_GAP = 10;
export const TALLY_COLUMN_TOP_RATIO = (TALLY_TOP_BAR_HEIGHT + TALLY_TOP_GAP) / 1080;

/** 列寬（設計單位）：視窗設計寬 × 14%，不小於下限 */
export function tallyColumnWidth(designWidth: number): number {
    return Math.max(TALLY_COLUMN_MIN_WIDTH, designWidth * TALLY_COLUMN_WIDTH_RATIO);
}

/** 卡高：依卡寬鎖 287:142 */
export function tallyCardHeightFor(cardWidth: number): number {
    return cardWidth * TALLY_CARD_HEIGHT / TALLY_CARD_WIDTH;
}

/** 四張卡加間距的總高，檢查是否撞到底排用 */
export function tallyColumnStackHeight(cardWidth: number, count = 4, spacing = 10): number {
    return count * tallyCardHeightFor(cardWidth) + Math.max(0, count - 1) * spacing;
}
