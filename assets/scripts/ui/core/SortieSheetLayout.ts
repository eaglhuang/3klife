// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603) §10 候選
/**
 * SortieSheetLayout — 編制頁兩張彈出面板（換將頭像列、更多選單）的版位（純函式，座標以卡片左上角為原點、y 向下）。
 * 版面約 2.77 單位＝1 CSS 點；可按範圍都 ≥ 44 點。
 */
export interface SheetRect { x: number; y: number; w: number; h: number }
export interface SortiePickSheetLayout { panel: SheetRect; title: SheetRect; hint: SheetRect; sort: SheetRect; strip: SheetRect; clear: SheetRect; done: SheetRect }

const PAD = 36;
/** 直拿 1080 寬、橫拿 1880 寬縮到手機後都剛好超過 44 點 */
const BUTTON_H = 130;
const BUTTON_H_LANDSCAPE = 136;

export function sortiePickSheetLayout(width: number, height: number): SortiePickSheetLayout {
    if (height > width) {
        const h = 780;
        const y = height - h - 8;
        const wide = width - 16 - PAD * 2;
        const x = 8 + PAD;
        return {
            panel: { x: 8, y, w: width - 16, h },
            title: { x, y: y + 34, w: 420, h: 64 },
            hint: { x, y: y + 104, w: 560, h: 52 },
            sort: { x: x + wide - 380, y: y + 32, w: 380, h: BUTTON_H },
            strip: { x: x - 10, y: y + 190, w: wide + 20, h: 290 },
            clear: { x, y: y + h - BUTTON_H - 40, w: 320, h: BUTTON_H },
            done: { x: x + 344, y: y + h - BUTTON_H - 40, w: wide - 344, h: BUTTON_H },
        };
    }
    const h = 540;
    const y = height - h - 8;
    const buttonW = 340;
    const x = 14 + PAD;
    const right = width - 14 - PAD;
    return {
        panel: { x: 14, y, w: width - 28, h },
        title: { x, y: y + 30, w: 420, h: 64 },
        hint: { x, y: y + 98, w: 900, h: 52 },
        sort: { x: right - buttonW, y: y + 34, w: buttonW, h: BUTTON_H_LANDSCAPE },
        strip: { x: x - 6, y: y + 190, w: right - buttonW - 30 - x, h: 290 },
        clear: { x: right - buttonW, y: y + 196, w: buttonW, h: BUTTON_H_LANDSCAPE },
        done: { x: right - buttonW, y: y + 358, w: buttonW, h: BUTTON_H_LANDSCAPE },
    };
}

/** 更多選單：貼在右上「更多」鈕下方，一行一項 */
export function sortieMenuLayout(width: number, height: number, count: number): { panel: SheetRect; rows: SheetRect[] } {
    const rowH = Math.min(132, Math.floor((height - 150 - 60) / Math.max(1, count)));
    const w = Math.min(860, width - 32);
    const panel = { x: width - 16 - w, y: 142, w, h: rowH * count + 48 };
    return { panel, rows: Array.from({ length: count }, (_, i) => ({ x: panel.x + 24, y: panel.y + 24 + i * rowH, w: w - 48, h: rowH })) };
}
