// @spec-source → docs/ui-ux/academy-storyboard-1226/SPEC.md「② 爆發演出」（使用者核准 2026-12-26）
/**
 * AcademyBurstTimeline — 學府爆發三段演出的分段、秒數與每一刻的狀態（純函式，不依賴 cc）。
 * 秒數與參數照核准示範 burst-tiers-render.py。座標用「示範單位」：原點在畫面中心、x 向右、y 向下，
 * 乘上 BurstStage.s 就是畫面單位。
 */

export type BurstTier = 1 | 2 | 3;

export interface BurstPoint { x: number; y: number }

/** 參與教官數分段：1～2、3～4、5 以上 */
export function burstTierOf(count: number): BurstTier {
    return count >= 5 ? 3 : count >= 3 ? 2 : 1;
}

export interface BurstConfig {
    tier: BurstTier;
    /** 大頭數量＝實際參與教官數 */
    count: number;
    /** 整段長度（秒，1 倍速） */
    dur: number;
    /** 每顆大頭爆炸的時刻 */
    booms: number[];
    /** 爆炸後飛到學生的時間 */
    fly: number;
    /** 數字開始收束、大字出現 */
    absorb: number;
    show: number;
    /** 目標數字顆數（實際增益不足時會較少） */
    numbers: number;
    /** 四邊彩色氛圍強度 */
    vignette: number;
    headR: number;
}

const TIER = {
    1: { dur: 3.0, booms: [0.95], fly: 0.32, absorb: 1.95, show: 2.05, numbers: 5, vignette: 0.24, headR: 50 },
    2: { dur: 3.85, booms: [1.05, 1.33, 1.61], fly: 0.28, absorb: 2.62, show: 2.73, numbers: 14, vignette: 0.48, headR: 46 },
    3: { dur: 4.45, booms: [1.6], fly: 0.3, absorb: 3.1, show: 3.2, numbers: 32, vignette: 0.78, headR: 42 },
} as const;

export function burstConfig(count: number): BurstConfig {
    const n = Math.max(1, Math.floor(Number.isFinite(count) ? count : 1));
    const tier = burstTierOf(n);
    const c = TIER[tier];
    const booms: number[] = [];
    // 第一段單爆、第三段同爆；第二段依序連爆（第 4 顆併在最後一爆）
    for (let i = 0; i < n; i++) booms.push(c.booms[Math.min(i, c.booms.length - 1)]);
    return { tier, count: n, dur: c.dur, booms, fly: c.fly, absorb: c.absorb, show: c.show, numbers: c.numbers, vignette: c.vignette, headR: c.headR };
}

/** 撞到學生的時刻（第三段同時撞，只有一個） */
export function burstImpacts(cfg: BurstConfig): number[] {
    return Array.from(new Set(cfg.booms)).map((b) => b + cfg.fly);
}

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const easeOut = (t: number): number => 1 - (1 - t) ** 3;
const backOut = (t: number, s = 2.2): number => { const u = t - 1; return u * u * ((s + 1) * u + s) + 1; };

