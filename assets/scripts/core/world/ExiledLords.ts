/**
 * 流亡君主的呈現資料（PROG-2-12300，純邏輯，不依賴 cc）。
 *
 * 流亡＝勢力失去所有城、君主仍在（不滅國）。判定：勢力有州座（nationSeats），座落的州在地圖上有城，
 * 而地圖上已沒有任何城屬於該勢力。所在州即它的州座。
 */

export interface ExiledLord {
    readonly nationId: string;
    readonly seatProvince: string;
}

export function exiledLordsOf(
    nationSeats: Readonly<Record<string, string>>,
    cities: ReadonlyArray<{ id: string; province: string }>,
    cityNation: Readonly<Record<string, string>>,
): ExiledLord[] {
    const holding = new Set(Object.values(cityNation));
    const provincesWithCities = new Set(cities.map((c) => c.province));
    const out: ExiledLord[] = [];
    for (const nationId of Object.keys(nationSeats).sort()) {
        const seatProvince = nationSeats[nationId];
        if (holding.has(nationId)) continue;
        if (!provincesWithCities.has(seatProvince)) continue;
        out.push({ nationId, seatProvince });
    }
    return out;
}

/** 某州是否為流亡君主的所在州；是就回傳那位君主的勢力 id，否則 null。 */
export function exiledLordAt(lords: readonly ExiledLord[], provinceId: string): string | null {
    const hit = lords.find((l) => l.seatProvince === provinceId);
    return hit ? hit.nationId : null;
}
