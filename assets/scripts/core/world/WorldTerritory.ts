/**
 * WorldTerritory — 最近城地盤（純邏輯，不依賴 cc）。天下圖常駐底色：開圖算一次快取、關圖釋放，不每幀算。
 *
 * - 在 320×240 格子上做多起點最短路：每步成本加雜訊，過河、進山加價，
 *   所以邊界是不規則的手繪線、盡量順著山河，沒有圓弧。
 * - 輸出放大成 640×480（雜訊扭曲取樣）。陸地遮罩＝州序資料（han13-labels，沿海岸線裁過），海面與圖外剪掉；
 *   西側內陸沒有海，遮罩外緣原是圓弧，那一段先往外長再扭曲。
 * - 同一勢力相鄰不畫內框；勢力外圍（含海岸）一圈同色較深的邊線；本季剛換手的城再加一圈金邊。
 */
export interface Pt { readonly x: number; readonly y: number }
export interface Rgb { readonly r: number; readonly g: number; readonly b: number }

export const TERR_W = 640;
export const TERR_H = 480;
const GW = TERR_W / 2;
const GH = TERR_H / 2;
export const NO_CITY = 255;
export const FILL_ALPHA = 90; // 35%
const EDGE_ALPHA = 220;
const EDGE_PX = 2;
const GOLD_PX = 4;
export const GOLD: Rgb = { r: 255, g: 208, b: 48 };

/** 固定種子的值雜訊（-1..1），同一張圖每次一樣 */
function noise(x: number, y: number, cell: number, seed: number): number {
    const hash = (i: number, j: number): number => {
        let h = (i * 374761393 + j * 668265263 + seed * 1442695041) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 2147483647.5 - 1;
    };
    const gx = x / cell, gy = y / cell;
    const i = Math.floor(gx), j = Math.floor(gy);
    const fx = gx - i, fy = gy - j;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u;
    const b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
    return a + (b - a) * v;
}

function stroke(cost: Uint8Array, pts: readonly Pt[], add: number): void {
    for (let k = 1; k < pts.length; k++) {
        const ax = pts[k - 1].x * GW, ay = pts[k - 1].y * GH;
        const bx = pts[k].x * GW, by = pts[k].y * GH;
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 2));
        for (let i = 0; i <= n; i++) {
            const x = Math.round(ax + ((bx - ax) * i) / n), y = Math.round(ay + ((by - ay) * i) / n);
            if (x >= 0 && y >= 0 && x < GW && y < GH) cost[y * GW + x] = add;
        }
    }
}

/** 地盤底色的歸屬：有公開的天下歸屬就照它；沒有（開關關著）照開局城主表，再疊上遊戲裡真的發生的易主 */
export function territoryOwners(
    published: Readonly<Record<string, string>> | null | undefined,
    startTable: Readonly<Record<string, string>>, captured: Readonly<Record<string, string>> = {},
): Record<string, string> {
    return published ? { ...published } : { ...startTable, ...captured };
}

/** world-geo 的河與山區外框（經緯度）→ 0..1 折線，地盤邊界順著它走 */
export function terrainRidges(json: unknown, project: (lon: number, lat: number) => Pt): Pt[][] {
    const raw = json as { rivers?: { points: number[][] }[]; terrainZones?: { kind: string; polygon: number[][] }[] };
    const line = (pts: number[][]): Pt[] => pts.map(([lon, lat]) => project(lon, lat));
    return [
        ...(raw.rivers ?? []).map((r) => line(r.points)),
        ...(raw.terrainZones ?? []).filter((z) => z.kind === 'mountain').map((z) => line(z.polygon.concat([z.polygon[0]]))),
    ];
}

export interface TerritoryInput {
    /** 城位置 0..1（左上原點） */
    readonly cities: readonly Pt[];
    /** 640×480 陸地遮罩，非 0＝陸 */
    readonly land: Uint8Array;
    /** 河與山脊的折線（0..1） */
    readonly ridges?: readonly (readonly Pt[])[];
}

