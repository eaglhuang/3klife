// @spec-source → 包23 拆卡 P23-C01「城市資料欄位與型別」；K-03：M2 只讀 provisional 資料檔，不新增存檔鍵
/**
 * CityProfile — 城市 profile 純型別與驗證（不依賴 cc，不含玩法）。
 *
 * 欄位對齊包24 示範資料（city-life-profiles-demo.v1）的命名：
 *   cityId／name／region／terrainSkin／adjacency／specialties／priceOffset／facilityOwnerSeeds／roamingNpcs。
 * 新增 governance（治理參數，provisional）。
 *
 * 貨幣口徑（PM 裁示）：金＝國家／幕府府庫；銀兩＝家族。本檔無金額欄位，物價只存倍率。
 * 所有數值皆為 provisional，待 PM 裁決後定稿。
 */

import worldGeo from '../../../resources/data/world-geo.v1.json';

/** 物價偏移允許區間（包23 拆卡 P23-C01）。 */
export const PRICE_OFFSET_MIN = 0.85;
export const PRICE_OFFSET_MAX = 1.25;

export interface CityPriceOffset {
    /** 兵器物價倍率，0.85～1.25（provisional） */
    arms: number;
    /** 糧食物價倍率，0.85～1.25（provisional） */
    food: number;
}

export interface CityRoamingNpcSeed {
    role: string;
    titleKey: string;
}

export interface CityGovernanceParams {
    /** 基礎稅率（provisional，0～1） */
    baseTaxRate: number;
    /** 基礎治安（provisional，0～100） */
    baseStability: number;
}

export interface CityProfile {
    cityId: string;
    name: string;
    region: string;
    terrainSkin: string;
    /** 相鄰城市 id（必須雙向對稱） */
    adjacency: string[];
    /** 在地特產標籤（商人只賣特產） */
    specialties: string[];
    /** 稀有特產（選填，provisional）：單一商品 id，不得與 specialties 重複；缺欄位視為無稀有特產 */
    rareSpecialty?: string;
    priceOffset: CityPriceOffset;
    /** 人工設施主理人種子，格式 "cityId:facilityId" */
    facilityOwnerSeeds: string[];
    roamingNpcs: CityRoamingNpcSeed[];
    governance: CityGovernanceParams;
    /** 所有數值 provisional，固定為 true */
    provisional: true;
}

export interface CityProfileFile {
    schema: 'city-profiles.v1';
    provisional: true;
    cities: CityProfile[];
}

export const CITY_PROFILE_SCHEMA = 'city-profiles.v1' as const;

/** 將物價倍率夾在 0.85～1.25 之間（執行期防護，資料驗證本身會拒絕越界值）。 */
export function clampPriceOffset(value: number): number {
    if (!Number.isFinite(value)) return 1;
    return Math.min(PRICE_OFFSET_MAX, Math.max(PRICE_OFFSET_MIN, value));
}

/** 取得城市稀有特產 id；舊資料缺欄或空值時回傳 null（容錯，不拋錯）。 */
export function getRareSpecialty(city: { rareSpecialty?: unknown }): string | null {
    return typeof city.rareSpecialty === 'string' && city.rareSpecialty.length > 0 ? city.rareSpecialty : null;
}

export type CityProfileParseResult =
    | { ok: true; cities: CityProfile[] }
    | { ok: false; errors: string[] };

function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isStringArray(v: unknown): v is string[] {
    return Array.isArray(v) && v.every((x) => typeof x === 'string' && x.length > 0);
}

/**
 * 驗證城市資料檔。缺欄位、型別錯誤、物價越界皆回傳 errors；adjacency 由道路表帶入。
 * 純函式，raw 由呼叫端讀檔後傳入。
 */
