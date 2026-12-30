/**
 * LifeCityMap.ts — 城市地圖資料讀取、驗證與三層導航（純邏輯，不依賴 cc）
 *
 * 資料檔格式見 docs/life-city-map-schema.md。導航：大地圖(world) → 分區(district) → 景點(spot)。
 * 新增城市只加 JSON；本檔不寫死任何城市、分區或景點。
 * Unity 對照：一份 ScriptableObject 資料加上導航狀態機。
 */

export type CityDistrictKind = 'inner' | 'outer';
export type CitySpotStatus = 'open' | 'preparing';

export interface CityDistrict {
    id: string;
    name: string;
    kind: CityDistrictKind;
    desc: string;
    neighbors: string[];
}

export interface CitySpot {
    id: string;
    name: string;
    district: string;
    sceneId: string;
    skills: string[];
    functionIds: string[];
    status: CitySpotStatus;
    adjacent: string[];
}

export interface CityMapData {
    schema: string;
    cityId: string;
    name: string;
    province: string;
    skeletonId: string;
    overrides: Record<string, Partial<CitySpot>>;
    functionIndex: Record<string, string[]>;
    districts: CityDistrict[];
    spots: CitySpot[];
}

/** 驗證資料；回傳錯誤字串清單，空陣列代表通過。skillIds 傳入時檢查技能存在且全部歸位。 */
export function validateCityMap(d: CityMapData, skillIds?: string[]): string[] {
    const errs: string[] = [];
    if (d.schema !== 'life-city-map.v1') errs.push(`schema 不合：${d.schema}`);
    const dIds = new Set<string>();
    for (const x of d.districts) {
        if (dIds.has(x.id)) errs.push(`分區重複 ${x.id}`);
        dIds.add(x.id);
    }
    for (const x of d.districts) {
        for (const n of x.neighbors) if (!dIds.has(n)) errs.push(`分區 ${x.id} 鄰居不存在 ${n}`);
    }
    const sIds = new Set<string>();
    for (const s of d.spots) {
        if (sIds.has(s.id)) errs.push(`景點重複 ${s.id}`);
        sIds.add(s.id);
        if (!dIds.has(s.district)) errs.push(`景點 ${s.id} 分區不存在 ${s.district}`);
        if (s.status !== 'open' && s.status !== 'preparing') errs.push(`景點 ${s.id} status 不合`);
    }
    for (const s of d.spots) {
        for (const a of s.adjacent) if (!sIds.has(a)) errs.push(`景點 ${s.id} 相鄰不存在 ${a}`);
    }
    for (const [fn, list] of Object.entries(d.functionIndex)) {
        for (const id of list) if (!sIds.has(id)) errs.push(`功能 ${fn} 指向不存在景點 ${id}`);
    }
    if (skillIds) {
        const placed = new Set<string>();
        for (const s of d.spots) for (const k of s.skills) {
            if (skillIds.indexOf(k) < 0) errs.push(`景點 ${s.id} 技能不存在 ${k}`);
            placed.add(k);
        }
        for (const k of skillIds) if (!placed.has(k)) errs.push(`技能未歸位 ${k}`);
    }
    return errs;
}

/** 套用 overrides（各州各城覆寫骨架）並回傳新資料，不改原物件。 */
export function applyOverrides(d: CityMapData): CityMapData {
    const spots = d.spots.map(s => ({ ...s, ...(d.overrides[s.id] || {}), id: s.id }));
    return { ...d, spots };
}

export type CityNavLevel = 'world' | 'district' | 'spot';

export interface CityNavState {
    level: CityNavLevel;
    districtId: string | null;
    spotId: string | null;
}

export function navStart(): CityNavState {
    return { level: 'world', districtId: null, spotId: null };
}

export function districtsOfWorld(d: CityMapData): CityDistrict[] {
    return d.districts;
}

export function spotsInDistrict(d: CityMapData, districtId: string): CitySpot[] {
    return d.spots.filter(s => s.district === districtId);
}

export function findSpot(d: CityMapData, spotId: string): CitySpot | null {
    return d.spots.find(s => s.id === spotId) || null;
}

export function spotsOfSkill(d: CityMapData, skillId: string): CitySpot[] {
    return d.spots.filter(s => s.skills.indexOf(skillId) >= 0);
}

export function spotsOfFunction(d: CityMapData, functionId: string): CitySpot[] {
    const ids = d.functionIndex[functionId] || [];
    return ids.map(id => findSpot(d, id)).filter((s): s is CitySpot => !!s);
}

/** 大地圖 → 分區。不存在的分區回原狀態。 */
export function enterDistrict(d: CityMapData, st: CityNavState, districtId: string): CityNavState {
    if (!d.districts.some(x => x.id === districtId)) return st;
    return { level: 'district', districtId, spotId: null };
}

/** 分區 → 景點。景點必須屬於目前分區；籌備中的景點照樣可進入。 */
export function enterSpot(d: CityMapData, st: CityNavState, spotId: string): CityNavState {
    const s = findSpot(d, spotId);
    if (!s || st.level === 'world' || st.districtId !== s.district) return st;
    return { level: 'spot', districtId: s.district, spotId };
}

/** 景點 → 分區 → 大地圖。 */
export function navBack(st: CityNavState): CityNavState {
    if (st.level === 'spot') return { level: 'district', districtId: st.districtId, spotId: null };
    return navStart();
}

/** 從任何狀態直接跳到某景點（例如技能入口），會一併設好分區。 */
export function jumpToSpot(d: CityMapData, spotId: string): CityNavState {
    const s = findSpot(d, spotId);
    return s ? { level: 'spot', districtId: s.district, spotId } : navStart();
}

/** 景點是否籌備中（UI 顯示「籌備中」但仍可進入）。 */
export function isPreparing(s: CitySpot): boolean {
    return s.status === 'preparing';
}

export type CitySpotAction = 'practice' | 'enter' | 'preparing';

/**
 * 按「前往」的行為：籌備中或場景還沒實作（canEnterScene 為 false）→ preparing，留在景點頁顯示提示；
 * 場景可進且有技能可練 → practice（進場景後開練習面板）；可進但沒技能 → enter。
 * 不碰美術，缺圖與否都不影響結果。
 */
export function resolveSpotAction(s: CitySpot | null, canEnterScene: boolean): CitySpotAction {
    if (!s || isPreparing(s) || !canEnterScene) return 'preparing';
    return s.skills.length > 0 ? 'practice' : 'enter';
}