/** 640×480 每像素的城序；NO_CITY＝海或圖外 */
export function computeTerritory(input: TerritoryInput): Uint8Array {
    const barrier = new Uint8Array(GW * GH);
    for (const line of input.ridges ?? []) stroke(barrier, line, 45);
    const dist = new Int32Array(GW * GH).fill(0x7fffffff);
    const own = new Uint8Array(GW * GH).fill(NO_CITY);
    // 桶佇列：邊成本都是小整數
    const buckets: number[][] = [];
    const push = (i: number, d: number, c: number): void => {
        dist[i] = d;
        own[i] = c;
        (buckets[d] ?? (buckets[d] = [])).push(i);
    };
    input.cities.slice(0, NO_CITY).forEach((p, c) => {
        const x = Math.min(GW - 1, Math.max(0, Math.round(p.x * GW))), y = Math.min(GH - 1, Math.max(0, Math.round(p.y * GH)));
        push(y * GW + x, 0, c);
    });
    const STEPS = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [-1, 1, 14], [1, -1, 14], [-1, -1, 14]];
    const rough = new Float32Array(GW * GH);
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) rough[y * GW + x] = 1 + 0.55 * noise(x, y, 9, 3) + 0.3 * noise(x, y, 3, 5);
    for (let d = 0; d < buckets.length; d++) {
        const list = buckets[d];
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
            const i = list[k];
            if (dist[i] !== d) continue;
            const x = i % GW, y = (i - x) / GW;
            for (const [dx, dy, base] of STEPS) {
                const nx = x + dx, ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
                const j = ny * GW + nx;
                const next = d + Math.max(1, Math.round(base * rough[j])) + barrier[j];
                if (next < dist[j]) push(j, next, own[i]);
            }
        }
        buckets[d] = [];
    }

    const out = new Uint8Array(TERR_W * TERR_H).fill(NO_CITY);
    for (let y = 0; y < TERR_H; y++) {
        for (let x = 0; x < TERR_W; x++) {
            const wx = noise(x, y, 11, 7) * 5 + noise(x, y, 4, 9) * 2;
            const wy = noise(x, y, 11, 8) * 5 + noise(x, y, 4, 10) * 2;
            // 西側與北緣內陸（沒有海）：遮罩外緣扭曲並外擴，破掉圓弧；沿海照遮罩原樣
            const inland = Math.max(0, Math.min(1, (TERR_W * 0.45 - x) / 40, 1)) || (y < TERR_H * 0.12 && x < TERR_W * 0.6 ? 1 : 0);
            let land = input.land[y * TERR_W + x] !== 0;
            if (inland > 0) {
                const sx = Math.round(x + wx * 3 * inland), sy = Math.round(y + wy * 3 * inland);
                land = sx >= 0 && sy >= 0 && sx < TERR_W && sy < TERR_H && input.land[sy * TERR_W + sx] !== 0;
            }
            if (!land) continue;
            const gx = Math.min(GW - 1, Math.max(0, Math.round((x + wx) / 2))), gy = Math.min(GH - 1, Math.max(0, Math.round((y + wy) / 2)));
            out[y * TERR_W + x] = own[gy * GW + gx];
        }
    }
    return out;
}

/** 一筆真的發生的攻城紀錄：戰事紀錄（會存檔）或本季事件（連鎖攻下的城只有事件有） */
export interface CityCaptureRecord { readonly cityId: string; readonly attackerId: string }

/** 本季剛換手的城（金邊）：本季的攻城紀錄，且現在的城主就是攻下的人；下一季季序一變就沒有了。 */
export function freshCaptures(
    wars: readonly { cityId: string; attackerId: string; endSeason?: number; outcome?: string }[],
    events: readonly { kind: string; cityId?: string; lordId: string; season: number }[],
    season: number,
): CityCaptureRecord[] {
    return [
        ...wars.filter((w) => w.outcome === 'captured' && w.endSeason === season).map((w) => ({ cityId: w.cityId, attackerId: w.attackerId })),
        ...events.filter((e) => e.kind === 'cityCaptured' && e.season === season && !!e.cityId).map((e) => ({ cityId: e.cityId!, attackerId: e.lordId })),
    ];
}

