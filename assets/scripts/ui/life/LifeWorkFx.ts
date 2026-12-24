/**
 * LifeWorkFx — 打工小特效的形狀（純計算，不依賴 cc）。
 * 給特效代號與進度 t（0～1），回傳這一刻要畫的圓與多邊形。單位＝頭高，原點＝頭的中心，y 向上。
 */
export type FxColor = readonly [number, number, number, number];
export type FxShape =
    | { readonly kind: 'dot'; readonly x: number; readonly y: number; readonly r: number; readonly color: FxColor }
    | { readonly kind: 'poly'; readonly pts: readonly (readonly [number, number])[]; readonly color: FxColor };

type Rgb = readonly [number, number, number];
const TAU = Math.PI * 2;
const INK: Rgb = [70, 48, 36];
const GOLD: Rgb = [244, 196, 72];

const tint = (c: Rgb, a: number): FxColor => [c[0], c[1], c[2], Math.round(255 * Math.max(0, Math.min(1, a)))];
/** 固定的假亂數：同一顆每一幀都一樣，不會抖 */
const jitter = (i: number, k: number): number => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
const many = <T>(n: number, fn: (i: number) => T): T[] => { const out: T[] = []; for (let i = 0; i < n; i++) out.push(fn(i)); return out; };
const fadeOut = (t: number): number => (t < 0.65 ? 1 : (1 - t) / 0.35);

function dot(x: number, y: number, r: number, c: Rgb, a: number): FxShape { return { kind: 'dot', x, y, r, color: tint(c, a) }; }

function poly(x: number, y: number, rot: number, pts: readonly (readonly [number, number])[], c: Rgb, a: number): FxShape {
    const s = Math.sin(rot), k = Math.cos(rot);
    return { kind: 'poly', pts: pts.map(([px, py]) => [x + px * k - py * s, y + px * s + py * k] as const), color: tint(c, a) };
}

const star = (r: number): (readonly [number, number])[] => many(8, (i) => {
    const q = i % 2 ? r * 0.36 : r;
    return [Math.cos(i * TAU / 8) * q, Math.sin(i * TAU / 8) * q] as const;
});
const drop = (r: number): (readonly [number, number])[] => [[0, r * 2.1], [r * 0.8, r * 0.3], [r * 0.6, -r * 0.6], [0, -r], [-r * 0.6, -r * 0.6], [-r * 0.8, r * 0.3]];

/** 從一點噴出去再落下 */
function burst(n: number, x: number, y: number, speed: number, t: number, make: (px: number, py: number, i: number) => FxShape): FxShape[] {
    return many(n, (i) => {
        const a = TAU * (0.06 + 0.38 * (i + jitter(i, 1) * 0.6) / n);
        const v = speed * (0.6 + 0.6 * jitter(i, 2));
        return make(x + Math.cos(a) * v * t, y + Math.sin(a) * v * t - 1.1 * t * t, i);
    });
}

/** 慢慢往上飄 */
function rise(n: number, width: number, y: number, height: number, t: number, make: (px: number, py: number, life: number, i: number) => FxShape): FxShape[] {
    return many(n, (i) => {
        const life = (t * 1.4 + i / n) % 1;
        return make((jitter(i, 3) - 0.5) * width + Math.sin(life * 6 + i) * 0.04, y + life * height, life, i);
    });
}

function fleeing(t: number): FxShape[] {
    const out: FxShape[] = [];
    many(6, (i) => {
        const dir = i % 2 ? 1 : -1;
        const run = Math.max(0, t * 1.25 - i * 0.04);
        const x = dir * (0.7 + 0.23 * i + run * 1.5);
        const y = -0.3 + Math.abs(Math.sin(run * 16 + i)) * 0.1;
        const a = fadeOut(t);
        out.push(dot(x - dir * 0.24, -0.44, 0.07 * (1 - t * 0.5), [214, 200, 178], a * 0.8));
        out.push(dot(x, y, 0.16, INK, a), dot(x, y, 0.135, [250, 216, 184], a));
        out.push(poly(x, y, 0, [[-0.14, 0.03], [-0.09, 0.12], [0, 0.155], [0.09, 0.12], [0.14, 0.03]], INK, a));
        out.push(dot(x + dir * 0.02, y + 0.005, 0.02, INK, a), dot(x + dir * 0.1, y + 0.005, 0.02, INK, a));
        out.push(dot(x + dir * 0.06, y - 0.065, 0.036, [160, 48, 40], a));
        out.push(poly(x - dir * 0.13, y + 0.16, dir * 0.9, drop(0.035), [96, 178, 232], a));
    });
    return out;
}

