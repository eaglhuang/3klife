/**
 * WorldMapTapRules — 天下大地圖的點擊判定（純 TS，不依賴 cc，方便測試）。
 *
 * 規則：
 * 1. 點在面板根節點（全螢幕）或地圖內容（含地圖外的州牌）上才當作點地圖；按鈕、城池卡不算。
 * 2. 州的範圍：州的版圖是各郡治種子點的「最近種子」區域（像素歸最近種子），
 *    距離超過 maxSeedDistance 視為版圖外。所以點擊命中＝最近種子在範圍內。
 * 3. 同一點若同時碰到邊疆部族、城、州，優先序：邊疆 > 城 > 州。
 */

export function mapTapAccepted(isRoot: boolean, underMap: boolean): boolean {
    return isRoot || underMap;
}

/** 州的郡治種子點（地圖內容座標，已投影）。 */
export interface ProvinceRangePt { readonly id: string; readonly x: number; readonly y: number }

/** 點擊落在哪個州的範圍內：取最近的種子點，且距離不超過 capPx（地圖內容座標）；超出範圍回 null。 */
export function provinceByRange(pts: readonly ProvinceRangePt[], x: number, y: number, capPx: number): string | null {
    let best: string | null = null;
    let bestD = capPx;
    for (const p of pts) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d <= bestD) {
            best = p.id;
            bestD = d;
        }
    }
    return best;
}

/** 州牌的命中框（地圖內容座標，中心在州牌原點，hw／hh 為半寬、半高）。 */
export interface ProvinceLabelBox { readonly id: string; readonly x: number; readonly y: number; readonly hw: number; readonly hh: number }

/** 點在哪一塊州牌上（框內，多塊重疊取中心最近者）；沒點到回 null。 */
export function provinceLabelAt(boxes: readonly ProvinceLabelBox[], x: number, y: number): string | null {
    let best: string | null = null;
    let bestD = Infinity;
    for (const b of boxes) {
        if (Math.abs(x - b.x) > b.hw || Math.abs(y - b.y) > b.hh) continue;
        const d = Math.hypot(x - b.x, y - b.y);
        if (d < bestD) {
            best = b.id;
            bestD = d;
        }
    }
    return best;
}

export type MapPickKind = 'frontier' | 'city' | 'province' | 'none';

/** 同一點的命中結果 → 要處理哪一種（邊疆 > 州牌 > 城 > 州範圍）。州牌框命中即為該州。 */
export function resolveMapPick(hits: { frontier: boolean; city: boolean; province: boolean; label?: boolean }): MapPickKind {
    if (hits.frontier) return 'frontier';
    if (hits.label) return 'province';
    if (hits.city) return 'city';
    if (hits.province) return 'province';
    return 'none';
}

/** 州牌／州的範圍，沒有範圍資料時的備援半徑（UI 像素，換算成地圖座標時除以縮放比例）。 */
export const PROVINCE_PICK_PX = 110;

/** 把 UI 像素半徑換成地圖內容座標的半徑。 */
export function provincePickRadius(scale: number): number {
    return PROVINCE_PICK_PX / Math.max(scale, 1e-6);
}
