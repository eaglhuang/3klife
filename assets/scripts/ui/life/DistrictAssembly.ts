/**
 * DistrictAssembly — 城市第二層「積木拼裝」的規則（純函式，不依賴 cc）。
 * 規格：mailbox/specs/20261227-城市第二層分區圖規格v2.md。
 *
 * 一座城的一區＝一份排列資料：地面塊鋪底，其上是自然、外殼、招牌擺設、地標四層積木。
 * 這裡只決定「畫什麼、畫哪裡、先後順序」；實際繪圖由畫面端與預覽腳本各自照清單畫。
 * 座標：左下原點、地圖單位；積木的 (x, base) 是底邊中點。
 */
import type { CityRoads } from './LifeCityQHeadModel';
import type { MarketMapFile, MarketShop } from './LifeMarketMapModel';

export type DistrictLayer = 'ground' | 'nature' | 'shell' | 'deco' | 'landmark';
export type DistrictSeason = 'spring' | 'summer' | 'autumn' | 'winter';
/** 圖還沒到時的素色幾何塊形狀 */
export type DistrictShape = 'block' | 'house' | 'tree' | 'rock' | 'sign' | 'tower' | 'gate' | 'fence' | 'laundry' | 'plot';

export interface DistrictPiece {
    readonly layer: DistrictLayer;
    readonly w: number;
    readonly h: number;
    /** 放在哪張圖集：全國共用或文化包 */
    readonly atlas: 'common' | string;
    /** resources 下的圖（不含副檔名，{season} 換成季節）；沒給就畫幾何塊 */
    readonly art?: string;
    readonly shape?: DistrictShape;
    readonly color?: string;
    /** 樹葉、草地這類隨季節染色 */
    readonly seasonal?: boolean;
}

export interface DistrictItem {
    readonly piece: string;
    readonly x: number;
    readonly base: number;
    readonly scale?: number;
    readonly flip?: boolean;
    /** 乘色（#rrggbb），例如換牆色、屋瓦色 */
    readonly tint?: string;
    /** 掛在牆上的招牌：畫面上往上抬，前後順序仍照 base */
    readonly lift?: number;
}

