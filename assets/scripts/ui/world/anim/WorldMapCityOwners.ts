/**
 * WorldMapCityOwners — 逐城歸屬推算（純邏輯，不依賴 cc，方便測試）。
 *
 * - 預設：城的持有者＝所在州的持有勢力（來自大廳勢力圖州歸屬）。
 * - 飛地：world-city-owner.v1.json 的 overrides（城 id → 勢力 id）；該勢力目前沒有任何一州時不生效。
 * - 州底色＝州內多數持有者的顏色（平手時取州本身持有者）；州本身無主且沒有飛地時維持無色。
 */

export interface CityRef {
    readonly id: string;
    readonly province: string;
}

export interface CityOwnerResult {
    /** 城 id → 勢力 id */
    readonly cityNation: Record<string, string>;
    /** 州 id → 底色（多數持有者） */
    readonly provinceColors: Record<string, string>;
}

/**
 * @param cities 全部城
 * @param provinceNation 州 id → 持有勢力 id（由州色反查得到）
 * @param nationColors 勢力 id → 顏色
 * @param overrides 飛地城 id → 勢力 id
 */
export function resolveCityOwners(
    cities: readonly CityRef[],
    provinceNation: Readonly<Record<string, string>>,
    nationColors: Readonly<Record<string, string>>,
    overrides: Readonly<Record<string, string>>,
): CityOwnerResult {
    const alive = new Set(Object.values(provinceNation));
    const cityNation: Record<string, string> = {};
    for (const c of cities) {
        const o = overrides[c.id];
        const n = o && alive.has(o) && nationColors[o] ? o : provinceNation[c.province];
        if (n) cityNation[c.id] = n;
    }
    const provinceColors: Record<string, string> = {};
    const provinceIds = new Set<string>([...Object.keys(provinceNation), ...cities.map((c) => c.province)]);
    for (const pid of provinceIds) {
        const count = new Map<string, number>();
        for (const c of cities) {
            if (c.province !== pid) continue;
            const n = cityNation[c.id];
            if (n) count.set(n, (count.get(n) ?? 0) + 1);
        }
        const own = provinceNation[pid];
        let best: string | undefined;
        let bestN = 0;
        for (const [n, k] of count) {
            if (k > bestN || (k === bestN && n === own)) {
                best = n;
                bestN = k;
            }
        }
        const win = best ?? own;
        const color = win ? nationColors[win] : undefined;
        if (color) provinceColors[pid] = color;
    }
    return { cityNation, provinceColors };
}

/** 解析 world-city-owner.v1.json 的 overrides；非物件或壞值略過。 */
export function parseCityOwnerOverrides(raw: unknown): Record<string, string> {
    const src = (raw as { overrides?: unknown } | null)?.overrides;
    const out: Record<string, string> = {};
    if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
    for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
        if (typeof v === 'string' && v.length > 0) out[k] = v;
    }
    return out;
}
