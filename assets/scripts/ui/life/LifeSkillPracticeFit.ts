/**
 * LifeSkillPracticeFit — 練習面板的縮放、CSS px 換算與上方一排的排版（純函式，不依賴 cc）
 *
 * 單位：畫布短邊 ÷ 390 = 每 CSS px 的畫布單位數（手機 1080x2337 約 2.77）。
 * 面板以「開啟時的父節點尺寸」為設計尺寸；直橫切換時整個舞台等比縮放、置中放得下，
 * 不重建節點、不重開局、不重複扣次數。
 */
export const PRACTICE_CSS_BASE = 390;
export const PRACTICE_TOUCH_MIN_CSS = 44;
export const PRACTICE_CLOSE_START_MIN_W_CSS = 96;
export const PRACTICE_TEXT_MIN_CSS = 14;
/** 排版間距（設計單位，同時乘以換算比例） */
export const PRACTICE_MARGIN = 8;
/** 玩法區上緣（面板高度比例）；上方一排不可蓋到它 */
export const PRACTICE_PLAY_TOP_FRAC = 0.65;

export interface PracticeRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export interface PracticeStageFit { readonly scale: number; readonly x: number; readonly y: number }

/** 每 CSS px 的畫布單位數：畫布短邊 ÷ 390 */
export function practiceUnit(canvasW: number, canvasH: number): number {
    return Math.max(1, Math.min(canvasW, canvasH)) / PRACTICE_CSS_BASE;
}

/** CSS px 換算成設計單位：畫面上 = css × unit；設計單位 = css × unit ÷ 舞台縮放 */
export function practiceCssToDesign(css: number, unit: number, scale: number): number {
    return (css * Math.max(unit, 0.01)) / Math.max(scale, 0.01);
}

/** 設計尺寸放進新尺寸：等比縮放到放得下，置中（x、y 為舞台左下角在父節點裡的位置） */
export function practiceStageFit(rootW: number, rootH: number, designW: number, designH: number): PracticeStageFit {
    const dw = Math.max(designW, 1);
    const dh = Math.max(designH, 1);
    const scale = Math.max(0.01, Math.min(rootW / dw, rootH / dh));
    return { scale, x: (rootW - dw * scale) / 2, y: (rootH - dh * scale) / 2 };
}

/** 擴大觸控範圍：不縮小、中心不動 */
export function practiceExpand(r: PracticeRect, minW: number, minH: number): PracticeRect {
    const w = Math.max(r.w, minW);
    const h = Math.max(r.h, minH);
    return { x: r.x + r.w / 2 - w / 2, y: r.y + r.h / 2 - h / 2, w, h };
}

export interface PracticeChrome {
    readonly title: PracticeRect;
    readonly timer: PracticeRect;
    readonly help: PracticeRect;
    readonly close: PracticeRect;
    /** true：這排在面板外的上方空白處（面板上方放不下時才用） */
    readonly above: boolean;
}

/**
 * 上方一排與計時列。面板左下為原點、設計單位。
 * - 最上排（touch 高）：「？」與關閉鈕在右上角（關閉優先），左側空著。
 * - 第二排（touch×0.6 高）：標題（左半）、計時（右半）。計時讓位到關閉鈕之下，不與關閉鈕同列，因此不會被蓋住。
 * - 預設放在面板最上緣裡面；若它會蓋到玩法區頂部（> 面板高 65%）且 allowAbove（上方放得下），改放到面板外的上方。
 */
export function practiceChromeRects(panelW: number, panelH: number, touch: number, closeW: number, allowAbove: boolean): PracticeChrome {
    const m = PRACTICE_MARGIN;
    const timerH = touch * 0.6;
    const topInside = panelH - m - touch;
    const rowBInside = topInside - m - timerH;
    const above = allowAbove && rowBInside < panelH * PRACTICE_PLAY_TOP_FRAC;
    const topY = above ? panelH + m + timerH + m : topInside;
    const rowBY = above ? panelH + m : rowBInside;
    const close: PracticeRect = { x: panelW - m - closeW, y: topY, w: closeW, h: touch };
    const help: PracticeRect = { x: close.x - m - touch, y: topY, w: touch, h: touch };
    const fullW = Math.max(0, panelW - m * 2);
    const titleW = fullW * 0.5;
    const title: PracticeRect = { x: m, y: rowBY, w: titleW, h: timerH };
    const timerX = m + titleW + m;
    const timer: PracticeRect = { x: timerX, y: rowBY, w: Math.max(0, panelW - m - timerX), h: timerH };
    return { title, timer, help, close, above };
}

/**
 * 面板外的上方放得下嗎（螢幕座標，不可超出父節點頂端）。
 * panelTop：面板頂緣在舞台內的設計 y（= 面板 y + 面板高）。
 */
export function practiceRowAboveFits(fit: PracticeStageFit, panelTop: number, touch: number, rootH: number): boolean {
    const m = PRACTICE_MARGIN;
    // 上方整塊高度：下排 touch + 間距 + 上排 touch×0.6 + 間距
    const screenTop = fit.y + (panelTop + m + touch * 1.6 + m) * fit.scale;
    return screenTop <= rootH + 1e-6;
}

/** 玩法區下緣（面板高度比例）；底下留給台詞框 */
export const PRACTICE_PLAY_BOTTOM_FRAC = 0.095;

/** 玩法區比例 [fx, fy, fw, fh]：往上長到標題計時列下緣（該列在面板外時長到面板頂），不留大片空白 */
export function practicePlayRect(panelH: number, chrome: PracticeChrome): [number, number, number, number] {
    const h = Math.max(1, panelH);
    const top = chrome.above ? 1 - PRACTICE_MARGIN / h : (chrome.title.y - PRACTICE_MARGIN) / h;
    return [0.03, PRACTICE_PLAY_BOTTOM_FRAC, 0.94, Math.max(0.3, top - PRACTICE_PLAY_BOTTOM_FRAC)];
}

/** 玩法進行中版面重排（轉向）時，已建好的玩法區要縮多少才不壓到新的上方列（只縮不放大） */
export function practicePlayShrink(built: readonly number[], next: readonly number[]): number {
    return Math.min(1, next[3] / Math.max(built[3], 0.01));
}
