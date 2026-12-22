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
/**
 * 列寬上限（設計單位）：超寬畫面（如 2000×660）的設計寬很大，14% 會把卡撐高到壓住左下主將資訊列。
 * 由「4 張卡＋3 個間距要停在設計高 800 以上」反推：((800 - 122 - 30) / 4) × 287 / 142。
 */
export const TALLY_COLUMN_MAX_WIDTH = 327;
/** 頂邊錨點：TopBar 高度 112 + 間距 10，占 1080 設計高的比例 */
export const TALLY_TOP_BAR_HEIGHT = 112;
export const TALLY_TOP_GAP = 10;
export const TALLY_COLUMN_TOP_RATIO = (TALLY_TOP_BAR_HEIGHT + TALLY_TOP_GAP) / 1080;

/** 列寬（設計單位）：視窗設計寬 × 14%，不小於下限 */
export function tallyColumnWidth(designWidth: number): number {
    return Math.min(TALLY_COLUMN_MAX_WIDTH, Math.max(TALLY_COLUMN_MIN_WIDTH, designWidth * TALLY_COLUMN_WIDTH_RATIO));
}

/** 卡高：依卡寬鎖 287:142 */
export function tallyCardHeightFor(cardWidth: number): number {
    return cardWidth * TALLY_CARD_HEIGHT / TALLY_CARD_WIDTH;
}

/** 四張卡加間距的總高，檢查是否撞到底排用 */
export function tallyColumnStackHeight(cardWidth: number, count = 4, spacing = 10): number {
    return count * tallyCardHeightFor(cardWidth) + Math.max(0, count - 1) * spacing;
}

/** 糧耗字色（虎符卡面規格 §1.1 第 2 項：鮮黃色高亮），RGBA */
export const TALLY_GRAIN_COST_RGBA: readonly [number, number, number, number] = [255, 226, 92, 255];

/** 品階字（RarityLabel）在版面 JSON 的右側內縮（設計單位） */
export const TALLY_RARITY_RIGHT_DEFAULT = 12;

/**
 * 缺口徽章（膠囊形）寬度：依文字估寬（CJK 字 1 em、空白 0.35 em、其餘 0.62 em），左右各留半個高度的一半內距；
 * 寬度不小於高度（圓形下限）。高度不變，字級以 fontSize 計（最小 15）。
 */
export function tallyShortBadgeWidth(text: string, badgeHeight: number, fontSize = 15): number {
    let em = 0;
    for (const ch of text) {
        const cp = ch.codePointAt(0) ?? 0;
        if (cp >= 0x2e80) em += 1;
        else if (ch === ' ') em += 0.35;
        else em += 0.62;
    }
    const size = Math.max(15, fontSize);
    return Math.max(badgeHeight, Math.ceil(em * size + badgeHeight / 2));
}

/**
 * 缺口徽章探出卡右上角（widget right = -徽章高/4，徽章右緣內側 = width - height/4）。
 * 徽章顯示時品階字右側讓出徽章實際寬度再留 4 單位間距，避免蓋住「R／SR／SSR／UR」；不顯示時回到版面 JSON 的 12。
 */
export function tallyRarityRightInset(badgeWidth: number, badgeShown: boolean, badgeHeight: number): number {
    if (!badgeShown) return TALLY_RARITY_RIGHT_DEFAULT;
    return badgeWidth - badgeHeight / 4 + 4;
}
