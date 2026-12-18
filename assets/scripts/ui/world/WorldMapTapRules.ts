/**
 * WorldMapTapRules — 天下大地圖的點擊判定（純 TS，不依賴 cc，方便測試）。
 * 規則：點在面板根節點（全螢幕）或地圖內容（含地圖外的州牌）上才當作點地圖；
 * 點按鈕、城池卡等其他節點不當作點地圖。
 */
export function mapTapAccepted(isRoot: boolean, underMap: boolean): boolean {
    return isRoot || underMap;
}

/** 州的點擊判定半徑（UI 像素）；州牌與州內一點都要點得到。 */
export const PROVINCE_PICK_PX = 110;

/** 換算成地圖內容座標的半徑。 */
export function provincePickRadius(scale: number): number {
    return PROVINCE_PICK_PX / Math.max(scale, 1e-6);
}
