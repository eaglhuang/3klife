'use strict';
// 大頭裁切（通用）：從武將 Q 版全身圖裁出頭部，輸出正方形 PNG。
// 規則（每位武將相同，不逐張手調）：
//   1. 頭部帶 = 圖的上方 band 比例（預設 0.45）；top 為帶的起點比例（預設 0）。
//   2. 帶內不透明像素（alpha >= 16）的水平中位數 = cx（中位數不受細長武器拉偏）。
//   3. 正方形邊長 = min(帶高, 圖寬)；水平位置以 cx 為中心，夾在圖內（不補透明）。
//   4. 超取樣雙線性縮放到 size×size（預設 256），色彩以 premultiplied alpha 平均。
// 邊緣檢查：正方形上方 zone 比例（預設 0.5，即頭部區）的左、右邊若不是圖的邊界，且該段不透明像素比例 > edgeTol（預設 0.01），
//   標為「不乾淨」（頭或武器被切）。底邊是肩線，預期會切，不計入。
// 用法：
//   node tools_node/bighead-crop.js <武將id或圖檔路徑> [--out 檔案] [--size 256] [--band 0.45] [--top 0]
//   node tools_node/bighead-crop.js --batch id1,id2,... --out-dir 目錄 [--sheet 預覽.png] [--size 256] [--band 0.45]
// 武將 id 以底線或連字號皆可，預設讀 assets/resources/sprites/generals/chibi/<id>_chibi.png。
// 只用 pngjs（已在 package.json 內）。

const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const DEFAULTS = { size: 256, band: 0.45, top: 0, zone: 0.5, edgeTol: 0.01 };
const ALPHA_MIN = 16;
const CHIBI_DIR = path.join(__dirname, '..', 'assets', 'resources', 'sprites', 'generals', 'chibi');

function resolveSource(arg) {
    if (/[\\/]/.test(arg) || /\.png$/i.test(arg)) return path.resolve(arg);
    return path.join(CHIBI_DIR, arg.replace(/-/g, '_') + '_chibi.png');
}

function readPng(file) {
    return PNG.sync.read(fs.readFileSync(file));
}

function writePng(png, file) {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    fs.writeFileSync(file, PNG.sync.write(png));
}

function cropHead(png, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    const W = png.width;
    const H = png.height;
    const d = png.data;
    const alphaAt = (x, y) => d[(y * W + x) * 4 + 3];

    const bandTop = Math.round(o.top * H);
    const bandBot = Math.min(H, bandTop + Math.round(o.band * H));
    const bandH = bandBot - bandTop;

    const xs = [];
    for (let y = bandTop; y < bandBot; y++) {
        for (let x = 0; x < W; x++) {
            if (alphaAt(x, y) >= ALPHA_MIN) xs.push(x);
        }
    }
    if (xs.length === 0) throw new Error('頭部帶內沒有不透明像素（檢查 band / top 參數）');
    xs.sort((p, q) => p - q);

    const side = Math.min(bandH, W);
    const cx = xs[Math.floor(xs.length / 2)] + 0.5;
    let x0 = Math.round(cx - side / 2);
    x0 = Math.max(0, Math.min(W - side, x0));
    const y0 = bandTop;

    const zoneH = Math.max(1, Math.round(o.zone * side));
    const colRatio = (x) => {
        let n = 0;
        for (let y = y0; y < y0 + zoneH; y++) if (alphaAt(x, y) >= ALPHA_MIN) n++;
        return n / zoneH;
    };
    const edge = {};
    if (x0 > 0) edge.left = colRatio(x0);
    if (x0 + side < W) edge.right = colRatio(x0 + side - 1);
    const dirty = Object.keys(edge).filter((k) => edge[k] > o.edgeTol);

    // 取樣：以像素中心對齊，超取樣 k×k，premultiplied 平均
    const lo = x0;
    const hiX = x0 + side - 1;
    const loY = y0;
    const hiY = y0 + side - 1;
    const px = (x, y) => {
        const i = (y * W + x) * 4;
        const a = d[i + 3];
        return [d[i] * a, d[i + 1] * a, d[i + 2] * a, a];
    };
    const bilinear = (fx, fy) => {
        const xi = Math.floor(fx);
        const yi = Math.floor(fy);
        const tx = fx - xi;
        const ty = fy - yi;
        const xa = Math.max(lo, Math.min(hiX, xi));
        const xb = Math.max(lo, Math.min(hiX, xi + 1));
        const ya = Math.max(loY, Math.min(hiY, yi));
        const yb = Math.max(loY, Math.min(hiY, yi + 1));
        const p00 = px(xa, ya);
        const p10 = px(xb, ya);
        const p01 = px(xa, yb);
        const p11 = px(xb, yb);
        const w00 = (1 - tx) * (1 - ty);
        const w10 = tx * (1 - ty);
        const w01 = (1 - tx) * ty;
        const w11 = tx * ty;
        return [0, 1, 2, 3].map((c) => p00[c] * w00 + p10[c] * w10 + p01[c] * w01 + p11[c] * w11);
    };

    const size = o.size;
    const out = new PNG({ width: size, height: size });
    const k = Math.max(1, Math.ceil(side / size));
    const step = side / size;
    for (let dy = 0; dy < size; dy++) {
        for (let dx = 0; dx < size; dx++) {
            let sr = 0, sg = 0, sb = 0, sa = 0;
            for (let sy = 0; sy < k; sy++) {
                for (let sx = 0; sx < k; sx++) {
                    const fx = x0 + (dx + (sx + 0.5) / k) * step - 0.5;
                    const fy = y0 + (dy + (sy + 0.5) / k) * step - 0.5;
                    const p = bilinear(fx, fy);
                    sr += p[0]; sg += p[1]; sb += p[2]; sa += p[3];
                }
            }
            const n = k * k;
            const a = sa / n;
            const j = (dy * size + dx) * 4;
            if (sa > 0) {
                out.data[j] = Math.round(sr / sa);
                out.data[j + 1] = Math.round(sg / sa);
                out.data[j + 2] = Math.round(sb / sa);
            }
            out.data[j + 3] = Math.round(a);
        }
    }

    return {
        png: out,
        box: { x0, y0, side, srcW: W, srcH: H, bandTop, bandBot, cx: Math.round(cx) },
        clamped: x0 !== Math.round(cx - side / 2),
        edge,
        dirty,
        edgeClean: dirty.length === 0,
    };
}

