#!/usr/bin/env node
/**
 * gen-v66-small-pieces.js — v66 小件（29→25 件＋占位 5 件）程式產生＋1024×512 圖集（PROG-2-12785）。
 *
 * 不手繪：圓角框、進度條、標籤、虛線框、圓點等，依設計色票用向量描出（3×3 超取樣抗鋸齒）。
 * 尺寸：輸出為 2 倍（design px × 2）。
 * 切片（總 PM 改版）：
 *   - nine：四角＋中間 8px 可拉伸；設計尺寸 64 或 112 見方，insets = (邊長 − 8) / 2。
 *   - capsule：膠囊，高度固定，只左右拉伸；左右 insets = 高 / 2（圓角），上下 insets 0，中間 8px。
 *   - none：不切片（虛線框保留原尺寸，避免拉伸變形）。
 * 外擴：每件四周外擴 2px（輸出像素），外擴像素 RGB 取最近的不透明像素色，alpha 不變（防縮放滲色）。
 * 占位：ph_* 為向量占位（箭頭、被圍、天災、豐收），json 標 placeholder: true。
 * 裝箱：MaxRects 單張（PAD 2）；預設 1024×1024（2 倍尺寸裝不進 512，見 workspace 回報），裝不下即報錯。
 * 輸出（預設 assets/resources/ui-atlas/v66-flow/）：
 *   v66_flow_atlas_<n>.png ＋ .meta（ASTC 6×6 設定沿用 street-atlas-astc.js 的 applyToMeta；既有 uuid 保留）
 *   v66_flow_atlas.json ＋ .meta
 *
 * 用法：node tools_node/gen-v66-small-pieces.js [--out <目錄>] [--dry-run]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');
const { metaFor } = require('./gen-street-atlas.js');
const { applyToMeta } = require('./street-atlas-astc.js');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_OUT = 'assets/resources/ui-atlas/v66-flow';
const PREFIX = 'v66_flow_atlas';
const SHEET_W = 1024;
const SHEET_H = 512;
const SS = 3; // 超取樣 3×3
const K = 2; // 輸出倍率
const BLEED = 2; // 外擴像素（輸出）
const STRETCH = 8; // 可拉伸中間寬度（design px）
const PAD = 2; // 裝箱留邊（輸出）

// 設計色票（取自 v66 草圖 HTML）
const C = {
    paper: [0xfb, 0xf5, 0xe6],
    gold: [0xb0, 0x8d, 0x4c],
    brown: [0x6b, 0x4f, 0x1d],
    dark: [0x4a, 0x30, 0x18],
    bar: [0xd9, 0xc9, 0x9c],
    fill: [0x8a, 0x6a, 0x2a],
    on: [0xe8, 0xd7, 0xa6],
    dash: [0x9a, 0x7d, 0x43],
    red: [0x8a, 0x2c, 0x1c],
    ink: [0x6b, 0x5a, 0x45],
    white: [0xff, 0xff, 0xff],
    cream: [0xf5, 0xec, 0xd6],
    goldDeep: [0xb8, 0x86, 0x2b],
    grainBlock: [0xd8, 0xc0, 0x8a], // 糧草占位
    goldBlock: [0xe8, 0xc8, 0x79], // 金占位
    silverBlock: [0xb9, 0xa7, 0x7e], // 銀兩占位
};

// ---- 形狀判定（座標為設計 px，浮點） ----
const roundRect = (x0, y0, x1, y1, r) => (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const cx = Math.min(Math.max(x, x0 + r), x1 - r);
    const cy = Math.min(Math.max(y, y0 + r), y1 - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
const circle = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
const ring = (cx, cy, r, w) => (x, y) => {
    const d = Math.hypot(x - cx, y - cy);
    return d <= r + w / 2 && d >= r - w / 2;
};
const segment = (ax, ay, bx, by, w) => (x, y) => {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - (ax + t * dx), y - (ay + t * dy)) <= w / 2;
};
const polyline = (pts, w) => (x, y) => {
    for (let i = 0; i < pts.length - 1; i++) {
        if (segment(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w)(x, y)) return true;
    }
    return false;
};
const polygon = (pts) => (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
};
const union = (...fs) => (x, y) => fs.some((f) => f(x, y));
const minus = (a, b) => (x, y) => a(x, y) && !b(x, y);
const pill = (x0, y0, x1, y1) => roundRect(x0, y0, x1, y1, (y1 - y0) / 2);
const star = (cx, cy, R, r) => {
    const pts = [];
    for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? R : r;
        pts.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
    }
    return polygon(pts);
};
const border = (outer, inset) => minus(outer, inset);

// ---- 繪圖 ----
/** 把形狀以 color 疊在 buf 上（source-over，超取樣覆蓋率）。buf 寬高為輸出像素。 */
function paint(buf, W, H, shape, color, alpha = 1) {
    for (let py = 0; py < H; py++) {
        for (let px = 0; px < W; px++) {
            let hit = 0;
            for (let sy = 0; sy < SS; sy++) {
                for (let sx = 0; sx < SS; sx++) {
                    const x = (px + (sx + 0.5) / SS) / K;
                    const y = (py + (sy + 0.5) / SS) / K;
                    if (shape(x, y)) hit++;
                }
            }
            if (!hit) continue;
            const a = (hit / (SS * SS)) * alpha;
            const o = (py * W + px) * 4;
            const da = buf[o + 3] / 255;
            const oa = a + da * (1 - a);
            for (let c = 0; c < 3; c++) {
                buf[o + c] = Math.round((color[c] * a + buf[o + c] * da * (1 - a)) / (oa || 1));
            }
            buf[o + 3] = Math.round(oa * 255);
        }
    }
}

