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