/** 要畫金邊的城序：城主已經是攻下它的人（演出中還沒換色的不畫） */
export function goldCities(ids: readonly string[], owners: Readonly<Record<string, string>>, fresh: readonly CityCaptureRecord[]): Set<number> {
    const out = new Set<number>();
    for (const f of fresh) {
        const i = ids.indexOf(f.cityId);
        if (i >= 0 && owners[f.cityId] === f.attackerId) out.add(i);
    }
    return out;
}

/** 整張上色（RGBA）。colors[城序]＝勢力色，null＝無主（透明）；highlight 那座城加粗邊、提亮；gold 內的城加金邊 */
export function paintTerritory(
    cells: Uint8Array, colors: readonly (Rgb | null)[], out: Uint8Array, highlight = NO_CITY, gold: ReadonlySet<number> = new Set(),
): void {
    const keys = colors.map((c) => (c ? (c.r << 16) | (c.g << 8) | c.b : -1));
    for (let y = 0; y < TERR_H; y++) {
        for (let x = 0; x < TERR_W; x++) {
            const i = y * TERR_W + x;
            const city = cells[i];
            const c = city === NO_CITY ? null : colors[city];
            const o = i * 4;
            if (!c) { out[o + 3] = 0; continue; }
            /** r 像素外的四鄰有沒有符合條件的（圖外算海） */
            const near = (r: number, hit: (n: number) => boolean): boolean =>
                hit(x + r < TERR_W ? cells[i + r] : NO_CITY) || hit(y + r < TERR_H ? cells[i + r * TERR_W] : NO_CITY)
                || hit(x >= r ? cells[i - r] : NO_CITY) || hit(y >= r ? cells[i - r * TERR_W] : NO_CITY);
            const lit = city === highlight ? 60 : 0;
            const edge = city === highlight
                ? near(3, (n) => n !== city)
                : near(EDGE_PX, (n) => n !== city && (n === NO_CITY || keys[n] !== keys[city]));
            if (!edge && gold.has(city) && near(GOLD_PX, (n) => n !== city)) {
                out[o] = GOLD.r; out[o + 1] = GOLD.g; out[o + 2] = GOLD.b; out[o + 3] = 255;
                continue;
            }
            const dark = edge && city !== highlight ? 0.55 : 1;
            out[o] = Math.min(255, c.r * dark + lit);
            out[o + 1] = Math.min(255, c.g * dark + lit);
            out[o + 2] = Math.min(255, c.b * dark + lit);
            out[o + 3] = edge ? EDGE_ALPHA : FILL_ALPHA;
        }
    }
}

export interface InkPixels { readonly index: Int32Array; readonly at: Float32Array }

/** 某座城的像素與墨水到達時間（0..1），從 from（出兵方向，0..1 座標）那側漫過去 */
export function inkPixels(cells: Uint8Array, city: number, from: Pt): InkPixels {
    const idx: number[] = [];
    for (let i = 0; i < cells.length; i++) if (cells[i] === city) idx.push(i);
    const at = new Float32Array(idx.length);
    let lo = Infinity, hi = -Infinity;
    idx.forEach((i, k) => {
        const x = i % TERR_W, y = (i - x) / TERR_W;
        const d = Math.hypot(x - from.x * TERR_W, y - from.y * TERR_H) + noise(x, y, 8, 13) * 9;
        at[k] = d;
        lo = Math.min(lo, d);
        hi = Math.max(hi, d);
    });
    const span = Math.max(1, hi - lo);
    for (let k = 0; k < at.length; k++) at[k] = (at[k] - lo) / span;
    return { index: Int32Array.from(idx), at };
}

/** 墨水漫到 t（0..1）：到達的像素改攻方色 */
export function spreadInk(out: Uint8Array, ink: InkPixels, color: Rgb, t: number): void {
    for (let k = 0; k < ink.index.length; k++) {
        if (ink.at[k] > t) continue;
        const o = ink.index[k] * 4;
        out[o] = color.r;
        out[o + 1] = color.g;
        out[o + 2] = color.b;
        out[o + 3] = FILL_ALPHA;
    }
}