/**
 * 件定義。w/h 為設計 px；slice: 'nine' | 'capsule' | null；
 * draw(buf, W, H) 以輸出像素尺寸（design × K）繪製。
 */
const P = (name, w, h, draw, slice = null, extra = {}) => ({ name, w, h, draw, slice, ...extra });
/** 九宮格：邊長 s（design px），中間可拉伸 8px。 */
const nineSize = (s) => ({ insetDesign: (s - STRETCH) / 2 });
/** 膠囊：高 h，寬 h+8；左右圓角，中間 8px 可拉伸。 */
const capsuleW = (h) => h + STRETCH;

const PIECES = [
    // 先生補位（10）
    P('tab_bg', 64, 64, (d) => {
        paint(d, 128, 128, roundRect(0, 0, 64, 64, 10), C.gold);
        paint(d, 128, 128, roundRect(2, 2, 62, 62, 8), C.paper);
    }, 'nine', nineSize(64)),
    P('spec_tag', capsuleW(24), 24, (d) => paint(d, 64, 48, pill(0, 0, capsuleW(24), 24), C.red), 'capsule'),
    P('r_badge', 28, 28, (d) => paint(d, 56, 56, circle(14, 14, 14), C.brown)),
    P('grade_frame_b', 64, 64, (d) => {
        paint(d, 128, 128, roundRect(0, 0, 64, 64, 8), C.brown);
        paint(d, 128, 128, roundRect(2, 2, 62, 62, 6), C.paper);
    }, 'nine', nineSize(64)),
    P('bar_track', capsuleW(14), 14, (d) => paint(d, 44, 28, pill(0, 0, capsuleW(14), 14), C.bar), 'capsule'),
    P('bar_fill', capsuleW(14), 14, (d) => paint(d, 44, 28, pill(0, 0, capsuleW(14), 14), C.fill), 'capsule'),
    P('value_box', 64, 64, (d) => {
        paint(d, 128, 128, roundRect(0, 0, 64, 64, 6), C.dash);
        paint(d, 128, 128, roundRect(1, 1, 63, 63, 5), C.cream);
    }, 'nine', nineSize(64)),
    P('lowest_tag', capsuleW(20), 20, (d) => paint(d, 56, 40, pill(0, 0, capsuleW(20), 20), C.ink), 'capsule'),
    // 虛線框：不切片、保留原尺寸（拉伸會變形）
    P('dash_frame', 120, 60, (d) => {
        const dash = (x, y) => Math.floor((x + y) / 4) % 2 === 0;
        const outer = roundRect(0, 0, 120, 60, 8);
        const inner = roundRect(1.5, 1.5, 118.5, 58.5, 7);
        paint(d, 240, 120, (x, y) => border(outer, inner)(x, y) && dash(x, y), C.dash);
    }, null),
    P('help_icon', 24, 24, (d) => {
        paint(d, 48, 48, circle(12, 12, 12), C.brown);
        paint(d, 48, 48, union(
            ring(12, 9, 4, 2.2),
            segment(12, 13, 12, 15, 2.2),
            circle(12, 18.5, 1.4),
        ), C.white);
    }),
    // 情報與糧倉（4）
    P('card_bg', 112, 112, (d) => {
        paint(d, 224, 224, roundRect(0, 0, 112, 112, 10), C.gold);
        paint(d, 224, 224, roundRect(2, 2, 110, 110, 8), C.paper);
    }, 'nine', nineSize(112)),
    P('info_bar_track', capsuleW(14), 14, (d) => paint(d, 44, 28, pill(0, 0, capsuleW(14), 14), C.bar), 'capsule'),
    P('info_bar_fill', capsuleW(14), 14, (d) => paint(d, 44, 28, pill(0, 0, capsuleW(14), 14), C.fill), 'capsule'),
    P('check_badge', 20, 20, (d) => {
        paint(d, 40, 40, circle(10, 10, 10), C.brown);
        paint(d, 40, 40, polyline([[5, 10.5], [8.5, 14], [15, 6]], 2.4), C.white);
    }),
    // 存檔同步與帳號（11）
    P('spin_ring', 24, 24, (d) => {
        // 3/4 圈：角度 -90°～180°
        const arc = (x, y) => {
            const a = Math.atan2(y - 12, x - 12);
            return a >= -Math.PI / 2 && a <= Math.PI;
        };
        paint(d, 48, 48, (x, y) => ring(12, 12, 9, 3)(x, y) && arc(x, y), C.brown);
    }),
    P('warn_ring', 24, 24, (d) => {
        paint(d, 48, 48, circle(12, 12, 12), C.red);
        paint(d, 48, 48, union(segment(12, 6, 12, 14, 2.6), circle(12, 18, 1.6)), C.white);
    }),
    P('reconnect_capsule', capsuleW(36), 36, (d) => paint(d, 88, 72, pill(0, 0, capsuleW(36), 36), C.dark), 'capsule'),
    P('cloud', 32, 20, (d) => paint(d, 64, 40, union(
        circle(10, 12, 6), circle(18, 9, 7), circle(24, 13, 5),
        roundRect(6, 11, 27, 18, 3.5),
    ), C.brown)),
    P('dot_red', 12, 12, (d) => paint(d, 24, 24, circle(6, 6, 6), C.red)),
    P('new_tag', capsuleW(20), 20, (d) => paint(d, 56, 40, pill(0, 0, capsuleW(20), 20), C.gold), 'capsule'),
    P('save_card_gold', 112, 112, (d) => {
        paint(d, 224, 224, roundRect(0, 0, 112, 112, 10), C.goldDeep);
        paint(d, 224, 224, roundRect(2, 2, 110, 110, 8), C.on);
    }, 'nine', nineSize(112)),
    P('count_badge', 24, 24, (d) => paint(d, 48, 48, circle(12, 12, 12), C.brown)),
    P('check_mark', 16, 16, (d) => paint(d, 32, 32, polyline([[3, 8.5], [6.5, 12], [13, 4.5]], 2.6), C.brown)),
    P('input_box', 64, 64, (d) => {
        paint(d, 128, 128, roundRect(0, 0, 64, 64, 6), C.dash);
        paint(d, 128, 128, roundRect(1.5, 1.5, 62.5, 62.5, 5), C.white);
    }, 'nine', nineSize(64)),
    P('popup_card', 112, 112, (d) => {
        paint(d, 224, 224, roundRect(0, 0, 112, 112, 12), C.brown);
        paint(d, 224, 224, roundRect(2, 2, 110, 110, 10), C.paper);
    }, 'nine', nineSize(112)),
    // 占位（向量，待 Codex 正式圖替換）
    P('ph_arrow_up', 16, 16, (d) => paint(d, 32, 32, polyline([[3, 10], [8, 4], [13, 10]], 2.4), C.brown), null, { placeholder: true }),
    P('ph_arrow_down', 16, 16, (d) => paint(d, 32, 32, polyline([[3, 6], [8, 12], [13, 6]], 2.4), C.brown), null, { placeholder: true }),
    P('ph_siege', 24, 24, (d) => paint(d, 48, 48, union(
        roundRect(3, 9, 21, 21, 1.5),
        roundRect(3, 4, 7, 9, 0.5), roundRect(10, 4, 14, 9, 0.5), roundRect(17, 4, 21, 9, 0.5),
    ), C.dark), null, { placeholder: true }),
    P('ph_disaster', 24, 24, (d) => paint(d, 48, 48, polygon([[14, 2], [4, 14], [11, 14], [8, 22], [20, 9], [13, 9], [17, 2]]), C.red), null, { placeholder: true }),
    P('ph_harvest', 24, 24, (d) => paint(d, 48, 48, union(
        segment(12, 22, 12, 6, 1.8),
        circle(8, 9, 2.2), circle(16, 9, 2.2), circle(12, 5, 2.2),
        circle(8, 14, 2.2), circle(16, 14, 2.2),
    ), C.goldDeep), null, { placeholder: true }),
    // 頂欄資源圖示占位（64×64 色塊，圖到了直接換；名稱即 json frames 的 key）
    P('res_grain', 64, 64, (d) => paint(d, 128, 128, roundRect(0, 0, 64, 64, 8), C.grainBlock), null, { placeholder: true }),
    P('res_gold', 64, 64, (d) => paint(d, 128, 128, roundRect(0, 0, 64, 64, 8), C.goldBlock), null, { placeholder: true }),
    P('res_silver', 64, 64, (d) => paint(d, 128, 128, roundRect(0, 0, 64, 64, 8), C.silverBlock), null, { placeholder: true }),
];

