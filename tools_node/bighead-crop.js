'use strict';
// 大頭裁切（以臉為準）：每位武將在 tools_node/bighead-faces.json 定一筆臉座標，裁切框由臉決定。
// 框規則（rules，可在 JSON 內調）：
//   1. 臉寬 faceW 佔方框邊長 55～60%（預設 0.575）。
//   2. 眼睛中心 eyeY 落在方框高度 50～55%（預設 0.525，從上緣量）。
//   3. 下巴 chinY 必須露出：落在眼睛下方，且不超過方框高度 95%（預設上限 0.95）。
//      下巴取「臉皮下緣」（鬍鬚下方的鬚線不算）；有長鬚的武將鬍尾超出框是預期內。
//   4. 框水平中心 = faceCx；框超出來源圖時夾回圖內（會標 clamped）。
//   5. 來源：src 為 "git 參考:路徑"（例 origin/art-review/codex:待審/…png，唯讀 git show）或本機檔案路徑。
//   6. 超取樣雙線性縮放到 size×size（預設 256），色彩以 premultiplied alpha 平均。
//   7. 殘影清理（縮放後）：alpha < alphaFloor（預設 24）清零；去背邊緣往內縮 erode 像素（預設 2）。
// 邊緣檢查：眼睛以上的區段，左右邊界若有不透明像素，標為「不乾淨」（髮飾或武器被切）。
// 用法：
//   node tools_node/bighead-crop.js <武將id> [--out 檔案] [--size 256]
//   node tools_node/bighead-crop.js --all --out-dir 目錄 [--sheet 預覽.png] [--bg 43,43,43]
// 只用 pngjs（已在 package.json 內）。

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { PNG } = require('pngjs');

const REPO_ROOT = path.join(__dirname, '..');
const FACES_JSON = path.join(__dirname, 'bighead-faces.json');
const ALPHA_MIN = 16;

function loadFaces(file) {
    return JSON.parse(fs.readFileSync(file || FACES_JSON, 'utf8'));
}

// 來源讀取：git 參考形式（ref:path）走 git show（唯讀，不切分支）；其餘為檔案路徑。
function readSourceBuffer(src) {
    if (/^[A-Za-z]:[\\/]/.test(src) || !src.includes(':')) {
        return fs.readFileSync(path.resolve(src));
    }
    const idx = src.indexOf(':');
    const ref = src.slice(0, idx);
    const rel = src.slice(idx + 1);
    return execFileSync('git', ['-C', REPO_ROOT, 'show', `${ref}:${rel}`], { maxBuffer: 1 << 27 });
}

function readPngFromSource(src) {
    return PNG.sync.read(readSourceBuffer(src));
}

function writePng(png, file) {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    fs.writeFileSync(file, PNG.sync.write(png));
}

// 依臉座標算裁切框（純幾何，不讀圖；測試可直接用）。
function planBox(face, W, H, rules) {
    const r = Object.assign({ faceW: 0.575, eye: 0.525, chinMax: 0.95 }, rules || {});
    const side = Math.round(face.faceW / r.faceW);
    let x0 = Math.round(face.faceCx - side / 2);
    let y0 = Math.round(face.eyeY - r.eye * side);
    const clamped = { x: false, y: false };
    if (x0 < 0 || x0 + side > W) { x0 = Math.max(0, Math.min(W - side, x0)); clamped.x = true; }
    if (y0 < 0 || y0 + side > H) { y0 = Math.max(0, Math.min(H - side, y0)); clamped.y = true; }
    return {
        x0,
        y0,
        side,
        clamped,
        faceRatio: face.faceW / side,
        eyeRatio: (face.eyeY - y0) / side,
        chinRatio: (face.chinY - y0) / side,
        chinMax: r.chinMax,
    };
}

// 殘影清理：alpha 低於門檻清零，再把去背邊緣往內縮 erode 像素；無 alpha 的像素顏色歸零。
function cleanEdges(png, opts) {
    const o = Object.assign({ alphaFloor: 24, erode: 2 }, opts || {});
    const W = png.width;
    const H = png.height;
    const d = png.data;
    let cleared = 0;
    for (let i = 3; i < d.length; i += 4) {
        if (d[i] > 0 && d[i] < o.alphaFloor) { d[i] = 0; cleared++; }
    }
    let eroded = 0;
    for (let k = 0; k < o.erode; k++) {
        const kill = [];
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const j = (y * W + x) * 4;
                if (d[j + 3] === 0) continue;
                const edge =
                    x === 0 || y === 0 || x === W - 1 || y === H - 1 ||
                    d[j - 4 + 3] === 0 || d[j + 4 + 3] === 0 ||
                    d[j - W * 4 + 3] === 0 || d[j + W * 4 + 3] === 0;
                if (edge) kill.push(j);
            }
        }
        for (const j of kill) { d[j + 3] = 0; eroded++; }
    }
    for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) { d[i] = 0; d[i + 1] = 0; d[i + 2] = 0; }
    }
    return { cleared, eroded };
}

// 半透明殘留比例：有 alpha 的像素中，alpha < 128 的比例。
function semiRatio(png) {
    let semi = 0;
    let any = 0;
    const d = png.data;
    for (let i = 3; i < d.length; i += 4) {
        if (d[i] > 0) { any++; if (d[i] < 128) semi++; }
    }
    return any ? semi / any : 0;
}

