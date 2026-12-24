/**
 * 人物頁命分頁血統樹的版面幾何（純資料、不依賴 cc，方便單元測試）。
 *
 * 橫拿（寬 ≥ 高）：右欄（CharacterDs3Main_div_6：內容 560 + 分頁鈕 160）固定 720 寬、貼齊主體右上下；
 * 左區就是主體扣掉右欄後剩下的整塊，視窗變寬或變高都跟著撐滿，不露出底下人物圖。
 *
 * 直拿（高 > 寬）：左區撐滿整寬（頂部），右欄改排到下方：內容在上、分頁鈕做成底部橫排，
 * 每顆鈕仍是 128 CSS 單位（≥ 44 px 點擊區），互不重疊。
 */

/** 設計解析度（版面根節點 1920×1080） */
export const DS3_DESIGN_WIDTH = 1920;
export const DS3_DESIGN_HEIGHT = 1080;

/** 橫拿右欄寬：左區不可超過「主體寬 − 這個值」，否則會蓋到右欄 ContentSlot */
export const DS3_RIGHT_COLUMN_WIDTH = 720;

/** 直拿下方右欄的高度比例（相對主體高） */
export const DS3_PORTRAIT_RIGHT_HEIGHT_RATIO = 0.4;
/** 直拿下方分頁鈕橫排的高度（鈕 128 + 上下留白） */
export const DS3_PORTRAIT_RAIL_HEIGHT = 160;

export type Ds3BloodlineOrientation = 'landscape' | 'portrait';

export interface Ds3Rect {
    /** 中心 x、y（host 原點在中心） */
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface Ds3BloodlineRegion extends Ds3Rect {}

export interface Ds3BloodlineLayout {
    orientation: Ds3BloodlineOrientation;
    /** 左區（命分頁血統樹底板） */
    region: Ds3BloodlineRegion;
    /** 右欄容器（CharacterDs3Main_div_6）在 host 內的矩形 */
    rightColumn: Ds3Rect;
    /** 右欄內容區（ContentSlot）的高；橫拿時為整欄高 */
    contentHeight: number;
    /** 分頁鈕區高；橫拿時為整欄高（垂直排列），直拿時為底部橫排高 */
    railHeight: number;
    /** 右欄內分頁鈕的排列：橫拿垂直、直拿水平 */
    railDirection: 'vertical' | 'horizontal';
}

/** 依主體尺寸算出版面：寬 ≥ 高為橫拿，否則直拿 */
export function ds3BloodlineLayout(hostWidth: number, hostHeight: number): Ds3BloodlineLayout {
    if (hostWidth >= hostHeight) {
        const width = Math.max(0, hostWidth - DS3_RIGHT_COLUMN_WIDTH);
        return {
            orientation: 'landscape',
            // 左貼齊主體左緣、右貼齊右欄、上下撐滿
            region: { x: -hostWidth / 2 + width / 2, y: 0, width, height: hostHeight },
            rightColumn: { x: hostWidth / 2 - DS3_RIGHT_COLUMN_WIDTH / 2, y: 0, width: DS3_RIGHT_COLUMN_WIDTH, height: hostHeight },
            contentHeight: hostHeight,
            railHeight: hostHeight,
            railDirection: 'vertical',
        };
    }
    const rightHeight = Math.round(hostHeight * DS3_PORTRAIT_RIGHT_HEIGHT_RATIO);
    const regionHeight = Math.max(0, hostHeight - rightHeight);
    return {
        orientation: 'portrait',
        // 上方整寬，底下是右欄
        region: { x: 0, y: hostHeight / 2 - regionHeight / 2, width: hostWidth, height: regionHeight },
        rightColumn: { x: 0, y: -hostHeight / 2 + rightHeight / 2, width: hostWidth, height: rightHeight },
        contentHeight: Math.max(0, rightHeight - DS3_PORTRAIT_RAIL_HEIGHT),
        railHeight: Math.min(DS3_PORTRAIT_RAIL_HEIGHT, rightHeight),
        railDirection: 'horizontal',
    };
}

/** 依主體尺寸算出左區（橫拿相容舊介面；直拿為頂部整寬區） */
export function ds3BloodlineRegion(hostWidth: number, hostHeight: number): Ds3BloodlineRegion {
    const { region } = ds3BloodlineLayout(hostWidth, hostHeight);
    return { ...region };
}