/** 外擴：alpha 為 0 的像素，若 2px 內有不透明像素，RGB 取最近者；alpha 不變。 */
function bleedRgb(buf, W, H) {
    const src = Buffer.from(buf);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const o = (y * W + x) * 4;
            if (src[o + 3] !== 0) continue;
            let best = -1, bestD = Infinity;
            for (let dy = -BLEED; dy <= BLEED; dy++) {
                for (let dx = -BLEED; dx <= BLEED; dx++) {
                    const nx = x + dx, ny = y + dy;
                    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                    const d = dx * dx + dy * dy;
                    if (d > BLEED * BLEED || d === 0) continue;
                    if (src[(ny * W + nx) * 4 + 3] === 0) continue;
                    if (d < bestD) { bestD = d; best = (ny * W + nx) * 4; }
                }
            }
            if (best >= 0) { buf[o] = src[best]; buf[o + 1] = src[best + 1]; buf[o + 2] = src[best + 2]; }
        }
    }
}

/**
 * 既有正式格（非占位）保留像素：重跑產生器時不蓋回占位（如 res_grain/res_gold/res_silver，
 * 來源 Codex 待審圖，PROG-2-12786）。尺寸不變，故裝箱版面與其他格不動。
 */
function existingRealPieces(outDir) {
    const kept = new Map();
    const manifestPath = path.join(outDir, `${PREFIX}.json`);
    const sheetPath = path.join(outDir, `${PREFIX}_1.png`);
    if (!fs.existsSync(manifestPath) || !fs.existsSync(sheetPath)) return kept;
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const sheet = PNG.sync.read(fs.readFileSync(sheetPath));
    for (const [name, f] of Object.entries(manifest.frames || {})) {
        if (f.placeholder || f.sheet !== `${PREFIX}_1.png`) continue;
        const buf = Buffer.alloc(f.w * f.h * 4);
        for (let y = 0; y < f.h; y++) {
            const s = ((f.y + y) * sheet.width + f.x) * 4;
            sheet.data.copy(buf, y * f.w * 4, s, s + f.w * 4);
        }
        kept.set(name, { W: f.w, H: f.h, buf });
    }
    return kept;
}

