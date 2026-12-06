/**
 * LineageTreeCellLayout — 傳承頁 7 格的尺寸與字級（純資料、不依賴 cc，方便單元測試）。
 *
 * 格位置來自 LineageTreePageModel 的錨點比例（xFrac／yFrac）；本檔只負責把比例換成像素。
 * 格寬取「相鄰欄距」的比例，並設上限，保證同一排相鄰兩格不會互相蓋住（欄距 = 0.25 × 宿主寬，格寬 ≤ 0.22 × 宿主寬）。
 * 字級跟著格高、格寬走（相對比例），不寫死單一寬度；窄螢幕時格與字等比縮小。
 */

/** 格寬、格高的上限（設計像素）；寬螢幕不會把格放到過大 */
export const LINEAGE_CELL_MAX_W = 260;
export const LINEAGE_CELL_MAX_H = 240;
/** 格寬／格高佔宿主的比例；寬 0.22 < 欄距 0.25，保證同排不重疊 */
export const LINEAGE_CELL_W_FRAC = 0.22;
export const LINEAGE_CELL_H_FRAC = 0.22;

export interface LineageCellSize {
    width: number;
    height: number;
    /** 人名字級（相對格高） */
    nameFont: number;
    /** 頭銜與摘要字級（相對格高） */
    subFont: number;
}

/** 依宿主寬高算出一格的尺寸與字級。宿主尺寸為 0 時回傳 0 尺寸（呼叫端自行略過）。 */
export function lineageCellSize(hostWidth: number, hostHeight: number): LineageCellSize {
    const width = Math.max(0, Math.min(LINEAGE_CELL_MAX_W, hostWidth * LINEAGE_CELL_W_FRAC));
    const height = Math.max(0, Math.min(LINEAGE_CELL_MAX_H, hostHeight * LINEAGE_CELL_H_FRAC));
    return {
        width,
        height,
        nameFont: Math.round(height * 0.2),
        subFont: Math.round(height * 0.14),
    };
}

/** 錨點比例 → 相對宿主中心的像素座標（x 向右、y 向上為正）。 */
export function lineageCellCenter(xFrac: number, yFrac: number, hostWidth: number, hostHeight: number): { x: number; y: number } {
    return { x: (xFrac - 0.5) * hostWidth, y: (0.5 - yFrac) * hostHeight };
}