// 5×7 點陣字（只給預覽標籤用）：每列 5 字元，列以 | 分隔，# 為點。
const GLYPHS = {
    a: '.....|.....|.###.|....#|.####|#...#|.####',
    b: '#....|#....|####.|#...#|#...#|#...#|####.',
    c: '.....|.....|.####|#....|#....|#....|.####',
    d: '....#|....#|.####|#...#|#...#|#...#|.####',
    e: '.....|.....|.###.|#...#|#####|#....|.####',
    f: '..##.|.#..#|.#...|####.|.#...|.#...|.#...',
    g: '.....|.####|#...#|#...#|.####|....#|.###.',
    h: '#....|#....|####.|#...#|#...#|#...#|#...#',
    i: '..#..|.....|.##..|..#..|..#..|..#..|.###.',
    j: '...#.|.....|..##.|...#.|...#.|#..#.|.##..',
    k: '#....|#..#.|#.#..|##...|#.#..|#..#.|#...#',
    l: '.##..|..#..|..#..|..#..|..#..|..#..|.###.',
    m: '.....|.....|##.#.|#.#.#|#.#.#|#...#|#...#',
    n: '.....|.....|####.|#...#|#...#|#...#|#...#',
    o: '.....|.....|.###.|#...#|#...#|#...#|.###.',
    p: '.....|####.|#...#|#...#|####.|#....|#....',
    q: '.....|.....|.####|#...#|#...#|.####|....#',
    r: '.....|.....|#.##.|##..#|#....|#....|#....',
    s: '.....|.....|.####|#....|.###.|....#|####.',
    t: '.#...|.#...|####.|.#...|.#...|.#..#|..##.',
    u: '.....|.....|#...#|#...#|#...#|#..##|.##.#',
    v: '.....|.....|#...#|#...#|#...#|.#.#.|..#..',
    w: '.....|.....|#...#|#...#|#.#.#|#.#.#|.#.#.',
    x: '.....|.....|#...#|.#.#.|..#..|.#.#.|#...#',
    y: '.....|#...#|#...#|.####|....#|...#.|.##..',
    z: '.....|.....|#####|...#.|..#..|.#...|#####',
    0: '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.',
    1: '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
    2: '.###.|#...#|....#|...#.|..#..|.#...|#####',
    3: '#####|...#.|..#..|...#.|....#|#...#|.###.',
    4: '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.',
    5: '#####|#....|####.|....#|....#|#...#|.###.',
    6: '..##.|.#...|#....|####.|#...#|#...#|.###.',
    7: '#####|....#|...#.|..#..|.#...|.#...|.#...',
    8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.',
    9: '.###.|#...#|#...#|.####|....#|...#.|.##..',
    _: '.....|.....|.....|.....|.....|.....|#####',
    '-': '.....|.....|.....|.###.|.....|.....|.....',
};

function drawText(png, x, y, text, scale, color) {
    let cx = x;
    for (const ch of text) {
        const g = GLYPHS[ch];
        if (g) {
            const rows = g.split('|');
            for (let r = 0; r < 7; r++) {
                for (let c = 0; c < 5; c++) {
                    if (rows[r][c] !== '#') continue;
                    for (let sy = 0; sy < scale; sy++) {
                        for (let sx = 0; sx < scale; sx++) {
                            setPx(png, cx + c * scale + sx, y + r * scale + sy, color);
                        }
                    }
                }
            }
        }
        cx += 6 * scale;
    }
}

function setPx(png, x, y, color) {
    if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
    const j = (y * png.width + x) * 4;
    png.data[j] = color[0];
    png.data[j + 1] = color[1];
    png.data[j + 2] = color[2];
    png.data[j + 3] = 255;
}