const PAINT: Readonly<Record<string, (t: number) => FxShape[]>> = {
    spark: (t) => burst(9, 0.5, -0.35, 0.95, t, (x, y, i) => poly(x, y, i, star(0.09 * (1 - t * 0.6)), i % 2 ? [255, 224, 120] : [255, 146, 48], fadeOut(t))),
    shine: (t) => many(6, (i) => {
        const a = i * TAU / 6 + 0.3, d = 0.62 + 0.25 * t;
        return poly(Math.cos(a) * d, Math.sin(a) * d, t * 1.5, star(0.17 * Math.sin(Math.min(1, t * 1.1) * Math.PI)), i % 2 ? GOLD : [255, 244, 200], 1);
    }),
    fire: (t) => rise(9, 0.5, -0.5, 0.5, t, (x, y, k, i) => poly(x, y, 0, drop(0.12 * (1 - k * 0.7)), i % 2 ? [255, 188, 64] : [240, 88, 40], 1 - k * 0.6)),
    smoke: (t) => rise(7, 0.4, 0.1, 0.9, t, (x, y, k) => dot(x, y, 0.08 + 0.12 * k, [110, 104, 100], (1 - k) * 0.75)),
    steam: (t) => rise(5, 0.3, -0.25, 0.7, t, (x, y, k) => dot(x + 0.5, y, 0.05 + 0.07 * k, [255, 255, 255], (1 - k) * 0.8)),
    wine: (t) => burst(8, 0.5, -0.2, 0.7, t, (x, y) => poly(x, y, 0, drop(0.05), [178, 44, 62], fadeOut(t))),
    cheer: (t) => burst(12, 0, 0.45, 1.05, t, (x, y, i) => poly(x, y, t * 8 + i, [[-0.05, -0.03], [0.05, -0.03], [0.05, 0.03], [-0.05, 0.03]], ([[230, 78, 70], GOLD, [92, 176, 120], [90, 150, 220]] as Rgb[])[i % 4], fadeOut(t))),
    tears: (t) => many(6, (i) => { const k = (t * 1.6 + (i % 3) / 3) % 1; return poly((i < 3 ? -1 : 1) * (0.2 + 0.45 * k), -0.02 + 0.5 * k - 0.95 * k * k, 0, drop(0.055), [96, 178, 232], 1 - k * 0.5); }),
    dizzy: (t) => many(3, (i) => { const a = t * 7 + i * TAU / 3; return poly(Math.cos(a) * 0.42, 0.62 + Math.sin(a) * 0.1, a, star(0.12), GOLD, 1); }),
    smash: (t) => {
        const shards = burst(10, 0.45, -0.3, 1.0, t, (x, y, i) => poly(x, y, t * 9 + i, [[-0.075, -0.05], [0.075, -0.02], [0.02, 0.075]], i % 3 ? [236, 244, 246] : [92, 148, 190], fadeOut(t)));
        const edge = shards.map((s): FxShape => (s.kind === 'poly' ? { ...s, pts: grow(s.pts, 1.4), color: tint(INK, fadeOut(t)) } : s));
        return edge.concat(shards, burst(6, 0.45, -0.3, 0.7, t, (x, y) => poly(x, y, 0, drop(0.045), [170, 140, 70], fadeOut(t))));
    },
    sweat: (t) => many(2, (i) => { const k = (t * 1.2 + i * 0.4) % 1; return poly(0.4 + i * 0.13, 0.36 - 0.28 * k, 0, drop(0.065), [96, 178, 232], 1 - k * 0.6); }),
    coin: (t) => burst(6, 0.4, 0.1, 0.9, t, (x, y) => dot(x, y, 0.09, [150, 96, 24], fadeOut(t))).concat(burst(6, 0.4, 0.1, 0.9, t, (x, y) => dot(x, y, 0.066, GOLD, fadeOut(t)))),
    spill: (t) => burst(16, 0.45, -0.1, 0.65, t, (x, y, i) => dot(x, Math.max(-0.55, y), 0.03 + 0.015 * (i % 2), i % 2 ? [255, 255, 255] : [226, 214, 196], fadeOut(t))),
    crowd_flee: fleeing,
};

function grow(pts: readonly (readonly [number, number])[], k: number): (readonly [number, number])[] {
    const cx = pts.reduce((n, p) => n + p[0], 0) / pts.length, cy = pts.reduce((n, p) => n + p[1], 0) / pts.length;
    return pts.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k] as const);
}

export const LIFE_WORK_FX_IDS: readonly string[] = Object.keys(PAINT);

/** 某特效在進度 t 的形狀；代號不存在或時間超出範圍回空陣列 */
export function workFxShapes(fx: string, t: number): FxShape[] {
    if (!(t >= 0 && t <= 1) || !Object.prototype.hasOwnProperty.call(PAINT, fx)) return [];
    return PAINT[fx](t);
}
