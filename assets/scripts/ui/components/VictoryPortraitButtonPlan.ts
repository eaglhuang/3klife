/**
 * VictoryPortraitButtonPlan — 勝利結算直式按鈕列的版面計算（純函式，不依賴 cc）。
 * 比例與 ui-spec/layouts/result-popup-victory.portrait.json 的 buttonRow 相同：
 * 鈕列佔卡高 22%；上排戰報整排寬，下排再來一場與返回首頁同寬並排；列間距 8、左右邊距 16（設計單位換算後取整比例）。
 * 每顆鈕高至少 VICTORY_PORTRAIT_BUTTON_MIN_H，互不重疊、不超出卡片。
 * 座標以卡片左上角為原點、y 向下。
 */

export interface VictoryPortraitRect { x: number; y: number; w: number; h: number }

export interface VictoryPortraitButtonPlan {
    report: VictoryPortraitRect;
    again: VictoryPortraitRect;
    home: VictoryPortraitRect;
}

/** 鈕列佔卡高的比例（與直式版面檔 buttonRow.height 21% 同步） */
export const VICTORY_PORTRAIT_BUTTON_ROW_RATIO = 0.21;
/** 每顆鈕的最低高度（邏輯像素） */
export const VICTORY_PORTRAIT_BUTTON_MIN_H = 60;
const ROW_GAP = 8;
const SIDE_PAD = 16;
const BOTTOM_PAD = 8;
const COL_GAP = 16;

export function planVictoryPortraitButtons(cardW: number, cardH: number): VictoryPortraitButtonPlan {
    const rowH = cardH * VICTORY_PORTRAIT_BUTTON_ROW_RATIO;
    const rowW = cardW - SIDE_PAD * 2;
    const rowY = cardH - BOTTOM_PAD - rowH;
    const topH = (rowH - ROW_GAP) / 2;
    const halfW = (rowW - COL_GAP) / 2;
    const left = SIDE_PAD;
    const topY = rowY;
    const bottomY = rowY + topH + ROW_GAP;
    return {
        report: { x: left, y: topY, w: rowW, h: topH },
        again: { x: left, y: bottomY, w: halfW, h: topH },
        home: { x: left + halfW + COL_GAP, y: bottomY, w: halfW, h: topH },
    };
}
