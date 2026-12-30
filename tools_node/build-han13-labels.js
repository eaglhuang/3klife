#!/usr/bin/env node
/**
 * build-han13-labels.js — 由 han13-mask.png（灰階 1..13 當州序）產生 han13-labels.json（PROG-2-12376）
 * 640×480 最近鄰取樣（取像素中心），列優先 RLE。大地圖運行時只讀這個 JSON，不經瀏覽器解圖
 * （iPhone canvas 解圖會做色彩換算，州序差 1 就變成別的州）。
 * 用法：node tools_node/build-han13-labels.js        產生
 *       node tools_node/build-han13-labels.js --check 檢查資料檔與原圖一致（不一致 exit 1）
 */
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const DIR = path.join(__dirname, '..', 'assets', 'resources', 'data', 'hall-map');
const SRC = path.join(DIR, 'han13-mask.png');
const OUT = path.join(DIR, 'han13-labels.json');
const DW = 640, DH = 480, N = 13;
/** 小於此面積的孤立塊視為雜點，併入周圍（與 WorldMapProvinceRaster.despeckleLabels 同演算法，測試逐格比對） */
const MIN_BLOB = 64;
const DX = [1, -1, 0, 0];
const DY = [0, 0, 1, -1];

function despeckle(labels, w, h, minArea) {
    const out = labels.slice();
    const seen = new Uint8Array(w * h);
    const stack = [];
    for (let start = 0; start < out.length; start++) {
        if (seen[start]) continue;
        const v = out[start];
        const comp = [];
        const around = new Map();
        stack.push(start);
        seen[start] = 1;
        while (stack.length > 0) {
            const i = stack.pop();
            comp.push(i);
            const x = i % w;
            const y = (i - x) / w;
            for (let k = 0; k < 4; k++) {
                const nx = x + DX[k];
                const ny = y + DY[k];
                if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                const j = ny * w + nx;
                if (out[j] === v) {
                    if (!seen[j]) { seen[j] = 1; stack.push(j); }
                } else {
                    around.set(out[j], (around.get(out[j]) || 0) + 1);
                }
            }
        }
        if (comp.length >= minArea) continue;
        let best = 0, bestN = -1;
        for (const [lab, n] of around) if (n > bestN) { best = lab; bestN = n; }
        for (const i of comp) out[i] = best;
    }
    return out;
}

function build() {
    const png = PNG.sync.read(fs.readFileSync(SRC));
    const labels = new Uint8Array(DW * DH);
    for (let y = 0; y < DH; y++) {
        const sy = Math.min(png.height - 1, Math.floor(((y + 0.5) * png.height) / DH));
        for (let x = 0; x < DW; x++) {
            const sx = Math.min(png.width - 1, Math.floor(((x + 0.5) * png.width) / DW));
            const v = png.data[(sy * png.width + sx) * 4];
            labels[y * DW + x] = v >= 1 && v <= N ? v : 0;
        }
    }
    const clean = despeckle(labels, DW, DH, MIN_BLOB);
    labels.set(clean);
    const parts = [];
    let i = 0;
    while (i < labels.length) {
        let j = i;
        while (j < labels.length && labels[j] === labels[i]) j++;
        parts.push(labels[i] + ':' + (j - i));
        i = j;
    }
    return { w: DW, h: DH, n: N, rle: parts.join(',') };
}

const data = build();
const text = JSON.stringify(data) + '\n';
if (process.argv.includes('--check')) {
    const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (cur !== text) { console.error('han13-labels.json 與 han13-mask.png 不一致，請跑 build-han13-labels.js'); process.exit(1); }
    console.log('ok');
} else {
    fs.writeFileSync(OUT, text);
    console.log('wrote', OUT, text.length, 'bytes');
}