/** 渲染一件：design×K 後加 BLEED 外擴邊，回傳寬高與像素。 */
function renderPiece(p) {
    const W0 = p.w * K, H0 = p.h * K;
    const base = Buffer.alloc(W0 * H0 * 4);
    p.draw(base, W0, H0);
    const W = W0 + BLEED * 2, H = H0 + BLEED * 2;
    const buf = Buffer.alloc(W * H * 4);
    for (let y = 0; y < H0; y++) {
        base.copy(buf, ((y + BLEED) * W + BLEED) * 4, y * W0 * 4, (y + 1) * W0 * 4);
    }
    bleedRgb(buf, W, H);
    return { W, H, buf, W0, H0 };
}

/** 切片 insets（輸出像素，已含外擴偏移）。 */
function insetsOf(p) {
    if (p.slice === 'nine') {
        const i = p.insetDesign * K + BLEED;
        return [i, i, i, i];
    }
    if (p.slice === 'capsule') {
        const side = (p.h / 2) * K + BLEED;
        return [side, side, 0, 0];
    }
    return null;
}

/**
 * MaxRects（BSSF）單張裝箱：面積大→小排序；每件留 PAD。
 * ui-atlas-plan.js 的 shelf 裝箱在 77% 使用率時會分成兩張，故此處另用 MaxRects。
 * 只裝一張；裝不下回傳 failed（不自動加大）。
 */
