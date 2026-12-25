// @spec-source → 新手開場規格書.md §18.3（3 段式引導）
/**
 * OnboardingCardLogic — 引導框的尺寸（純函式，不依賴 cc）。
 * 字級至少 16 css px、按鈕觸控高 44 css px 但外觀較薄；框高跟著字長，字再多也裝得下。
 * cssScale＝一個設計單位等於幾個 css px。座標以框中心為原點、y 向上。
 */

export interface OnboardingCardMetrics {
    width: number;
    textWidth: number;
    font: number;
    lineHeight: number;
    buttonWidth: number;
    buttonTouchHeight: number;
    buttonArtHeight: number;
}

/** 邊角金框往內約 19 css px，字與鈕都要避開 */
const PAD = 56;
const GAP = 24;

export function onboardingCardMetrics(hostWidth: number, hostHeight: number, cssScale: number): OnboardingCardMetrics {
    const scale = Math.max(0.01, cssScale);
    const portrait = hostHeight > hostWidth;
    const width = Math.min(portrait ? 1000 : 1400, hostWidth - (portrait ? 40 : 80));
    const font = Math.max(portrait ? 36 : 30, Math.ceil(16 / scale));
    return {
        width,
        textWidth: width - PAD * 2,
        font,
        lineHeight: Math.ceil(font * 1.45),
        buttonWidth: Math.min(width - PAD * 2, Math.max(360, Math.ceil(160 / scale))),
        buttonTouchHeight: Math.ceil(44 / scale),
        buttonArtHeight: Math.ceil(36 / scale),
    };
}

/** 由上往下排：步數、兩段內文、按鈕；回傳框高與各列中心 y */
export function onboardingCardRows(heights: readonly number[]): { height: number; centers: number[] } {
    const height = PAD * 2 + heights.reduce((sum, h) => sum + h, 0) + GAP * Math.max(0, heights.length - 1);
    let top = height / 2 - PAD;
    const centers = heights.map((h) => {
        const center = top - h / 2;
        top -= h + GAP;
        return center;
    });
    return { height, centers };
}
