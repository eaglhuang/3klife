/**
 * WorldGeo — 天下大地圖共用地理資料讀取層（PROG-2-12193）
 *
 * 讀取 assets/resources/data/world-geo.v1.json，提供城市查詢、座標投影、道路找路與州／勢力據點查詢。
 * 純邏輯，不依賴 cc；天下大地圖與生活圈城市地圖共用同一份資料。
 * 座標：JSON 內為經緯度 [lon, lat]；投影後為 0..1（原點左上，同 han13-provinces.json 的 centroid）。
 *
 * 壞資料一律丟出含欄位路徑的明確錯誤，不靜默略過。
 */

export type CityTier = 'famous' | 'mid' | 'small' | 'pass' | 'port';
export type RoadKind = 'road' | 'pass' | 'plank' | 'ferry' | 'sea';

export interface WorldCity {
    id: string;
    nameKey: string;
    province: string;
    lon: number;
    lat: number;
    tier: CityTier;
    portCity?: boolean;
    lifeMap?: string;
    playable: boolean;
    seatOf?: string;
    capital?: boolean;
}

export interface WorldRoad {
    id: string;
    from: string;
    to: string;
    kind: RoadKind;
    /** 折點，經緯度 [lon, lat]，依 from → to 方向排列 */
    points?: [number, number][];
}