/** 固定種子的偽亂數（同一段每次播都一樣） */
export function burstRandom(seed: number): () => number {
    let a = (seed * 2654435761) >>> 0;
    return (): number => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ── 版面 ──

export interface BurstStage {
    /** 示範單位 → 畫面單位 */
    s: number;
    hw: number;
    hh: number;
    wide: boolean;
    /** 大頭飛向的點、第一段小彩虹圈中心、彩虹弧中心、放射光中心 */
    target: BurstPoint;
    face: BurstPoint;
    arc: BurstPoint;
    ray: BurstPoint;
    homes: BurstPoint[];
    /** 大頭出發點（教官頭像列） */
    cards: BurstPoint[];
    total: BurstPoint;
    bannerY: number;
    /** 第二、三段數字散落範圍 */
    area: { x0: number; y0: number; x1: number; y1: number };
}

const pt = (x: number, y: number): BurstPoint => ({ x, y });
/** 示範 330×714 的座標 → 以中心為原點 */
const demo = (x: number, y: number): BurstPoint => pt(x - 165, y - 357);

const HOMES: Readonly<Record<number, readonly BurstPoint[]>> = {
    1: [demo(66, 345)],
    2: [demo(66, 345), demo(264, 345)],
    3: [demo(60, 340), demo(165, 415), demo(258, 322)],
    4: [demo(60, 300), demo(270, 300), demo(95, 420), demo(235, 420)],
    5: [demo(54, 190), demo(276, 190), demo(50, 352), demo(280, 352), demo(165, 430)],
};

function ringHomes(n: number, cx: number, cy: number, rx: number, ry: number): BurstPoint[] {
    return Array.from({ length: n }, (_, i) => {
        const a = -Math.PI / 2 + Math.PI / n + (i * Math.PI * 2) / n;
        return pt(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
    });
}

export function burstStage(W: number, H: number, count: number): BurstStage {
    const n = burstConfig(count).count;
    if (W > H) {
        // 橫拿：教官大頭在右側震動爆炸，飛向左側學生；數字與彩虹時學生在中間
        const s = H / 390;
        const hw = W / 2 / s;
        const hh = H / 2 / s;
        const cx = hw * 0.55;
        const homes = n === 1 ? [pt(cx, 0)] : n === 2 ? [pt(cx - 62, 0), pt(cx + 62, 0)] : ringHomes(n, cx, 0, Math.min(100, hw * 0.28), 100);
        return {
            s, hw, hh, wide: true,
            target: pt(-hw * 0.58, 30), face: pt(0, -20), arc: pt(0, 40), ray: pt(0, 0),
            homes,
            // 出發點＝選課畫面右上那一排教官大頭
            cards: homes.map((_, i) => pt(hw - 86 - (homes.length - 1 - i) % 5 * 56, -hh + 34)),
            total: pt(-165, -80), bannerY: -118,
            area: { x0: -200, y0: -140, x1: 200, y1: 130 },
        };
    }
    const s = Math.min(W / 330, H / 714);
    const homes = (HOMES[n] ?? ringHomes(n, 0, -30, 118, 135)).map((p) => pt(p.x, p.y));
    const cardY = [140, 208, 278, 345, 413];
    return {
        s, hw: W / 2 / s, hh: H / 2 / s, wide: false,
        target: demo(165, 335), face: demo(170, 152), arc: demo(165, 330), ray: demo(165, 300),
        homes,
        cards: homes.map((_, i) => demo(294, cardY[i % cardY.length])),
        total: demo(165, burstTierOf(n) === 3 ? 385 : 392), bannerY: 272 - 357,
        area: burstTierOf(n) === 3 ? { x0: -140, y0: -132, x1: 140, y1: 203 } : { x0: -135, y0: -132, x1: 135, y1: 98 },
    };
}

// ── 大頭 ──

export interface BurstHead {
    visible: boolean;
    x: number;
    y: number;
    r: number;
    rot: number;
    sx: number;
    sy: number;
    /** 就位、還沒爆：震動中（爆竹、引信火花、震動線） */
    shaking: boolean;
    /** 已爆開、飛向學生 */
    flying: boolean;
    /** 進場進度 0～1（大頭後方光暈用） */
    k: number;
    trail: BurstPoint[];
}

/** 第 i 顆大頭在 t 秒的狀態 */
export function burstHeadAt(cfg: BurstConfig, stage: BurstStage, i: number, t: number): BurstHead {
    const b = cfg.booms[i];
    const home = stage.homes[i];
    const card = stage.cards[i];
    const R = cfg.headR;
    const k = clamp01((t - i * 0.05) / 0.3);
    let x = lerp(card.x, home.x, easeOut(k));
    let y = lerp(card.y, home.y, easeOut(k));
    let r = lerp(25, R, backOut(k));
    let rot = 0;
    let sx = 1;
    let sy = 1;
    const shaking = k >= 1 && t < b;
    if (k >= 1 && t < b) {
        const s0 = 0.3 + i * 0.05;
        const p = clamp01((t - s0) / (b - s0));
        let amp: number;
        if (cfg.tier === 2) {
            // 輪流震：輪到的那顆抖得最兇
            const turn = clamp01(1 - Math.abs(t - (b - 0.17)) / 0.25);
            amp = 1.2 + 2.5 * p + 7.5 * turn;
            r *= 1 + 0.08 * p + 0.2 * turn;
        } else {
            amp = 1.5 + (cfg.tier === 1 ? 7.5 : 8.5) * p * p;
            r *= 1 + (cfg.tier === 1 ? 0.22 : 0.2) * p;
        }
        const ph = Math.floor(t / 0.07) * 2.4 + i * 1.7;
        x += amp * Math.sin(ph * 1.31);
        y += amp * 0.6 * Math.cos(ph * 2.07);
        rot = amp * 1.5 * Math.sin(ph);
        sx = 1 + 0.012 * amp * Math.sin(ph * 1.9);
        sy = 2 - sx;
    }
    const flying = t >= b && t < b + cfg.fly;
    const trail: BurstPoint[] = [];
    if (flying) {
        const lift = home.y > stage.target.y + 55 ? 80 : 55;
        const path = (u: number): BurstPoint => {
            const e = u ** 1.5;
            return pt(lerp(home.x, stage.target.x, e), lerp(home.y, stage.target.y, e) - Math.sin(Math.PI * u) * lift);
        };
        const u = clamp01((t - b) / cfg.fly);
        const at = path(u);
        x = at.x;
        y = at.y;
        r = R * 1.2 * lerp(1, 0.55, u);
        rot = -u * 540;
        // 橫拿的星星軌跡要從出發點一路連到大頭（分鏡格 3）
        const [n, span] = stage.wide ? [14, 1] : [9, 0.55];
        for (let j = 0; j < n; j++) trail.push(path(clamp01(u - span + (span * j) / (n - 1))));
    }
    return { visible: t < b + cfg.fly, x, y, r, rot, sx, sy, shaking, flying, k, trail };
}

// ── 數字與大字 ──

/** 把實際增益拆成最多 parts 顆正整數；加總恰等於 gain（增益比顆數少時每顆 +1） */
export function splitBurstNumbers(gain: number, parts: number): number[] {
    const g = Number.isFinite(gain) ? Math.max(0, Math.floor(gain)) : 0;
    const n = Math.min(g, Math.max(0, Math.floor(parts)));
    if (n <= 0) return [];
    // 每顆先給 1，其餘依固定的大小權重分（最大餘數法）
    const w = [3, 2, 4, 2, 3, 5, 3, 4];
    const weights = Array.from({ length: n }, (_, i) => w[i % w.length]);
    const sum = weights.reduce((a, c) => a + c, 0);
    const rest = g - n;
    const exact = weights.map((x) => (rest * x) / sum);
    const out = exact.map((x) => 1 + Math.floor(x + 1e-9));
    let left = g - out.reduce((a, c) => a + c, 0);
    const order = exact.map((x, i) => ({ i, f: x - Math.floor(x + 1e-9) })).sort((a, b) => (b.f - a.f) || (a.i - b.i));
    for (let k = 0; left > 0; k = (k + 1) % order.length) {
        out[order[k].i] += 1;
        left -= 1;
    }
    return out;
}

export interface BurstNumber {
    value: number;
    /** 彈出時刻與收束時刻 */
    born: number;
    absorbAt: number;
    end: BurstPoint;
    /** 字級（示範單位） */
    size: number;
    jitter: number;
}

const ABSORB_SPREAD = 0.22;
const ABSORB_FLY = 0.14;

function scatter(n: number, seed: number, a: BurstStage['area'], minDist: number): BurstPoint[] {
    const rnd = burstRandom(seed);
    const out: BurstPoint[] = [];
    let md = minDist;
    let tries = 0;
    while (out.length < n) {
        const x = lerp(a.x0, a.x1, rnd());
        const y = lerp(a.y0, a.y1, rnd());
        if (++tries > 600) { md *= 0.96; tries = 0; }
        if (out.every((p) => Math.hypot((x - p.x) * 0.85, y - p.y) >= md)) { out.push(pt(x, y)); tries = 0; }
    }
    return out;
}

export function burstNumbers(cfg: BurstConfig, stage: BurstStage, gain: number): BurstNumber[] {
    const values = splitBurstNumbers(gain, cfg.numbers);
    const n = values.length;
    const spots = cfg.tier === 1
        ? (stage.wide
            ? [pt(-130, -60), pt(120, -90), pt(-150, 70), pt(140, 60), pt(0, -130)]
            : [demo(72, 300), demo(252, 282), demo(100, 420), demo(232, 410), demo(170, 250)])
        : scatter(n, cfg.tier === 2 ? 7 : 11, stage.area, cfg.tier === 2 ? 54 : 43);
    const impacts = burstImpacts(cfg);
    const rnd = burstRandom(cfg.tier * 17);
    const base = cfg.tier === 1 ? 34 : cfg.tier === 2 ? 27 : 23;
    return values.map((value, i) => {
        const born = cfg.tier === 1 ? impacts[0] + i * 0.055
            : cfg.tier === 2 ? impacts[i % impacts.length] + Math.floor(i / 3) * 0.05
                : impacts[0] + i * 0.015;
        return {
            value,
            born,
            absorbAt: cfg.absorb + (i / n) * ABSORB_SPREAD,
            end: spots[i % spots.length],
            size: base + Math.min(6, Math.max(-1, value - 2)) * 3,
            jitter: rnd(),
        };
    });
}

export interface BurstNumberState { visible: boolean; x: number; y: number; sx: number; sy: number }

/** 從撞擊點彈出、落到定點彈跳，最後收束到大字 */
export function burstNumberAt(n: BurstNumber, stage: BurstStage, t: number): BurstNumberState {
    if (t < n.born || t >= n.absorbAt + ABSORB_FLY) return { visible: false, x: n.end.x, y: n.end.y, sx: 1, sy: 1 };
    const u = Math.min(t, n.absorbAt) - n.born;
    const T = 0.3;
    let x: number;
    let y: number;
    let sc: number;
    let sq = 1;
    if (u < T) {
        const k = clamp01(u / T);
        x = lerp(stage.target.x, n.end.x, easeOut(k));
        y = lerp(stage.target.y, n.end.y, k) - Math.sin(Math.PI * k) * (70 + n.jitter * 30);
        sc = 0.55 + 0.6 * k;
    } else {
        const v = u - T;
        const hop = Math.abs(Math.sin((v * Math.PI) / 0.24)) * 26 * Math.exp(-v * 4.2);
        x = n.end.x;
        y = n.end.y - hop;
        sc = 1 + 0.15 * Math.exp(-v * 9);
        if (v > 0.12) sq = 1 - 0.28 * Math.max(0, 1 - hop / 6) * Math.exp(-v * 6);
    }
    if (t > n.absorbAt) {
        const k = clamp01((t - n.absorbAt) / ABSORB_FLY) ** 1.5;
        x = lerp(x, stage.total.x, k);
        y = lerp(y, stage.total.y, k);
        sc *= 1 - 0.45 * k;
    }
    return { visible: true, x, y, sx: sc / Math.max(0.8, sq), sy: sc * sq };
}

export interface BurstTotal { visible: boolean; value: number; done: boolean; scale: number; banner: number }

/** 大字總增益：收進幾顆就加到哪，全部收完等於實際增益；banner＝「大爆發」橫幅縮放（只有第三段） */
export function burstTotalAt(cfg: BurstConfig, numbers: readonly BurstNumber[], gain: number, t: number): BurstTotal {
    let absorbed = 0;
    for (const n of numbers) if (t >= n.absorbAt + ABSORB_FLY) absorbed += n.value;
    const end = cfg.absorb + ABSORB_SPREAD + ABSORB_FLY;
    const done = t >= end;
    if (t < cfg.show || (absorbed <= 0 && !done)) return { visible: false, value: 0, done: false, scale: 1, banner: 0 };
    const u = t - cfg.show;
    let scale = lerp(cfg.tier === 3 ? 2 : 1.5, 1, easeOut(clamp01(u / 0.22)));
    let banner = 0;
    if (done) {
        const v = t - end;
        scale *= 1 + (cfg.tier === 3 ? 0.2 : 0.14) * Math.exp(-v * 7) + (cfg.tier > 1 ? 0.025 * Math.sin(v * 9) : 0);
        if (cfg.tier === 3) banner = Math.max(0.05, backOut(clamp01(v / 0.28), 2.5));
    }
    return { visible: true, value: done ? gain : absorbed, done, scale, banner };
}

// ── 氛圍、白閃、鏡頭 ──

/** 白閃透明度：只有第三段、只有一次（0.3 秒，最亮 0.08 秒） */
export function burstFlashAlpha(cfg: BurstConfig, t: number): number {
    if (cfg.tier !== 3) return 0;
    const u = t - cfg.booms[0];
    if (u < 0 || u >= 0.3) return 0;
    return u < 0.08 ? 0.88 : 0.88 * (1 - (u - 0.08) / 0.22) ** 1.5;
}

/** 背景變暗：第一段不暗、第二段略暗、第三段很暗 */
export function burstDimAlpha(cfg: BurstConfig, t: number): number {
    if (cfg.tier === 2) return 0.34 * clamp01((t - 0.3) / 0.6);
    if (cfg.tier === 3) return 0.8 * clamp01((t - 0.15) / 0.9);
    return 0;
}

export function burstVignetteAlpha(cfg: BurstConfig, t: number): number {
    return cfg.tier === 3 ? lerp(0.52, 0.76, clamp01(t / 1.6)) : cfg.vignette;
}

export interface BurstCamera { dx: number; dy: number; zoom: number }

/** 鏡頭晃動與推近（dx、dy 是示範單位） */
export function burstCameraAt(cfg: BurstConfig, t: number): BurstCamera {
    const imp = burstImpacts(cfg);
    let amp = 0;
    let zoom = 1;
    if (cfg.tier === 1) {
        const u = t - imp[0];
        if (u >= 0 && u < 0.15) amp = 2;
    } else if (cfg.tier === 2) {
        [...Array.from(new Set(cfg.booms)), imp[imp.length - 1]].forEach((at, i) => {
            const u = t - at;
            if (u >= 0 && u < 0.22) amp = Math.max(amp, (3 + i * 1.2) * (1 - u / 0.22));
        });
    } else {
        const b = cfg.booms[0];
        if (t > 0.9 && t < b) {
            amp = 1 + (3.5 * (t - 0.9)) / 0.7;
            zoom = 1 + (0.05 * (t - 0.9)) / 0.7;
        } else if (t >= b) {
            const u = t - b;
            amp = 15 * Math.exp(-u * 2.6);
            zoom = 1 + 0.12 * Math.exp(-u * 4);
            for (const at of [imp[0], cfg.show]) {
                const v = t - at;
                if (v >= 0 && v < 0.35) {
                    amp = Math.max(amp, 13 * (1 - v / 0.35));
                    zoom = Math.max(zoom, 1 + 0.08 * (1 - v / 0.35));
                }
            }
        }
    }
    if (amp <= 0.3 && zoom <= 1.001) return { dx: 0, dy: 0, zoom: 1 };
    const fi = Math.floor(t / 0.07);
    return {
        dx: amp * (fi % 2 ? 1 : -1) * (0.7 + 0.3 * Math.sin(fi * 5.1)),
        dy: amp * 0.8 * Math.sin(fi * 3.7),
        zoom: Math.max(zoom, 1 + (2.4 * amp) / 330),
    };
}

/** 「教官 +N」字牌：大字出現時從教官那邊飛到大字下方（橫拿停在左側），之後停住 */
export function burstMentorTagAt(cfg: BurstConfig, stage: BurstStage, t: number): { visible: boolean; x: number; y: number; scale: number } {
    const from = pt(
        stage.homes.reduce((a, p) => a + p.x, 0) / stage.homes.length,
        stage.homes.reduce((a, p) => a + p.y, 0) / stage.homes.length,
    );
    const to = stage.wide ? pt(-175, 45) : pt(stage.total.x, Math.min(stage.total.y + 125, stage.hh - 60));
    const v = t - cfg.show;
    const k = easeOut(clamp01(v / 0.45));
    return { visible: v >= 0, x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k), scale: 1 + 0.35 * (1 - clamp01((v - 0.45) / 0.25)) };
}

export interface BurstStar { x: number; y: number; r: number; alpha: number }

/** 橫拿分鏡格 3 的星星拖尾：大頭就位起就畫出它到學生的弧線，靠學生端大、靠大頭端小；飛完再留半秒 */
export function burstStarTrail(cfg: BurstConfig, stage: BurstStage, i: number, t: number): BurstStar[] {
    const born = 0.3 + i * 0.05;
    const gone = cfg.booms[i] + cfg.fly + 0.5;
    if (!stage.wide || t < born || t >= gone) return [];
    const home = stage.homes[i];
    const n = 12;
    const alpha = clamp01((t - born) / 0.2) * clamp01((gone - t) / 0.35);
    return Array.from({ length: n }, (_, j) => {
        const u = (j + 0.5) / (n + 1.5);
        return {
            x: lerp(stage.target.x, home.x, u),
            y: lerp(stage.target.y, home.y, u) - Math.sin(Math.PI * u) * 110,
            r: lerp(19, 9, u),
            alpha,
        };
    });
}
