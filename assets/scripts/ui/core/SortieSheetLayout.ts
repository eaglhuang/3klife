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

export interface SortieDeckSheetLayout { panel: SheetRect; title: SheetRect; hint: SheetRect; filters: SheetRect[]; grid: SheetRect; done: SheetRect; cell: { w: number; h: number; gap: number; columns: number } }

/** 篩選鈕最寬：只剩「推薦」一顆時不拉滿整排 */
const FILTER_MAX_W = 260;

/** 選虎符面板：上面標題與篩選鈕，中間可上下捲的卡片，下面一行原因與「完成」 */
export function sortieDeckSheetLayout(width: number, height: number, filterCount: number): SortieDeckSheetLayout {
    const portrait = height > width;
    const x = (portrait ? 8 : 14) + PAD;
    const inner = width - x * 2;
    const h = portrait ? 1500 : height - 24;
    const y = height - h - 8;
    const button = portrait ? BUTTON_H : BUTTON_H_LANDSCAPE;
    const titleW = portrait ? inner : 420;
    const filterY = portrait ? y + 112 : y + 28;
    const filterX = portrait ? x : x + titleW;
    const step = Math.min(FILTER_MAX_W, (inner - (filterX - x)) / filterCount);
    const footY = y + h - 34 - button;
    const doneW = portrait ? 340 : 380;
    const gridY = filterY + button + 20;
    const gap = 20;
    const columns = portrait ? 3 : 6;
    const w = Math.floor((inner - gap * (columns - 1)) / columns);
    return {
        panel: { x: x - PAD, y, w: inner + PAD * 2, h },
        title: { x, y: y + 34, w: titleW, h: 68 },
        filters: Array.from({ length: filterCount }, (_, i) => ({ x: filterX + i * step + 5, y: filterY, w: step - 10, h: button })),
        grid: { x, y: gridY, w: inner, h: footY - 16 - gridY },
        hint: { x, y: footY, w: inner - doneW - 24, h: button },
        done: { x: x + inner - doneW, y: footY, w: doneW, h: button },
        cell: { w, h: Math.round(w * 1.06), gap, columns },
    };
}
