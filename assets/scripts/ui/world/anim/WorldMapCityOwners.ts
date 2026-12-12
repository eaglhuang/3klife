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
 * @param forced 季末城池易主的即時歸屬（城 id → 勢力 id）；優先於飛地，且不要求該勢力仍有州
 */
export function resolveCityOwners(
    cities: readonly CityRef[],
    provinceNation: Readonly<Record<string, string>>,
    nationColors: Readonly<Record<string, string>>,
    overrides: Readonly<Record<string, string>>,
    forced: Readonly<Record<string, string>> = {},
): CityOwnerResult {
    const alive = new Set(Object.values(provinceNation));
    const cityNation: Record<string, string> = {};
    for (const c of cities) {
        const f = forced[c.id];
        const o = overrides[c.id];
        const n = f && nationColors[f]
            ? f
            : o && alive.has(o) && nationColors[o] ? o : provinceNation[c.province];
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


/** 一次城池易主的結果（純資料；畫面端拿去換色與播插旗）。 */
export interface CityOwnerChange {
    readonly cityId: string;
    readonly provinceId: string;
    readonly fromNation: string | null;
    readonly toNation: string;
    readonly fromColor: string | null;
    readonly toColor: string;
    /** 易主後的全部城歸屬 */
    readonly cityNation: Record<string, string>;
    /** 易主後的州底色（多數持有者） */
    readonly provinceColors: Record<string, string>;
    /** 該城所在州的底色有沒有變（多數持有者換人） */
    readonly provinceColorChanged: boolean;
    /** 易主後的即時歸屬表（下一次再算要帶回來） */
    readonly forced: Record<string, string>;
}

export interface CityOwnerInput {
    readonly cities: readonly CityRef[];
    readonly provinceNation: Readonly<Record<string, string>>;
    readonly nationColors: Readonly<Record<string, string>>;
    readonly overrides: Readonly<Record<string, string>>;
    readonly forced: Readonly<Record<string, string>>;
}

/**
 * 城池易主：把 cityId 改歸 nationId，重算逐城歸屬與州底色。
 * 回 null：城不存在、勢力沒有顏色，或歸屬根本沒變。
 * 改回所在州的原持有者時，會從 forced 移除（之後跟著州走）。
 */
export function applyCityOwnerChange(input: CityOwnerInput, cityId: string, nationId: string): CityOwnerChange | null {
    const city = input.cities.find((c) => c.id === cityId);
    if (!city || !input.nationColors[nationId]) return null;
    const before = resolveCityOwners(input.cities, input.provinceNation, input.nationColors, input.overrides, input.forced);
    const fromNation = before.cityNation[cityId] ?? null;
    if (fromNation === nationId) return null;
    const forced: Record<string, string> = { ...input.forced };
    if (input.provinceNation[city.province] === nationId && !(input.overrides[cityId])) delete forced[cityId];
    else forced[cityId] = nationId;
    const after = resolveCityOwners(input.cities, input.provinceNation, input.nationColors, input.overrides, forced);
    return {
        cityId,
        provinceId: city.province,
        fromNation,
        toNation: nationId,
        fromColor: fromNation ? input.nationColors[fromNation] ?? null : null,
        toColor: input.nationColors[nationId],
        cityNation: after.cityNation,
        provinceColors: after.provinceColors,
        provinceColorChanged: before.provinceColors[city.province] !== after.provinceColors[city.province],
        forced,
    };
}

/** 演員（君主 id）→ 勢力 id 的別名（暫定 provisional；勢力 id 本身直接通過）。 */
export const ACTOR_NATION_ALIASES: Readonly<Record<string, string>> = {
    cao_cao: 'wei', liu_bei: 'shu', sun_quan: 'wu', lu_bu: 'lvbu', yuan_shao: 'yuan',
    liu_zhang: 'liuzhang', ma_teng: 'mateng', dong_zhuo: 'dongzhuo', sun_jian: 'sunjian',
    liu_biao: 'liubiao', gongsun_zan: 'gongsunzan', tao_qian: 'taoqian', kong_rong: 'kongrong',
};

/** 君主／勢力 id 轉成有顏色的勢力 id；認不得回 null。 */
export function nationOfActor(
    actorId: string | null | undefined,
    nationColors: Readonly<Record<string, string>>,
    aliases: Readonly<Record<string, string>> = ACTOR_NATION_ALIASES,
): string | null {
    if (!actorId) return null;
    if (nationColors[actorId]) return actorId;
    const a = aliases[actorId];
    return a && nationColors[a] ? a : null;
}
