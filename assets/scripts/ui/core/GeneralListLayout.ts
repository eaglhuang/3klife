/**
 * GeneralListLayout — 武將列表欄頭列與名冊的頂端位置（純函式，不依賴 cc）。
 *
 * 直屏欄頭列高 122（設計單位），名冊要接在欄頭列下面；舊寫法不分直橫、固定把名冊頂到 68，
 * 直屏下名冊會蓋住欄頭文字，只剩一條色塊。橫屏與 NPC 對話開發工具列的數值維持原樣。
 */

export interface GeneralListTops {
    readonly header: number;
    readonly list: number;
}

const LANDSCAPE_TOPS: GeneralListTops = { header: 24, list: 68 };
const PORTRAIT_TOPS: GeneralListTops = { header: 16, list: 154 };
const DEV_TOOLBAR_TOPS: GeneralListTops = { header: 134, list: 178 };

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
