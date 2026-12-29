/**
 * GeneralListLayout — 武將列表欄頭列與名冊的頂端位置（純函式，不依賴 cc）。
 *
 * 直屏欄頭列高 122（設計單位），名冊要接在欄頭列下面；舊寫法不分直橫、固定把名冊頂到 68，
 * 直屏下名冊會蓋住欄頭文字，只剩一條色塊。
 * 橫屏是一排排序鈕（高 122）加兩欄武將卡。
 */

export interface GeneralListTops {
    readonly header: number;
    readonly list: number;
}

const LANDSCAPE_TOPS: GeneralListTops = { header: 0, list: 134 };
// 直屏返回鈕貼右上（安全區上 47 css＋6＋高 44 css），最窄 360 寬返回鈕底約在設計 291；欄頭絕對位置 300（=162+138）在其下
const PORTRAIT_TOPS: GeneralListTops = { header: 138, list: 276 };
const DEV_TOOLBAR_TOPS: GeneralListTops = { header: 134, list: 268 };

/** 依方向與開發工具列是否顯示，回傳欄頭列與名冊的 top（設計單位） */
export function generalListTops(portrait: boolean, devToolbar: boolean): GeneralListTops {
    if (devToolbar) return DEV_TOOLBAR_TOPS;
    return portrait ? PORTRAIT_TOPS : LANDSCAPE_TOPS;
}

/** 名冊底部「超過戰場上限」說明：字級（設計單位）。直屏 412 寬手機 最小手機 360x640 為 1 設計單位≈0.333px，44 單位≈14.7px，412 寬約 16.8px，全部 ≥14px */
export const BATTLE_CAP_NOTE_FONT_SIZE = 44;
/** 說明列高（設計單位）；顯示時 MainContainer 底邊讓出這一列，列表與退役列不被蓋住 */
export const BATTLE_CAP_NOTE_HEIGHT = 52;
/** MainContainer 原本的底邊（設計單位，橫直屏相同） */
export const MAIN_CONTAINER_BOTTOM = 24;

export interface BattleCapNoteLayout {
    readonly fontSize: number;
    readonly height: number;
    readonly mainBottom: number;
}

/** 說明顯示時：字級與高度，並把 MainContainer 底邊抬高一列；隱藏時回到原本的值 */
export function battleCapNoteLayout(show: boolean): BattleCapNoteLayout {
    return show
        ? { fontSize: BATTLE_CAP_NOTE_FONT_SIZE, height: BATTLE_CAP_NOTE_HEIGHT, mainBottom: MAIN_CONTAINER_BOTTOM + BATTLE_CAP_NOTE_HEIGHT }
        : { fontSize: BATTLE_CAP_NOTE_FONT_SIZE, height: 0, mainBottom: MAIN_CONTAINER_BOTTOM };
}

/** 橫屏一列兩張卡；直屏一張 */
export function rosterColumns(portrait: boolean): number { return portrait ? 1 : 2; }

export interface RosterGrid { cardW: number; cardH: number; gap: number; pad: number }

/** 第 index 張卡的中心：x 以清單中線為 0，y 從清單頂端往下算（正值） */
export function rosterCardSpot(index: number, g: RosterGrid): { x: number; y: number } {
    const side = index % 2 === 0 ? -1 : 1;
    return { x: side * (g.cardW + g.gap) / 2, y: g.pad + Math.floor(index / 2) * (g.cardH + g.gap) + g.cardH / 2 };
}

export function rosterGridHeight(count: number, g: RosterGrid): number {
    const rows = Math.ceil(count / 2);
    return rows === 0 ? 0 : g.pad * 2 + rows * g.cardH + (rows - 1) * g.gap;
}

/** 能力六格：頭像右邊起平均分，圖示在左、數字在右，不互相蓋 */
export function rosterStatCell(index: number, cardW: number, textOnly = false): { left: number; width: number } {
    const cell = (cardW - 230) / 6; // 右邊 30 留給框角花
    const icon = textOnly ? 4 : 44;
    return { left: 200 + index * cell + icon, width: cell - icon - 4 };
}

/** 排序鈕寬：平均分滿整排 */
export function rosterChipWidth(rowW: number, count: number, gap: number): number {
    return Math.floor((rowW - gap * (count - 1)) / count);
}

/** 轉向後捲到哪一列的第一位：用第幾位武將記，兩欄時對齊到整列 */
export function rosterAnchorIndex(index: number, columns: number): number {
    return Math.floor(Math.max(0, index) / columns) * columns;
}