// items: [{ id, png, dirty }]；背景用深灰，讓透明邊緣看得見；不乾淨的格子加紅框。
function buildSheet(items, opts) {
    const o = Object.assign({ cell: 256, label: 28, gap: 8, scale: 2 }, opts || {});
    const n = items.length;
    const W = n * o.cell + (n + 1) * o.gap;
    const H = o.cell + o.label + 2 * o.gap;
    const sheet = new PNG({ width: W, height: H });
    for (let i = 0; i < sheet.data.length; i += 4) {
        sheet.data[i] = 43;
        sheet.data[i + 1] = 43;
        sheet.data[i + 2] = 43;
        sheet.data[i + 3] = 255;
    }
    items.forEach((it, idx) => {
        const ox = o.gap + idx * (o.cell + o.gap);
        const oy = o.gap;
        const src = it.png;
        for (let y = 0; y < src.height && y < o.cell; y++) {
            for (let x = 0; x < src.width && x < o.cell; x++) {
                const si = (y * src.width + x) * 4;
                const a = src.data[si + 3] / 255;
                const di = ((oy + y) * W + (ox + x)) * 4;
                for (let c = 0; c < 3; c++) {
                    sheet.data[di + c] = Math.round(src.data[si + c] * a + sheet.data[di + c] * (1 - a));
                }
            }
        }
        if (it.dirty) {
            const red = [220, 40, 40];
            for (let t = 0; t < 4; t++) {
                for (let x = ox - 4; x < ox + o.cell + 4; x++) {
                    setPx(sheet, x, oy - 4 + t, red);
                    setPx(sheet, x, oy + o.cell + 0 + t, red);
                }
                for (let y = oy - 4; y < oy + o.cell + 4; y++) {
                    setPx(sheet, ox - 4 + t, y, red);
                    setPx(sheet, ox + o.cell + t, y, red);
                }
            }
        }
        drawText(sheet, ox + 4, oy + o.cell + 6, it.id, o.scale, [240, 240, 240]);
    });
    return sheet;
}

function parseArgs(argv) {
    const flags = {};
    const pos = [];
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a.startsWith('--')) {
            flags[a.slice(2)] = argv[i + 1];
            i++;
        } else {
            pos.push(a);
        }
    }
    return { flags, pos };
}

function optsFrom(flags) {
    return {
        size: flags.size ? Number(flags.size) : DEFAULTS.size,
        band: flags.band ? Number(flags.band) : DEFAULTS.band,
        top: flags.top ? Number(flags.top) : DEFAULTS.top,
        zone: flags.zone ? Number(flags.zone) : DEFAULTS.zone,
        edgeTol: flags['edge-tol'] ? Number(flags['edge-tol']) : DEFAULTS.edgeTol,
    };
}

function idOf(arg) {
    return path.basename(arg).replace(/_chibi\.png$/i, '').replace(/\.png$/i, '').replace(/-/g, '_');
}

function describe(id, r, out) {
    const b = r.box;
    const flag = r.edgeClean ? '乾淨' : '不乾淨(' + r.dirty.join(',') + ')';
    return `${id}\tsrc=${b.srcW}x${b.srcH}\tband=${b.bandTop}-${b.bandBot}\tcx=${b.cx}\tx0=${b.x0}${r.clamped ? '(夾)' : ''}\tside=${b.side}\t${flag}\t→ ${out || ''}`;
}

function main(argv) {
    const { flags, pos } = parseArgs(argv);
    const o = optsFrom(flags);
    if (flags.batch) {
        const ids = String(flags.batch).split(',').map((s) => s.trim()).filter(Boolean);
        const outDir = flags['out-dir'];
        if (!outDir) throw new Error('--batch 需要 --out-dir');
        const items = [];
        for (const id of ids) {
            const src = resolveSource(id);
            const r = cropHead(readPng(src), o);
            const file = path.join(outDir, `${idOf(id)}-head-${o.size}.png`);
            writePng(r.png, file);
            items.push({ id: idOf(id), png: r.png, dirty: !r.edgeClean });
            console.log(describe(idOf(id), r, file));
        }
        if (flags.sheet) {
            writePng(buildSheet(items), flags.sheet);
            console.log('sheet → ' + flags.sheet);
        }
        return;
    }
    if (pos.length < 1) {
        console.error('用法：node tools_node/bighead-crop.js <武將id或圖檔> [--out 檔案] [--size 256] [--band 0.45] [--top 0]');
        process.exitCode = 2;
        return;
    }
    const src = resolveSource(pos[0]);
    const r = cropHead(readPng(src), o);
    const out = flags.out || path.resolve(`${idOf(pos[0])}-head-${o.size}.png`);
    writePng(r.png, out);
    console.log(describe(idOf(pos[0]), r, out));
}

module.exports = { DEFAULTS, resolveSource, readPng, writePng, cropHead, buildSheet, idOf };

if (require.main === module) {
    try {
        main(process.argv.slice(2));
    } catch (e) {
        console.error('錯誤：' + e.message);
        process.exitCode = 1;
    }
}