export interface DistrictGround { readonly piece: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** 可點進第三層的建築 */
export interface DistrictSpot { readonly id: string; readonly spot: string; readonly x: number; readonly base: number; readonly w: number; readonly h: number; readonly label: readonly [number, number] }

export interface DistrictLayout {
    readonly id: string;
    readonly culture: string;
    readonly width: number;
    readonly height: number;
    readonly ground: readonly DistrictGround[];
    readonly items: readonly DistrictItem[];
    readonly spots: readonly DistrictSpot[];
    readonly roads: CityRoads;
    /** 照 roads 的路段畫路面（寬與色，地圖單位）；路畫在底圖上的區不給 */
    readonly road?: { readonly width: number; readonly color: string };
}

export interface DistrictDraw {
    /** road：從 (x, y) 畫到 (x+w, y+h) 的一段路，寬＝thick */
    readonly kind: 'ground' | 'road' | 'shadow' | 'piece';
    readonly thick?: number;
    readonly piece: string;
    /** 左下角與大小 */
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly flip: boolean;
    readonly tint: string | null;
    readonly art: string | null;
    readonly shape: DistrictShape;
    readonly color: string;
}

export type DistrictCatalog = Readonly<Record<string, DistrictPiece>>;

/** 同時在場上限（規格：最多 12 人，其餘進建築） */
export const DISTRICT_PEOPLE_MAX = 12;
export const DISTRICT_SHADOW_COLOR = '#3a5a6a';
const SEASON_TINT: Readonly<Record<DistrictSeason, string | null>> = { spring: '#f4ffe8', summer: null, autumn: '#ffd9a0', winter: '#e4eefc' };
const LAYER_ORDER: Readonly<Record<DistrictLayer, number>> = { ground: 0, nature: 1, shell: 2, deco: 3, landmark: 4 };

/** 兩個顏色相乘；任一邊沒有就用另一邊 */
export function multiplyTint(a: string | null, b: string | null): string | null {
    if (!a) return b;
    if (!b) return a;
    const part = (s: string, i: number): number => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
    return '#' + [0, 1, 2].map((i) => ((part(a, i) * part(b, i) / 255 + 0.5) | 0).toString(16).padStart(2, '0')).join('');
}

/** 照畫的先後排好：地面 → 影子 → 積木（遠的先畫；同一條底線依層次） */
export function composeDistrict(layout: DistrictLayout, catalog: DistrictCatalog, season: DistrictSeason): DistrictDraw[] {
    const pieceOf = (id: string): DistrictPiece => {
        const p = catalog[id];
        if (!p) throw new Error(`unknown district piece: ${id}`);
        return p;
    };
    const draw = (kind: DistrictDraw['kind'], id: string, p: DistrictPiece, x: number, y: number, w: number, h: number, flip: boolean, tint: string | null): DistrictDraw => ({
        kind, piece: id, x, y, w, h, flip, tint: multiplyTint(tint, p.seasonal ? SEASON_TINT[season] : null),
        art: p.art ? p.art.replace('{season}', season) : null, shape: p.shape ?? 'block', color: p.color ?? '#b8c9cc',
    });
    const ground = layout.ground.map((g) => draw('ground', g.piece, pieceOf(g.piece), g.x, g.y, g.w, g.h, false, null));
    const sorted = layout.items
        .map((item, order) => ({ item, order, p: pieceOf(item.piece) }))
        .sort((a, b) => b.item.base - a.item.base || LAYER_ORDER[a.p.layer] - LAYER_ORDER[b.p.layer] || a.order - b.order);
    const shadows: DistrictDraw[] = [];
    const road = layout.road;
    const roads: DistrictDraw[] = !road ? [] : layout.roads.edges.map(([a, b]) => {
        const [ax, ay] = layout.roads.nodes[a];
        const [bx, by] = layout.roads.nodes[b];
        return {
            kind: 'road', piece: `${a}-${b}`, x: ax * layout.width, y: ay * layout.height, w: (bx - ax) * layout.width, h: (by - ay) * layout.height,
            thick: road.width, flip: false, tint: null, art: null, shape: 'block', color: road.color,
        };
    });
    const pieces: DistrictDraw[] = [];
    for (const { item, p } of sorted) {
        const k = item.scale ?? 1;
        const w = p.w * k;
        const h = p.h * k;
        const lift = item.lift ?? 0;
        // 掛牆的招牌不落地，不畫影子
        const shade = Math.min(w * 0.2, 32);
        if (!lift) shadows.push({ kind: 'shadow', piece: item.piece, x: item.x - w * 0.55, y: item.base - shade / 2, w: w * 1.1, h: shade, flip: false, tint: null, art: null, shape: 'block', color: DISTRICT_SHADOW_COLOR });
        pieces.push(draw('piece', item.piece, p, item.x - w / 2, item.base + lift, w, h, item.flip === true, item.tint ?? null));
    }
    return [...ground, ...roads, ...shadows, ...pieces];
}

/** 這一區要載哪些圖集（全國共用一張＋當地文化一張）；多於兩張或混到別的文化就丟錯 */
export function districtAtlases(layout: DistrictLayout, catalog: DistrictCatalog): string[] {
    const used = new Set<string>();
    for (const id of [...layout.ground.map((g) => g.piece), ...layout.items.map((i) => i.piece)]) used.add(catalog[id]?.atlas ?? 'common');
    const wrong = Array.from(used).filter((a) => a !== 'common' && a !== layout.culture);
    if (wrong.length > 0) throw new Error(`${layout.id} uses another culture atlas: ${wrong.join(',')}`);
    return Array.from(used).sort();
}

/** 一區要畫的東西：排列資料＋它用到的積木清單 */
export interface DistrictScene { readonly layout: DistrictLayout; readonly catalog: DistrictCatalog }

/** 可點的建築，轉成地圖鏡頭與點選判斷用的格式 */
export function districtShops(layout: DistrictLayout): MarketShop[] {
    return layout.spots.map((s) => ({ id: s.id, spot: s.spot, art: null, x: s.x, base: s.base, w: s.w, h: s.h, label: s.label }));
}

/**
 * 建築畫死在長街大圖上的市井區：大圖當地面層，店家只是點擊範圍。
 * 積木圖到齊、改成一般排列資料後，這個轉換與大圖一起刪。
 */
export function districtSceneOfStreet(id: string, map: MarketMapFile & { readonly art: readonly string[] }): DistrictScene {
    const w = map.width / map.art.length;
    const catalog: Record<string, DistrictPiece> = {};
    const ground = map.art.map((art, i) => {
        catalog[`street_${i}`] = { layer: 'ground', w, h: map.height, atlas: 'common', art };
        return { piece: `street_${i}`, x: w * i, y: 0, w, h: map.height };
    });
    const spots = map.shops.filter((s) => s.spot !== null).map((s) => ({ id: s.id, spot: s.spot as string, x: s.x, base: s.base, w: s.w, h: s.h, label: s.label }));
    return { layout: { id, culture: 'han', width: map.width, height: map.height, ground, items: [], spots, roads: map.roads }, catalog };
}

/** 兩塊積木重疊超過較小那塊的一半（排列資料寫錯）；掛牆的招牌不算 */
export function districtOverlaps(layout: DistrictLayout, catalog: DistrictCatalog): string[] {
    const boxes = layout.items.filter((i) => !i.lift).map((i) => {
        const k = i.scale ?? 1;
        const w = catalog[i.piece].w * k;
        return { name: `${i.piece}@${i.x},${i.base}`, l: i.x - w / 2, r: i.x + w / 2, b: i.base, t: i.base + catalog[i.piece].h * k };
    });
    const bad: string[] = [];
    boxes.forEach((a, n) => boxes.slice(n + 1).forEach((b) => {
        const shared = Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.t, b.t) - Math.max(a.b, b.b));
        if (shared > Math.min((a.r - a.l) * (a.t - a.b), (b.r - b.l) * (b.t - b.b)) / 2) bad.push(`${a.name} + ${b.name}`);
    }));
    return bad;
}
