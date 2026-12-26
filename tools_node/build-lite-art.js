#!/usr/bin/env node
/**
 * 產生標題與載入畫面用的縮小版立繪（原圖不動）。
 *
 *   node tools_node/build-lite-art.js                 全部超過上限的立繪
 *   node tools_node/build-lite-art.js --only liu_bei,sun_quan
 *   node tools_node/build-lite-art.js --dry-run       只印大小、不寫檔
 *   node tools_node/build-lite-art.js --max-kb 400
 *
 * 輸出：assets/resources/sprites/generals/lite/{id}_portrait_lite.png（附 .meta，Cocos 匯入時補齊）。
 * 路徑規則與遊戲端 core/systems/GeneralArtPaths.ts 的 liteArtPath 相同。
 * 可重跑：同一張原圖每次產出同樣的位元組；內容沒變就不寫檔；已有的 .meta 不動（uuid 不換）。
 * 原圖換新時重跑即可。只用現有相依 pngjs。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');

const SRC_DIR = path.join(__dirname, '..', 'assets', 'resources', 'sprites', 'generals');
const WIDTHS = [512, 448, 384];
const BITS = [8, 7, 6, 5];

/** 面積平均縮圖；顏色先乘透明度，避免透明邊緣帶出黑邊 */
function resize(img, width) {
    if (width >= img.width) return img;
    const height = Math.round((img.height * width) / img.width);
    const out = new PNG({ width, height });
    const sx = img.width / width;
    const sy = img.height / height;
    for (let y = 0; y < height; y++) {
        const y0 = y * sy, y1 = (y + 1) * sy;
        for (let x = 0; x < width; x++) {
            const x0 = x * sx, x1 = (x + 1) * sx;
            let r = 0, g = 0, b = 0, a = 0, area = 0;
            for (let iy = Math.floor(y0); iy < y1 && iy < img.height; iy++) {
                const wy = Math.min(y1, iy + 1) - Math.max(y0, iy);
                for (let ix = Math.floor(x0); ix < x1 && ix < img.width; ix++) {
                    const w = wy * (Math.min(x1, ix + 1) - Math.max(x0, ix));
                    const i = (iy * img.width + ix) * 4;
                    const wa = w * img.data[i + 3];
                    r += img.data[i] * wa; g += img.data[i + 1] * wa; b += img.data[i + 2] * wa;
                    a += wa; area += w;
                }
            }
            const o = (y * width + x) * 4;
            out.data[o] = a ? Math.round(r / a) : 0;
            out.data[o + 1] = a ? Math.round(g / a) : 0;
            out.data[o + 2] = a ? Math.round(b / a) : 0;
            out.data[o + 3] = Math.round(a / area);
        }
    }
    return out;
}

/** 顏色只留 bits 位元（透明度不動），壓縮率高很多 */
function reduceColors(img, bits) {
    const out = new PNG({ width: img.width, height: img.height });
    img.data.copy(out.data);
    if (bits >= 8) return out;
    const levels = (1 << bits) - 1;
    for (let i = 0; i < out.data.length; i += 4) {
        for (let c = 0; c < 3; c++) out.data[i + c] = Math.round((Math.round((out.data[i + c] * levels) / 255) * 255) / levels);
    }
    return out;
}

/** 依序試「寬 × 色深」，回第一個不超過上限的；都超過就回最小的那個 */
function shrink(buffer, maxBytes) {
    const source = PNG.sync.read(buffer);
    let last = null;
    for (const width of WIDTHS) {
        const resized = resize(source, width);
        for (const bits of BITS) {
            const png = PNG.sync.write(reduceColors(resized, bits), { deflateLevel: 9 });
            last = { png, width: resized.width, height: resized.height, bits };
            if (png.length <= maxBytes) return last;
        }
    }
    return last;
}

/** 由路徑算出固定 uuid，重建時不會換 */
function uuidFor(key) {
    const h = crypto.createHash('sha1').update(`3klife-lite-art:${key}`).digest('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function writeIfMissing(file, value) {
    if (!fs.existsSync(file)) fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function ensureDir(dir) {
    fs.mkdirSync(dir, { recursive: true });
    writeIfMissing(`${dir}.meta`, { ver: '1.2.0', importer: 'directory', imported: true, uuid: uuidFor('lite'), files: [], subMetas: {}, userData: {} });
}

function parseArgs(argv) {
    const args = { only: null, maxKb: 400, dryRun: false, srcDir: SRC_DIR };
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--only') args.only = new Set(String(argv[++i]).split(',').map((s) => s.trim().replace(/-/g, '_')));
        else if (argv[i] === '--max-kb') args.maxKb = Number(argv[++i]);
        else if (argv[i] === '--dry-run') args.dryRun = true;
        else if (argv[i] === '--src') args.srcDir = path.resolve(String(argv[++i]));
        else throw new Error(`不認得的參數：${argv[i]}`);
    }
    if (!(args.maxKb > 0)) throw new Error('--max-kb 要是正數');
    return args;
}

function run(argv, log = console.log) {
    const args = parseArgs(argv);
    const maxBytes = args.maxKb * 1024;
    const outDir = path.join(args.srcDir, 'lite');
    const names = fs.readdirSync(args.srcDir).filter((f) => f.endsWith('_portrait.png')).sort();
    const stats = { made: 0, same: 0, skipped: 0, over: [], beforeBytes: 0, afterBytes: 0 };
    if (args.only) {
        const have = new Set(names.map((f) => f.replace('_portrait.png', '')));
        const missing = [...args.only].filter((id) => !have.has(id));
        if (missing.length) throw new Error(`找不到立繪：${missing.join(', ')}`);
    }
    for (const file of names) {
        const id = file.replace('_portrait.png', '');
        if (args.only && !args.only.has(id)) continue;
        const buffer = fs.readFileSync(path.join(args.srcDir, file));
        if (buffer.length <= maxBytes) { stats.skipped++; continue; }
        const r = shrink(buffer, maxBytes);
        const name = `${id}_portrait_lite.png`;
        const out = path.join(outDir, name);
        stats.beforeBytes += buffer.length;
        stats.afterBytes += r.png.length;
        if (r.png.length > maxBytes) stats.over.push(name);
        const unchanged = fs.existsSync(out) && fs.readFileSync(out).equals(r.png);
        if (unchanged) stats.same++; else stats.made++;
        log(`${name}  ${Math.round(buffer.length / 1024)}KB → ${Math.round(r.png.length / 1024)}KB  ${r.width}x${r.height} ${r.bits}bit${unchanged ? '（沒變）' : ''}`);
        if (args.dryRun) continue;
        ensureDir(outDir);
        if (!unchanged) fs.writeFileSync(out, r.png);
        writeIfMissing(`${out}.meta`, { ver: '1.0.27', importer: 'image', imported: false, uuid: uuidFor(name), files: [], subMetas: {}, userData: { type: 'sprite-frame' } });
    }
    const mb = (n) => (n / 1048576).toFixed(1);
    log(`新寫 ${stats.made}、沒變 ${stats.same}、本來就小不用做 ${stats.skipped}；原圖合計 ${mb(stats.beforeBytes)}MB → 縮小版 ${mb(stats.afterBytes)}MB${args.dryRun ? '（dry-run，沒寫檔）' : ''}`);
    if (stats.over.length) log(`仍超過 ${args.maxKb}KB：${stats.over.join(', ')}`);
    return stats;
}

module.exports = { resize, reduceColors, shrink, uuidFor, run };

if (require.main === module) {
    try {
        run(process.argv.slice(2));
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}
