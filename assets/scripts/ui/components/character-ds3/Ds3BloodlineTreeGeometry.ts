/**
 * 人物頁命分頁血統樹的版面幾何（純資料、不依賴 cc，方便單元測試）。
 *
 * 一律以畫布可見區計算，再換回宿主座標：宿主可能被整頁縮放（舊詳情直拿 scale 0.5625）或置中偏移，
 * 左區用 1/scale 抵消，內容永遠是畫布單位（字級、按鈕高不跟著縮小）。
 *
 * 橫拿（寬 ≥ 高）：安全區內扣掉右欄（720 寬）剩下的整塊。
 * 直拿（高 > 寬）：安全區整塊（蓋住沒有直式版面的右欄，返回鈕在左區自己的底列）。
 */

/** 橫拿右欄寬：左區不可超過「畫布寬 − 這個值」，否則會蓋到右欄 ContentSlot */
export const DS3_RIGHT_COLUMN_WIDTH = 720;

export type Ds3BloodlineOrientation = 'landscape' | 'portrait';

export interface Ds3Rect {
    /** 中心 x、y */
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface Ds3BloodlineScreen {
    /** 畫布可見尺寸（設計單位） */
    viewWidth: number;
    viewHeight: number;
    insets: { left: number; right: number; top: number; bottom: number };
    /** 宿主中心相對畫布中心的位移、宿主的世界縮放 */
    hostX: number;
    hostY: number;
    hostScale: number;
}

export interface Ds3BloodlineLayout {
    orientation: Ds3BloodlineOrientation;
    /** 左區節點在宿主座標的位置 */
    x: number;
    y: number;
    /** 左區節點的內容尺寸（畫布單位） */
    width: number;
    height: number;
    /** 左區節點的縮放（抵消宿主縮放） */
    scale: number;
    /** 整個畫布在左區節點座標下的矩形（底色鋪滿安全區外） */
    backdrop: Ds3Rect;
}

export function ds3BloodlineLayout(screen: Ds3BloodlineScreen): Ds3BloodlineLayout {
    const { viewWidth, viewHeight, insets, hostX, hostY } = screen;
    const s = screen.hostScale > 0 ? screen.hostScale : 1;
    const portrait = viewHeight > viewWidth;
    const left = -viewWidth / 2 + insets.left;
    const right = portrait
        ? viewWidth / 2 - insets.right
        : viewWidth / 2 - Math.max(insets.right, DS3_RIGHT_COLUMN_WIDTH * s);
    const top = viewHeight / 2 - insets.top;
    const bottom = -viewHeight / 2 + insets.bottom;
    const width = Math.max(0, right - left);
    const height = Math.max(0, top - bottom);
    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    return {
        orientation: portrait ? 'portrait' : 'landscape',
        x: (cx - hostX) / s,
        y: (cy - hostY) / s,
        width,
        height,
        scale: 1 / s,
        backdrop: { x: -cx, y: -cy, width: viewWidth, height: viewHeight },
    };
}