function cropHead(png, face, opts) {
    const o = Object.assign({ size: 256, rules: {}, alphaFloor: 24, erode: 2 }, opts || {});
    const W = png.width;
    const H = png.height;
    const d = png.data;
    const plan = planBox(face, W, H, o.rules);
    const { x0, y0, side } = plan;
    const alphaAt = (x, y) => d[(y * W + x) * 4 + 3];

    // 不乾淨檢查：眼睛以上的區段，左右邊界若有不透明像素（髮飾或武器被切）
    const zoneH = Math.max(1, Math.round(face.eyeY - y0));
    const colRatio = (x) => {
        let n = 0;
        for (let y = y0; y < y0 + zoneH; y++) if (alphaAt(x, y) >= ALPHA_MIN) n++;
        return n / zoneH;
    };
    const edge = {};
    if (x0 > 0) edge.left = colRatio(x0);
    if (x0 + side < W) edge.right = colRatio(x0 + side - 1);
    const dirty = Object.keys(edge).filter((k) => edge[k] > 0.01);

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
            const j = (dy * size + dx) * 4;
            if (sa > 0) {
                out.data[j] = Math.round(sr / sa);
                out.data[j + 1] = Math.round(sg / sa);
                out.data[j + 2] = Math.round(sb / sa);
            }
            out.data[j + 3] = Math.round(sa / (k * k));
        }
    }
    const semiBefore = semiRatio(out);
    const clean = cleanEdges(out, { alphaFloor: o.alphaFloor, erode: o.erode });
    const semiAfter = semiRatio(out);

    return {
        png: out,
        box: { x0, y0, side, srcW: W, srcH: H },
        plan,
        clean,
        semi: { before: semiBefore, after: semiAfter },
        edge,
        dirty,
        edgeClean: dirty.length === 0,
    };
}

// 5×7 點陣字（只給預覽標籤用）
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

function setPx(png, x, y, color) {
    if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
    const j = (y * png.width + x) * 4;
    png.data[j] = color[0];
    png.data[j + 1] = color[1];
    png.data[j + 2] = color[2];
    png.data[j + 3] = 255;
}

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

// items: [{ id, png, dirty }]；bg 預設深灰；不乾淨的格子加紅框。
function buildSheet(items, opts) {
    const o = Object.assign({ cell: 256, label: 28, gap: 8, scale: 2, bg: [43, 43, 43] }, opts || {});
    const n = items.length;
    const W = n * o.cell + (n + 1) * o.gap;
    const H = o.cell + o.label + 2 * o.gap;
    const sheet = new PNG({ width: W, height: H });
    for (let i = 0; i < sheet.data.length; i += 4) {
        sheet.data[i] = o.bg[0];
        sheet.data[i + 1] = o.bg[1];
        sheet.data[i + 2] = o.bg[2];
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
                    setPx(sheet, x, oy + o.cell + t, red);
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
        if (a === '--all') { flags.all = true; continue; }
        if (a.startsWith('--')) {
            flags[a.slice(2)] = argv[i + 1];
            i++;
        } else {
            pos.push(a);
        }
    }
    return { flags, pos };
}

function describe(id, r, out) {
    const p = r.plan;
    const flag = r.edgeClean ? '乾淨' : '不乾淨(' + r.dirty.join(',') + ')';
    const cl = p.clamped.x || p.clamped.y ? '(夾)' : '';
    return `${id}\tbox=${p.x0},${p.y0},${p.side}${cl}\tface=${p.faceRatio.toFixed(3)}\teye=${p.eyeRatio.toFixed(3)}\tchin=${p.chinRatio.toFixed(3)}\tsemi=${r.semi.before.toFixed(4)}->${r.semi.after.toFixed(4)}\t${flag}\t→ ${out || ''}`;
}

function runOne(face, rules, size, out) {
    const src = readPngFromSource(face.src);
    const r = cropHead(src, face, { size, rules });
    if (out) writePng(r.png, out);
    return r;
}

function main(argv) {
    const { flags, pos } = parseArgs(argv);
    const cfg = loadFaces();
    const rules = cfg.rules || {};
    const size = flags.size ? Number(flags.size) : (cfg.rules && cfg.rules.size) || 256;
    if (flags.all) {
        const outDir = flags['out-dir'];
        if (!outDir) throw new Error('--all 需要 --out-dir');
        const items = [];
        for (const id of Object.keys(cfg.generals)) {
            const out = path.join(outDir, `${id}-head-${size}.png`);
            const r = runOne(cfg.generals[id], rules, size, out);
            items.push({ id, png: r.png, dirty: !r.edgeClean });
            console.log(describe(id, r, out));
        }
        if (flags.sheet) {
            const bg = flags.bg ? flags.bg.split(',').map(Number) : [43, 43, 43];
            writePng(buildSheet(items, { bg }), flags.sheet);
            console.log('sheet → ' + flags.sheet);
        }
        return;
    }
    if (pos.length < 1) {
        console.error('用法：node tools_node/bighead-crop.js <武將id> [--out 檔案] | --all --out-dir 目錄 [--sheet 檔案]');
        process.exitCode = 2;
        return;
    }
    const id = pos[0];
    const face = cfg.generals[id];
    if (!face) throw new Error(`bighead-faces.json 沒有 ${id}`);
    const out = flags.out || path.resolve(`${id}-head-${size}.png`);
    console.log(describe(id, runOne(face, rules, size, out), out));
}

module.exports = {
    loadFaces, readSourceBuffer, readPngFromSource, writePng, planBox, cropHead, cleanEdges, semiRatio, buildSheet, FACES_JSON,
};

if (require.main === module) {
    try {
        main(process.argv.slice(2));
    } catch (e) {
        console.error('錯誤：' + e.message);
        process.exitCode = 1;
    }
}
