#!/usr/bin/env node
// 同步武將半身像到遊戲資源：artwork/general-art-library/busts → assets/resources/sprites/generals/bust
// 規則：每位武將取檔名中 __bust_NNNN 編號最大者；縮到高度 TARGET_HEIGHT（手機記憶體優先）；
// 輸出 {file}_bust.png 與 sprite-frame 型別的 .meta（新 uuid，結構比照既有立繪 meta）。
// 之後補圖只要重跑：node tools_node/sync-general-busts.js [--dry-run]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');

const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'artwork', 'general-art-library', 'busts');
const OUT_DIR = path.join(ROOT, 'assets', 'resources', 'sprites', 'generals', 'bust');
const TEMPLATE_META = path.join(ROOT, 'assets', 'resources', 'sprites', 'generals', 'lu_bu_portrait.png.meta');
const TARGET_HEIGHT = 800;
const NAME_RE = /^(.+?)__.+__bust_(\d+)\.png$/;

/** 每個 file（底線 id）取編號最大的檔 */
function pickLatestBusts(dir) {
    const best = new Map();
    for (const name of fs.readdirSync(dir)) {
        const m = NAME_RE.exec(name);
        if (!m) continue;
        const file = m[1];
        const num = Number(m[2]);
        const cur = best.get(file);
        if (!cur || num > cur.num) best.set(file, { name, num });
    }
    return best;
}

/** 面積平均縮圖（box filter），保留 alpha */
function downscale(src, dstW, dstH) {
    const dst = new PNG({ width: dstW, height: dstH });
    const sx = src.width / dstW;
    const sy = src.height / dstH;
    for (let dy = 0; dy < dstH; dy++) {
        const y0 = Math.floor(dy * sy);
        const y1 = Math.max(y0 + 1, Math.floor((dy + 1) * sy));
        for (let dx = 0; dx < dstW; dx++) {
            const x0 = Math.floor(dx * sx);
            const x1 = Math.max(x0 + 1, Math.floor((dx + 1) * sx));
            let r = 0, g = 0, b = 0, a = 0, n = 0;
            for (let y = y0; y < y1; y++) {
                for (let x = x0; x < x1; x++) {
                    const i = (y * src.width + x) * 4;
                    const al = src.data[i + 3];
                    // 以 alpha 加權，避免透明區的背景色滲進邊緣
                    r += src.data[i] * al; g += src.data[i + 1] * al; b += src.data[i + 2] * al; a += al; n++;
                }
            }
            const o = (dy * dstW + dx) * 4;
            if (a > 0) {
                dst.data[o] = Math.round(r / a); dst.data[o + 1] = Math.round(g / a); dst.data[o + 2] = Math.round(b / a);
            }
            dst.data[o + 3] = Math.round(a / n);
        }
    }
    return dst;
}

/** 以既有立繪 meta 為範本，換成新 uuid 與顯示名稱 */
function buildMeta(displayName) {
    const tpl = JSON.parse(fs.readFileSync(TEMPLATE_META, 'utf8'));
    const uuid = crypto.randomUUID();
    const next = JSON.parse(JSON.stringify(tpl));
    next.uuid = uuid;
    for (const key of Object.keys(next.subMetas)) {
        const sub = next.subMetas[key];
        sub.uuid = `${uuid}@${key}`;
        sub.displayName = displayName;
        if (sub.userData && sub.userData.imageUuidOrDatabaseUri) sub.userData.imageUuidOrDatabaseUri = uuid;
        if (sub.userData && sub.userData.redirect) sub.userData.redirect = sub.uuid;
    }
    if (next.userData && next.userData.redirect) next.userData.redirect = `${uuid}@${Object.keys(next.subMetas)[0]}`;
    return next;
}

function main() {
    const dryRun = process.argv.includes('--dry-run');
    const picks = pickLatestBusts(SRC_DIR);
    if (!dryRun) fs.mkdirSync(OUT_DIR, { recursive: true });
    const report = [];
    for (const [file, { name }] of [...picks.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        const outPng = path.join(OUT_DIR, `${file}_bust.png`);
        const outMeta = `${outPng}.meta`;
        if (dryRun) { report.push(`${file} <- ${name}`); continue; }
        const src = PNG.sync.read(fs.readFileSync(path.join(SRC_DIR, name)));
        const h = Math.min(TARGET_HEIGHT, src.height);
        const w = Math.round(src.width * (h / src.height));
        const out = h === src.height ? src : downscale(src, w, h);
        fs.writeFileSync(outPng, PNG.sync.write(out));
        // 既有 meta 保留 uuid 的檔不改（避免重跑時引用斷掉）
        const meta = fs.existsSync(outMeta) ? JSON.parse(fs.readFileSync(outMeta, 'utf8')) : buildMeta(`${file}_bust`);
        fs.writeFileSync(outMeta, JSON.stringify(meta, null, 2) + '\n');
        report.push(`${file} <- ${name} (${out.width}x${out.height})`);
    }
    console.log(report.join('\n'));
    console.log(`${picks.size} 位武將半身像${dryRun ? '（dry-run，未寫檔）' : '已同步'}`);
}

main();
