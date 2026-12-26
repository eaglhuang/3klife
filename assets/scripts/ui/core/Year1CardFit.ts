// @spec-source → 大廳首年目標牌（PROG-2-10062）；橫版矮螢幕夾在左右任務牆之間（PROG-2-12785）
/**
 * Year1CardFit — 橫版目標牌的寬高與字級（純函式，不依賴 cc）。
 * 矮螢幕（手機橫拿）改兩行精簡版：不放進度條，字至少 12 css px、按鈕至少 44 css px，寬度不超出兩面牆之間。
 */
export const YEAR1_CARD_WIDTH = 760;
/** 與兩面牆各留的縫 */
const WALL_GAP = 16;
/** 畫面縮放低於這個值才算手機橫拿，與 hall-theme 的 landscape.chrome.text.maxScale 同值 */
const COMPACT_BELOW = 0.6;
const PAD_X = 28;

export interface Year1CardFit {
    compact: boolean;
    width: number;
    height: number;
    font: number;
    lineHeight: number;
    textWidth: number;
    buttonWidth: number;
    buttonHeight: number;
    /** 畫出來的高度；可按範圍仍是 buttonHeight */
    buttonArtHeight: number;
    padX: number;
}

/** 橫拿目標牌與今日三事的左緣：讓開左側「祭／圖」圖示（佔到 160） */
export const LANDSCAPE_CARD_LEFT = 180;

/** wallSpace＝左牆右緣到右牆左緣的距離；量不到給 null */
export function year1CardFit(wallSpace: number | null, cssScale: number): Year1CardFit {
    const scale = Math.max(0.01, cssScale);
    const compact = scale < COMPACT_BELOW;
    const room = wallSpace !== null && wallSpace > 0 ? wallSpace - WALL_GAP * 2 : YEAR1_CARD_WIDTH;
    const width = Math.min(YEAR1_CARD_WIDTH, room);
    const font = Math.ceil(12 / scale);
    const lineHeight = Math.ceil(font * 1.3);
    const buttonHeight = Math.ceil(44 / scale);
    const buttonWidth = Math.ceil(56 / scale);
    return {
        compact, width, font, lineHeight, buttonHeight, buttonWidth, padX: PAD_X,
        buttonArtHeight: Math.ceil(36 / scale),
        height: Math.max(buttonHeight, lineHeight * 2 + 24),
        textWidth: Math.max(0, width - PAD_X * 2 - buttonWidth - 8),
    };
}