function packSingle(items, sheetW, sheetH) {
    let free = [{ x: 0, y: 0, w: sheetW, h: sheetH }];
    const placed = [];
    const failed = [];
    const order = [...items].sort((a, b) => b.w * b.h - a.w * a.h || a.rel.localeCompare(b.rel));
    for (const it of order) {
        const w = it.w + PAD, h = it.h + PAD;
        let best = null;
        for (const r of free) {
            if (w > r.w || h > r.h) continue;
            const score = Math.min(r.w - w, r.h - h);
            if (!best || score < best.score) best = { r, score };
        }
        if (!best) { failed.push(it.rel); continue; }
        const px = best.r.x, py = best.r.y;
        placed.push({ rel: it.rel, sheet: 1, x: px, y: py, w: it.w, h: it.h });
        const next = [];
        for (const r of free) {
            if (px >= r.x + r.w || px + w <= r.x || py >= r.y + r.h || py + h <= r.y) { next.push(r); continue; }
            if (px > r.x) next.push({ x: r.x, y: r.y, w: px - r.x, h: r.h });
            if (px + w < r.x + r.w) next.push({ x: px + w, y: r.y, w: r.x + r.w - (px + w), h: r.h });
            if (py > r.y) next.push({ x: r.x, y: r.y, w: r.w, h: py - r.y });
            if (py + h < r.y + r.h) next.push({ x: r.x, y: py + h, w: r.w, h: r.y + r.h - (py + h) });
        }
        free = next.filter((a, i) => !next.some((b, j) => j !== i && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h && !(a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && j > i)));
    }
    return { sheets: placed.length ? [0] : [], placed, failed };
}

/** 既有 .meta 的 uuid 保留，避免每次重產。 */
function uuidFromExisting(metaPath) {
    if (fs.existsSync(metaPath)) {
        const m = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
        if (m.uuid) return m.uuid;
    }
    return crypto.randomUUID();
}

