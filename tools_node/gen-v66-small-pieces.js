#!/usr/bin/env node
/**
 * gen-v66-small-pieces.js — v66 四組小件（29 張）程式產生＋1024 圖集（PROG-2-12785）。
 *
 * 不手繪：圓角框、進度條、標籤、虛線框、圓點等，依設計色票用向量描出（3×3 超取樣抗鋸齒）。
 * 尺寸：每件以 2 倍尺寸輸出（design px × 2）；九宮格件在 json 內記 insets（2 倍 px）。
 * 裝箱：MaxRects 單張（PAD 2）；1024×1024，裝不下即報錯（不自動加大）。
 * 輸出（預設 assets/resources/ui-atlas/v66-flow/）：
 *   v66_flow_atlas_<n>.png ＋ .meta（ASTC 6×6 設定沿用 street-atlas-astc.js 的 applyToMeta）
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
const SIZE = 1024;
const SS = 3; // 超取樣 3×3
const K = 2; // 輸出倍率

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
    petal: [0xd9, 0xa0, 0x8a],
    bump: [0xe8, 0xd7, 0xa6],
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
/** 框：外形減內縮形 */
const border = (outer, inset) => minus(outer, inset);

// ---- 繪圖 ----
/**
 * MaxRects（BSSF）單張裝箱：件面積大→小排序；每件以 PAD 留邊。
 * ui-atlas-plan.js 的 shelf 裝箱在 77%% 使用率時會分成兩張，故此處另用 MaxRects。
 * 只裝一張；裝不下回傳 failed（不自動加大）。
 */
const PAD = 2;
function packSingle(items, size) {
    let free = [{ x: 0, y: 0, w: size, h: size }];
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
    return { sheets: failed.length && !placed.length ? [] : [0], placed, failed };
}

