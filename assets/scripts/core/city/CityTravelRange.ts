// @spec-source → 包23 拆卡 P23-C02「通勤範圍純函式」；使用者裁決（12/03）：通勤一跳、驛站兩跳；M2 敵對城 blocked
/**
 * CityTravelRange — 城市通勤範圍純函式（不依賴 cc、不含玩法、無 I/O）。
 *
 * 規則：
 *   - 相鄰城市一跳可達。
 *   - 出發城有驛站時，可經一個途經城兩跳可達（途經城須為相鄰且非敵對）。
 *   - M2：目的地或途經城為敵對城一律 blocked；敵對但未宣戰的身分風險屬 M4，本檔不實作。
 * 輸入僅為城市鄰接表與旗標集合，不讀存檔。
 */

export interface TravelCityNode {
    cityId: string;
    adjacency: readonly string[];
}

export interface TravelOptions {
    /** 敵對城 id（M2 一律 blocked） */
    hostileCityIds?: ReadonlySet<string>;
    /** 設有驛站的城市 id（驛站所在城出發時可兩跳） */
    stationCityIds?: ReadonlySet<string>;
}

export type TravelResult =
    | { status: 'ok'; path: string[]; hops: 1 | 2 }
    | { status: 'blocked'; reason: 'hostile' }
    | { status: 'outOfRange'; reason: 'not_adjacent' | 'no_station' }
    | { status: 'invalid'; reason: 'unknown_city' | 'same_city' };

/**
 * 判定 from → to 的通勤結果。純函式，不修改輸入。
 */
export function resolveCityTravel(
    cities: readonly TravelCityNode[],
    fromCityId: string,
    toCityId: string,
    options: TravelOptions = {},
): TravelResult {
    const graph = new Map<string, readonly string[]>();
    for (const c of cities) graph.set(c.cityId, c.adjacency);

    if (!graph.has(fromCityId) || !graph.has(toCityId)) return { status: 'invalid', reason: 'unknown_city' };
    if (fromCityId === toCityId) return { status: 'invalid', reason: 'same_city' };

    const hostile = options.hostileCityIds ?? new Set<string>();
    const stations = options.stationCityIds ?? new Set<string>();
    const fromAdj = graph.get(fromCityId) ?? [];

    // M2：目的地為敵對城一律 blocked（不論一跳或兩跳）
    if (hostile.has(toCityId)) return { status: 'blocked', reason: 'hostile' };

    // 一跳：相鄰即可
    if (fromAdj.includes(toCityId)) {
        return { status: 'ok', path: [fromCityId, toCityId], hops: 1 };
    }

    // 兩跳：需出發城有驛站，途經城相鄰於雙方且非敵對
    if (!stations.has(fromCityId)) return { status: 'outOfRange', reason: 'not_adjacent' };

    let sawHostileRoute = false;
    for (const mid of fromAdj) {
        if (mid === toCityId || mid === fromCityId) continue;
        const midAdj = graph.get(mid);
        if (!midAdj || !midAdj.includes(toCityId)) continue;
        if (hostile.has(mid)) { sawHostileRoute = true; continue; }
        return { status: 'ok', path: [fromCityId, mid, toCityId], hops: 2 };
    }
    if (sawHostileRoute) return { status: 'blocked', reason: 'hostile' };
    return { status: 'outOfRange', reason: 'no_station' };
}