function run(argv) {
    const dry = argv.includes('--dry-run');
    const oi = argv.indexOf('--out');
    const outDir = path.resolve(ROOT, oi >= 0 && argv[oi + 1] ? argv[oi + 1] : DEFAULT_OUT);

    // 既有正式格不被占位覆寫（見 existingRealPieces）
    const real = existingRealPieces(outDir);
    const rendered = PIECES.map((p) => {
        const k = real.get(p.name);
        return k ? { p, kept: true, ...k } : { p, kept: false, ...renderPiece(p) };
    });
    const items = rendered.map((r) => ({ rel: r.p.name, w: r.W, h: r.H }));
    const packed = packSingle(items, SHEET_W, SHEET_H);
    if (packed.failed.length) {
        console.error(`圖集 ${SHEET_W}×${SHEET_H} 裝不下：${packed.failed.join(', ')}`);
        return 1;
    }

    const byName = Object.fromEntries(rendered.map((r) => [r.p.name, r]));
    const canvas = Buffer.alloc(SHEET_W * SHEET_H * 4);
    const frames = {};
    for (const pl of packed.placed) {
        const r = byName[pl.rel];
        for (let y = 0; y < r.H; y++) {
            r.buf.copy(canvas, ((pl.y + y) * SHEET_W + pl.x) * 4, y * r.W * 4, (y + 1) * r.W * 4);
        }
        const f = { sheet: `${PREFIX}_1.png`, x: pl.x, y: pl.y, w: r.W, h: r.H };
        const ins = insetsOf(r.p);
        if (ins) f.insets = ins;
        if (r.p.placeholder && !r.kept) f.placeholder = true;
        frames[r.p.name] = f;
    }

    const used = Object.values(frames);
    const px = used.reduce((s, f) => s + f.w * f.h, 0);
    const usedPct = +((px / (SHEET_W * SHEET_H)) * 100).toFixed(1);
    console.log(`v66 小件：${PIECES.length} 件（占位 ${PIECES.filter((p) => p.placeholder).length}），1 張圖集，${SHEET_W}×${SHEET_H}，使用率 ${usedPct}%`);
    if (dry) return 0;

    fs.mkdirSync(outDir, { recursive: true });
    const name = `${PREFIX}_1.png`;
    const png = new PNG({ width: SHEET_W, height: SHEET_H });
    canvas.copy(png.data);
    const buf = PNG.sync.write(png);
    fs.writeFileSync(path.join(outDir, name), buf);
    const pngMetaPath = path.join(outDir, `${name}.meta`);
    const pngUuid = uuidFromExisting(pngMetaPath);
    const meta = metaFor(pngUuid, name, pngUuid.replace(/-/g, '').slice(0, 5));
    applyToMeta(meta, true);
    fs.writeFileSync(pngMetaPath, JSON.stringify(meta, null, 2) + '\n');

    const manifest = {
        sheetWidth: SHEET_W, sheetHeight: SHEET_H, pad: PAD, group: 'v66-flow', scale: K, bleed: BLEED, stretch: STRETCH,
        sheets: [{ file: name, width: SHEET_W, height: SHEET_H, images: used.length, usedPct }],
        frames,
    };
    fs.writeFileSync(path.join(outDir, `${PREFIX}.json`), JSON.stringify(manifest, null, 2) + '\n');
    const jsonMetaPath = path.join(outDir, `${PREFIX}.json.meta`);
    const jsonMeta = {
        ver: '2.0.1', importer: 'json', imported: true, uuid: uuidFromExisting(jsonMetaPath),
        files: ['.json'], subMetas: {}, userData: {},
    };
    fs.writeFileSync(jsonMetaPath, JSON.stringify(jsonMeta, null, 2) + '\n');

    const dirMeta = { ver: '1.2.0', importer: 'directory', imported: true, uuid: crypto.randomUUID(), files: [], subMetas: {}, userData: {} };
    const dirMetaPath = path.join(path.dirname(outDir), path.basename(outDir) + '.meta');
    if (!fs.existsSync(dirMetaPath)) fs.writeFileSync(dirMetaPath, JSON.stringify(dirMeta, null, 2) + '\n');
    console.log(`已寫入 ${path.relative(ROOT, outDir)}`);
    return 0;
}

module.exports = { PIECES, renderPiece, packSingle, run, insetsOf, SHEET_W, SHEET_H, STRETCH, BLEED };

if (require.main === module) {
    process.exitCode = run(process.argv);
}