/** 把形狀以 color 疊在 buf 上（source-over，超取樣覆蓋率）。 */
function paint(buf, W, H, shape, color, alpha = 1) {
    for (let py = 0; py < H; py++) {
        for (let px = 0; px < W; px++) {
            let hit = 0;
            for (let sy = 0; sy < SS; sy++) {
                for (let sx = 0; sx < SS; sx++) {
                    const x = ((px + (sx + 0.5) / SS) / K);
                    const y = ((py + (sy + 0.5) / SS) / K);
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

/** 九宮格件：design 寬高、插入距離（design px） */
const P = (name, w, h, draw, nine = null) => ({ name, w, h, draw, nine });

const PIECES = [
    // 先生補位（10）
    P('tab_bg', 120, 44, (d) => {
        const o = roundRect(0, 0, 120, 44, 10);
        paint(d, 240, 88, o, C.gold); paint(d, 240, 88, roundRect(2, 2, 118, 42, 8), C.paper);
    }, 10),
    P('spec_tag', 64, 24, (d) => paint(d, 128, 48, pill(0, 0, 64, 24), C.red), 12),
    P('r_badge', 28, 28, (d) => paint(d, 56, 56, circle(14, 14, 14), C.brown)),
    P('grade_frame_b', 72, 72, (d) => {
        paint(d, 144, 144, roundRect(0, 0, 72, 72, 8), C.brown);
        paint(d, 144, 144, roundRect(2, 2, 70, 70, 6), C.paper);
    }, 8),
    P('bar_track', 200, 14, (d) => paint(d, 400, 28, pill(0, 0, 200, 14), C.bar), 7),
    P('bar_fill', 200, 14, (d) => paint(d, 400, 28, pill(0, 0, 200, 14), C.fill), 7),
    P('value_box', 80, 40, (d) => {
        paint(d, 160, 80, roundRect(0, 0, 80, 40, 6), C.dash);
        paint(d, 160, 80, roundRect(1, 1, 79, 39, 5), C.cream);
    }, 6),
    P('lowest_tag', 48, 20, (d) => paint(d, 96, 40, pill(0, 0, 48, 20), C.ink), 10),
    P('dash_frame', 120, 60, (d) => {
        const dash = (x, y) => Math.floor((x + y) / 4) % 2 === 0;
        const outer = roundRect(0, 0, 120, 60, 8);
        const inner = roundRect(1.5, 1.5, 118.5, 58.5, 7);
        paint(d, 240, 120, (x, y) => border(outer, inner)(x, y) && dash(x, y), C.dash);
    }, 8),
    P('help_icon', 24, 24, (d) => {
        paint(d, 48, 48, circle(12, 12, 12), C.brown);
        paint(d, 48, 48, union(
            ring(12, 9, 4, 2.2),
            segment(12, 13, 12, 15, 2.2),
            circle(12, 18.5, 1.4),
        ), C.white);
    }),
    // 情報與糧倉（4）
    P('card_bg', 240, 64, (d) => {
        paint(d, 480, 128, roundRect(0, 0, 240, 64, 10), C.gold);
        paint(d, 480, 128, roundRect(2, 2, 238, 62, 8), C.paper);
    }, 10),
    P('info_bar_track', 200, 14, (d) => paint(d, 400, 28, pill(0, 0, 200, 14), C.bar), 7),
    P('info_bar_fill', 200, 14, (d) => paint(d, 400, 28, pill(0, 0, 200, 14), C.fill), 7),
    P('check_badge', 20, 20, (d) => {
        paint(d, 40, 40, circle(10, 10, 10), C.brown);
        paint(d, 40, 40, polyline([[5, 10.5], [8.5, 14], [15, 6]], 2.4), C.white);
    }),
    // 存檔同步與帳號（11）
    P('spin_ring', 24, 24, (d) => {
        // 3/4 圈：角度 0°～270°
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
    P('reconnect_capsule', 200, 36, (d) => paint(d, 400, 72, pill(0, 0, 200, 36), C.dark), 18),
    P('cloud', 32, 20, (d) => paint(d, 64, 40, union(
        circle(10, 12, 6), circle(18, 9, 7), circle(24, 13, 5),
        roundRect(6, 11, 27, 18, 3.5),
    ), C.brown)),
    P('dot_red', 12, 12, (d) => paint(d, 24, 24, circle(6, 6, 6), C.red)),
    P('new_tag', 52, 20, (d) => paint(d, 104, 40, pill(0, 0, 52, 20), C.gold), 10),
    P('save_card_gold', 240, 72, (d) => {
        paint(d, 480, 144, roundRect(0, 0, 240, 72, 10), C.goldDeep);
        paint(d, 480, 144, roundRect(2, 2, 238, 70, 8), C.on);
    }, 10),
    P('count_badge', 24, 24, (d) => paint(d, 48, 48, circle(12, 12, 12), C.brown)),
    P('check_mark', 16, 16, (d) => paint(d, 32, 32, polyline([[3, 8.5], [6.5, 12], [13, 4.5]], 2.6), C.brown)),
    P('input_box', 220, 40, (d) => {
        paint(d, 440, 80, roundRect(0, 0, 220, 40, 6), C.dash);
        paint(d, 440, 80, roundRect(1.5, 1.5, 218.5, 38.5, 5), C.white);
    }, 6),
    P('popup_card', 280, 200, (d) => {
        paint(d, 560, 400, roundRect(0, 0, 280, 200, 12), C.brown);
        paint(d, 560, 400, roundRect(2, 2, 278, 198, 10), C.paper);
    }, 12),
    // 結拜（4）
    P('incense_table', 240, 220, (d) => paint(d, 480, 440, union(
        roundRect(10, 60, 230, 90, 4),
        roundRect(30, 90, 210, 200, 3),
        roundRect(20, 200, 220, 215, 3),
    ), C.dark)),
    P('star', 16, 16, (d) => paint(d, 32, 32, star(8, 8.5, 7.5, 3.2), C.goldDeep)),
    P('bruise', 24, 24, (d) => {
        paint(d, 48, 48, circle(12, 12, 11), C.bump);
        paint(d, 48, 48, ring(12, 12, 10.5, 1.4), C.gold);
    }),
    P('petal', 12, 8, (d) => paint(d, 24, 16, (x, y) => ((x - 6) / 6) ** 2 + ((y - 4) / 4) ** 2 <= 1, C.petal)),
];

function renderPiece(p) {
    const W = p.w * K, H = p.h * K;
    const buf = Buffer.alloc(W * H * 4);
    p.draw(buf, W, H);
    return { W, H, buf };
}

function run(argv) {
    const dry = argv.includes('--dry-run');
    const oi = argv.indexOf('--out');
    const outDir = path.resolve(ROOT, oi >= 0 && argv[oi + 1] ? argv[oi + 1] : DEFAULT_OUT);

    const rendered = PIECES.map((p) => ({ p, ...renderPiece(p) }));
    const items = rendered.map((r) => ({ rel: r.p.name, w: r.W, h: r.H }));
    const packed = packSingle(items, SIZE);
    if (packed.failed.length) {
        console.error(`圖集 ${SIZE}×${SIZE} 裝不下：${packed.failed.join(', ')}`);
        return 1;
    }

    const byName = Object.fromEntries(rendered.map((r) => [r.p.name, r]));
    const canvas = packed.sheets.map(() => Buffer.alloc(SIZE * SIZE * 4));
    const frames = {};
    for (const pl of packed.placed) {
        const r = byName[pl.rel];
        const dst = canvas[pl.sheet - 1];
        for (let y = 0; y < r.H; y++) {
            r.buf.copy(dst, ((pl.y + y) * SIZE + pl.x) * 4, y * r.W * 4, (y + 1) * r.W * 4);
        }
        const file = `${PREFIX}_${pl.sheet}.png`;
        const f = { sheet: file, x: pl.x, y: pl.y, w: r.W, h: r.H };
        if (r.p.nine) f.insets = [r.p.nine * K, r.p.nine * K, r.p.nine * K, r.p.nine * K];
        frames[r.p.name] = f;
    }

    const sheetsOut = packed.sheets.map((_, i) => {
        const file = `${PREFIX}_${i + 1}.png`;
        const used = Object.values(frames).filter((f) => f.sheet === file);
        const px = used.reduce((s, f) => s + f.w * f.h, 0);
        return { file, size: SIZE, images: used.length, usedPct: +((px / (SIZE * SIZE)) * 100).toFixed(1) };
    });
    console.log(`v66 小件：${PIECES.length} 件，${packed.sheets.length} 張圖集，${SIZE}×${SIZE}`);
    for (const s of sheetsOut) console.log(`  ${s.file}：${s.images} 件，使用率 ${s.usedPct}%`);
    if (dry) return 0;

    fs.mkdirSync(outDir, { recursive: true });
    packed.sheets.forEach((_, i) => {
        const name = `${PREFIX}_${i + 1}.png`;
        const png = new PNG({ width: SIZE, height: SIZE });
        canvas[i].copy(png.data);
        const buf = PNG.sync.write(png);
        fs.writeFileSync(path.join(outDir, name), buf);
        const uuid = crypto.randomUUID();
        const meta = metaFor(uuid, name, uuid.replace(/-/g, '').slice(0, 5));
        applyToMeta(meta, true);
        fs.writeFileSync(path.join(outDir, `${name}.meta`), JSON.stringify(meta, null, 2) + '\n');
    });
    const manifest = { sheetSize: SIZE, pad: 2, group: 'v66-flow', scale: K, sheets: sheetsOut, frames };
    fs.writeFileSync(path.join(outDir, `${PREFIX}.json`), JSON.stringify(manifest, null, 2) + '\n');
    const jsonMeta = {
        ver: '2.0.1', importer: 'json', imported: true, uuid: crypto.randomUUID(),
        files: ['.json'], subMetas: {}, userData: {},
    };
    fs.writeFileSync(path.join(outDir, `${PREFIX}.json.meta`), JSON.stringify(jsonMeta, null, 2) + '\n');
    const dirMeta = { ver: '1.2.0', importer: 'directory', imported: true, uuid: crypto.randomUUID(), files: [], subMetas: {}, userData: {} };
    const dirMetaPath = path.join(path.dirname(outDir), path.basename(outDir) + '.meta');
    if (!fs.existsSync(dirMetaPath)) fs.writeFileSync(dirMetaPath, JSON.stringify(dirMeta, null, 2) + '\n');
    console.log(`已寫入 ${path.relative(ROOT, outDir)}`);
    return 0;
}

module.exports = { PIECES, renderPiece, packSingle, run, SIZE };

if (require.main === module) {
    process.exitCode = run(process.argv);
}
