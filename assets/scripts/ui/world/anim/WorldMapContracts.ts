/**
 * WorldMapContracts — 天下大地圖畫面端用的最小型別宣告（依 phase1-contract.md）。
 *
 * 這裡只放「型別」，不含資料與邏輯。core/world/WorldGeo.ts（geo 代理）與
 * core/world/WorldMapAnimPlanner.ts（ev 代理）合併後，改成從那兩檔 import／re-export，
 * 欄位須與契約一致；型別一改，這裡跟著改。
 *
 * 座標一律 0..1（原點左上，同 han13-provinces.json 的 centroid）。
 */

export type MapPt = { x: number; y: number };

export type CityTier = 'famous' | 'mid' | 'small' | 'pass' | 'port';

export interface WorldCity {
    readonly id: string;
    readonly nameKey: string;
    readonly province: string;
    readonly lon: number;
    readonly lat: number;
    readonly tier: CityTier;
    readonly portCity?: boolean;
    readonly lifeMap?: string;
    readonly playable: boolean;
    readonly seatOf?: string;
    readonly capital?: boolean;
}

export interface WorldRoad {
    readonly id: string;
    readonly from: string;
    readonly to: string;
    readonly kind: 'road' | 'pass' | 'plank' | 'ferry' | 'sea';
    readonly points?: [number, number][];
}

export interface WorldGeo {
    readonly cities: readonly WorldCity[];
    readonly roads: readonly WorldRoad[];
    cityById(id: string): WorldCity | undefined;
    project(lon: number, lat: number): MapPt;
    cityPoint(id: string): MapPt | null;
    findPath(fromCityId: string, toCityId: string): { cityIds: string[]; points: MapPt[] } | null;
    capitalOf(provinceId: string): string | null;
    seatCityOf(nationId: string): string | null;
}

export type AnimKind = 'army' | 'duel' | 'flag' | 'frontier';

export interface AnimJob {
    readonly id: string;
    readonly kind: AnimKind;
    readonly durationSec: number;
    /** army：行進路徑；flag：最後一點為城位置；duel：最後一點為交戰處 */
    readonly path: MapPt[];
    /** army：隊伍旗色；flag：新持有者色；duel：A 方色 */
    readonly colorHex: string;
    /** army：人數（5～8，超出會夾住） */
    readonly count?: number;
    /** duel：雙方君主 id（缺 Q 頭時只用旗色與字章） */
    /** army：主將君主 id（挑 Q 頭面孔；沒有就用旗色代替） */
    readonly rulerId?: string;
    readonly rulerA?: string;
    readonly rulerB?: string;
    readonly cityId?: string;
    /** flag：舊持有者色（舊旗倒下、城環由此色漸變） */
    readonly fromColorHex?: string;
    /** frontier：部族與行動（入侵／劫掠／朝貢／議和／叛亂） */
    readonly frontier?: { readonly tribeId: string; readonly act: 'invade' | 'raid' | 'tribute' | 'peace' | 'revolt' };
}