export function parseCityProfileFile(
    raw: unknown,
    roads: readonly { from: string; to: string }[] = worldGeo.roads,
): CityProfileParseResult {
    const errors: string[] = [];
    if (!isRecord(raw)) return { ok: false, errors: ['root: 必須是物件'] };
    if (raw.schema !== CITY_PROFILE_SCHEMA) errors.push(`schema: 必須為 ${CITY_PROFILE_SCHEMA}`);
    if (raw.provisional !== true) errors.push('provisional: 必須為 true');
    if (!Array.isArray(raw.cities) || raw.cities.length === 0) {
        errors.push('cities: 必須為非空陣列');
        return { ok: false, errors };
    }

    const cities: CityProfile[] = [];
    const seen = new Set<string>();
    raw.cities.forEach((c, i) => {
        const p = `cities[${i}]`;
        if (!isRecord(c)) { errors.push(`${p}: 必須是物件`); return; }
        const before = errors.length;
        if (typeof c.cityId !== 'string' || c.cityId.length === 0) errors.push(`${p}.cityId: 缺少或非字串`);
        else if (seen.has(c.cityId)) errors.push(`${p}.cityId: 重複 ${c.cityId}`);
        if (typeof c.name !== 'string' || c.name.length === 0) errors.push(`${p}.name: 缺少或非字串`);
        if (typeof c.region !== 'string' || c.region.length === 0) errors.push(`${p}.region: 缺少或非字串`);
        if (typeof c.terrainSkin !== 'string' || c.terrainSkin.length === 0) errors.push(`${p}.terrainSkin: 缺少或非字串`);
        if (c.adjacency !== undefined) errors.push(`${p}.adjacency: 相鄰只寫在 world-geo.v1.json 的 roads`);
        if (!isStringArray(c.specialties)) errors.push(`${p}.specialties: 必須為字串陣列`);
        if (c.rareSpecialty !== undefined) {
            if (typeof c.rareSpecialty !== 'string' || c.rareSpecialty.length === 0) errors.push(`${p}.rareSpecialty: 必須為非空字串`);
            else if (isStringArray(c.specialties) && c.specialties.includes(c.rareSpecialty)) {
                errors.push(`${p}.rareSpecialty: 與 specialties 重複 ${c.rareSpecialty}`);
            }
        }
        if (!isStringArray(c.facilityOwnerSeeds)) errors.push(`${p}.facilityOwnerSeeds: 必須為字串陣列`);
        if (!Array.isArray(c.roamingNpcs)) errors.push(`${p}.roamingNpcs: 必須為陣列`);
        else c.roamingNpcs.forEach((n, j) => {
            if (!isRecord(n) || typeof n.role !== 'string' || typeof n.titleKey !== 'string') {
                errors.push(`${p}.roamingNpcs[${j}]: 需含 role、titleKey 字串`);
            }
        });
        if (!isRecord(c.priceOffset)) errors.push(`${p}.priceOffset: 必須為物件`);
        else {
            for (const k of ['arms', 'food'] as const) {
                const v = c.priceOffset[k];
                if (typeof v !== 'number' || !Number.isFinite(v)) errors.push(`${p}.priceOffset.${k}: 必須為數字`);
                else if (v < PRICE_OFFSET_MIN || v > PRICE_OFFSET_MAX) {
                    errors.push(`${p}.priceOffset.${k}: ${v} 超出 ${PRICE_OFFSET_MIN}～${PRICE_OFFSET_MAX}`);
                }
            }
        }
        if (!isRecord(c.governance)) errors.push(`${p}.governance: 必須為物件`);
        else {
            const g = c.governance;
            if (typeof g.baseTaxRate !== 'number' || g.baseTaxRate < 0 || g.baseTaxRate > 1) errors.push(`${p}.governance.baseTaxRate: 必須為 0～1`);
            if (typeof g.baseStability !== 'number' || g.baseStability < 0 || g.baseStability > 100) errors.push(`${p}.governance.baseStability: 必須為 0～100`);
        }
        if (c.provisional !== true) errors.push(`${p}.provisional: 必須為 true`);
        if (errors.length === before && typeof c.cityId === 'string') {
            seen.add(c.cityId);
            cities.push(c as unknown as CityProfile);
        }
    });

    // 相鄰只有一份來源：道路表。一條路兩端互為相鄰，天生雙向
    const neighbors = new Map<string, string[]>(cities.map((c) => [c.cityId, []]));
    for (const r of roads) {
        const a = neighbors.get(r.from);
        const b = neighbors.get(r.to);
        if (a && b) { a.push(r.to); b.push(r.from); }
    }
    const linked = cities.map((c) => ({ ...c, adjacency: neighbors.get(c.cityId) ?? [] }));

    return errors.length > 0 ? { ok: false, errors } : { ok: true, cities: linked };
}

/** 依城市 id 取城市資料；未給或找不到時退回第一座（呼叫端應傳入玩家目前所在的城市）。 */
export function cityProfileOrFirst(cities: readonly CityProfile[], cityId?: string | null): CityProfile | null {
    if (cities.length === 0) return null;
    return cities.find((c) => c.cityId === cityId) ?? cities[0];
}