export interface MapPt {
    x: number;
    y: number;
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

/** 與 han13-provinces.json 的 projection 相同；變更時兩處一起改 */
const LON_MIN = 92;
const LON_MAX = 128;
const LAT_MIN = 18;
const LAT_MAX = 42;

const TIERS: readonly CityTier[] = ['famous', 'mid', 'small', 'pass', 'port'];
const ROAD_KINDS: readonly RoadKind[] = ['road', 'pass', 'plank', 'ferry', 'sea'];

function fail(path: string, msg: string): never {
    throw new Error(`[WorldGeo] ${path}: ${msg}`);
}

function asObject(v: unknown, path: string): Record<string, unknown> {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(path, '應為物件');
    return v as Record<string, unknown>;
}

function asString(v: unknown, path: string): string {
    if (typeof v !== 'string' || v.length === 0) fail(path, '應為非空字串');
    return v as string;
}

function asFiniteNumber(v: unknown, path: string): number {
    if (typeof v !== 'number' || !Number.isFinite(v)) fail(path, '應為有限數字');
    return v as number;
}

function asLonLat(v: unknown, path: string): [number, number] {
    if (!Array.isArray(v) || v.length !== 2) fail(path, '應為 [lon, lat]');
    return [asFiniteNumber(v[0], `${path}[0]`), asFiniteNumber(v[1], `${path}[1]`)];
}

/** 經緯度 → 0..1 地圖座標（原點左上） */
function projectLonLat(lon: number, lat: number): MapPt {
    return {
        x: (lon - LON_MIN) / (LON_MAX - LON_MIN),
        y: (LAT_MAX - lat) / (LAT_MAX - LAT_MIN),
    };
}

function dist(a: MapPt, b: MapPt): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

export function createWorldGeo(json: unknown): WorldGeo {
    const root = asObject(json, 'root');
    if (root.schema !== 'world-geo.v1') fail('schema', '應為 "world-geo.v1"');

    if (root.projection !== undefined) {
        const p = asObject(root.projection, 'projection');
        if (p.lonMin !== LON_MIN || p.lonMax !== LON_MAX || p.latMin !== LAT_MIN || p.latMax !== LAT_MAX) {
            fail('projection', '與 WorldGeo 內建投影範圍不一致');
        }
    }

    if (!Array.isArray(root.cities)) fail('cities', '應為陣列');
    if (!Array.isArray(root.roads)) fail('roads', '應為陣列');

    const cities: WorldCity[] = [];
    const cityMap = new Map<string, WorldCity>();
    root.cities.forEach((raw, i) => {
        const path = `cities[${i}]`;
        const c = asObject(raw, path);
        const id = asString(c.id, `${path}.id`);
        if (cityMap.has(id)) fail(`${path}.id`, `城市 id 重複：${id}`);
        const tier = asString(c.tier, `${path}.tier`);
        if (!TIERS.includes(tier as CityTier)) fail(`${path}.tier`, `未知 tier：${tier}`);
        if (c.playable !== undefined && typeof c.playable !== 'boolean') fail(`${path}.playable`, '應為布林值');
        const city: WorldCity = {
            id,
            nameKey: asString(c.nameKey, `${path}.nameKey`),
            province: asString(c.province, `${path}.province`),
            lon: asFiniteNumber(c.lon, `${path}.lon`),
            lat: asFiniteNumber(c.lat, `${path}.lat`),
            tier: tier as CityTier,
            playable: c.playable === true,
            // 生活圈地圖缺省＝同 id
            lifeMap: c.lifeMap === undefined ? id : asString(c.lifeMap, `${path}.lifeMap`),
        };
        if (c.portCity !== undefined) city.portCity = c.portCity === true;
        if (c.seatOf !== undefined) city.seatOf = asString(c.seatOf, `${path}.seatOf`);
        if (c.capital !== undefined) city.capital = c.capital === true;
        cities.push(city);
        cityMap.set(id, city);
    });

    const roads: WorldRoad[] = [];
    const roadIds = new Set<string>();
    root.roads.forEach((raw, i) => {
        const path = `roads[${i}]`;
        const r = asObject(raw, path);
        const id = asString(r.id, `${path}.id`);
        if (roadIds.has(id)) fail(`${path}.id`, `道路 id 重複：${id}`);
        roadIds.add(id);
        const from = asString(r.from, `${path}.from`);
        const to = asString(r.to, `${path}.to`);
        if (!cityMap.has(from)) fail(`${path}.from`, `端點城市不存在：${from}`);
        if (!cityMap.has(to)) fail(`${path}.to`, `端點城市不存在：${to}`);
        if (from === to) fail(path, '道路兩端不可為同一城市');
        const kind = asString(r.kind, `${path}.kind`);
        if (!ROAD_KINDS.includes(kind as RoadKind)) fail(`${path}.kind`, `未知 kind：${kind}`);
        const road: WorldRoad = { id, from, to, kind: kind as RoadKind };
        if (r.points !== undefined) {
            if (!Array.isArray(r.points)) fail(`${path}.points`, '應為陣列');
            road.points = (r.points as unknown[]).map((p, j) => asLonLat(p, `${path}.points[${j}]`));
        }
        roads.push(road);
    });

    // 無向鄰接表：每條邊記錄對端城市與道路
    const adj = new Map<string, { to: string; road: WorldRoad }[]>();
    for (const c of cities) adj.set(c.id, []);
    for (const r of roads) {
        adj.get(r.from)!.push({ to: r.to, road: r });
        adj.get(r.to)!.push({ to: r.from, road: r });
    }

    const pointOf = (c: WorldCity): MapPt => projectLonLat(c.lon, c.lat);

    const geo: WorldGeo = {
        cities,
        roads,

        cityById(id: string): WorldCity | undefined {
            return cityMap.get(id);
        },

        project(lon: number, lat: number): MapPt {
            return projectLonLat(lon, lat);
        },

        cityPoint(id: string): MapPt | null {
            const c = cityMap.get(id);
            return c ? pointOf(c) : null;
        },

        capitalOf(provinceId: string): string | null {
            const hit = cities.find((c) => c.province === provinceId && c.capital === true);
            return hit ? hit.id : null;
        },

        seatCityOf(nationId: string): string | null {
            const hit = cities.find((c) => c.seatOf === nationId);
            return hit ? hit.id : null;
        },

        findPath(fromCityId: string, toCityId: string): { cityIds: string[]; points: MapPt[] } | null {
            const start = cityMap.get(fromCityId);
            const goal = cityMap.get(toCityId);
            if (!start || !goal) return null;
            if (fromCityId === toCityId) return { cityIds: [fromCityId], points: [pointOf(start)] };

            // Dijkstra；邊長＝兩城地圖座標直線距離
            const distTo = new Map<string, number>();
            const prev = new Map<string, { from: string; road: WorldRoad }>();
            const done = new Set<string>();
            for (const c of cities) distTo.set(c.id, Infinity);
            distTo.set(fromCityId, 0);

            for (;;) {
                let cur: string | null = null;
                let best = Infinity;
                for (const [id, d] of distTo) {
                    if (!done.has(id) && d < best) {
                        best = d;
                        cur = id;
                    }
                }
                if (cur === null) break;
                if (cur === toCityId) break;
                done.add(cur);
                const curPt = pointOf(cityMap.get(cur)!);
                for (const edge of adj.get(cur)!) {
                    if (done.has(edge.to)) continue;
                    const nd = best + dist(curPt, pointOf(cityMap.get(edge.to)!));
                    if (nd < distTo.get(edge.to)!) {
                        distTo.set(edge.to, nd);
                        prev.set(edge.to, { from: cur, road: edge.road });
                    }
                }
            }

            if (!prev.has(toCityId)) return null;

            // 回溯城市序列與每段道路
            const cityIds: string[] = [toCityId];
            const segments: { road: WorldRoad; reversed: boolean }[] = [];
            let node = toCityId;
            while (node !== fromCityId) {
                const p = prev.get(node)!;
                segments.push({ road: p.road, reversed: p.road.from !== p.from });
                cityIds.push(p.from);
                node = p.from;
            }
            cityIds.reverse();
            segments.reverse();

            // 路徑點：起點城 → 每段道路折點（依行進方向）→ 下一城 …
            const points: MapPt[] = [pointOf(start)];
            segments.forEach((seg, i) => {
                const inner = seg.road.points ?? [];
                const ordered = seg.reversed ? [...inner].reverse() : inner;
                for (const [lon, lat] of ordered) points.push(projectLonLat(lon, lat));
                points.push(pointOf(cityMap.get(cityIds[i + 1])!));
            });

            return { cityIds, points };
        },
    };

    return geo;
}
