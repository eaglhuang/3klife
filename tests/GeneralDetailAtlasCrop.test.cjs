'use strict';
// node --test tests/StreetAtlasCrop.test.cjs
// 逐像素比對：圖集子矩形（general_detail_atlas.json 座標）與原散圖（assets/resources 原路徑）必須一致。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const ROOT = path.resolve(__dirname, '..');
const RES = path.join(ROOT, 'assets', 'resources');
const SHEET_DIR = path.join(RES, 'ui-atlas', 'general-detail');
const manifest = JSON.parse(fs.readFileSync(path.join(SHEET_DIR, 'general_detail_atlas.json'), 'utf8'));

const cache = new Map();
function decode(file) {
    if (!cache.has(file)) cache.set(file, PNG.sync.read(fs.readFileSync(file)));
    return cache.get(file);
}

test('武將詳情圖集子矩形切出的圖與原散圖逐像素一致', () => {
    const keys = Object.keys(manifest.frames);
    assert.ok(keys.length > 0, '座標表不可為空');
    const mismatched = [];
    let pixels = 0;
    for (const key of keys) {
        const f = manifest.frames[key];
        const orig = decode(path.join(ROOT, key));
        const sheet = decode(path.join(SHEET_DIR, f.sheet));
        if (orig.width !== f.w || orig.height !== f.h) {
            mismatched.push(`${key}: 尺寸 ${orig.width}x${orig.height} != ${f.w}x${f.h}`);
            continue;
        }
        const rowBytes = f.w * 4;
        let badRows = 0;
        for (let y = 0; y < f.h; y++) {
            const a = (orig.width * y) * 4;
            const b = (sheet.width * (f.y + y) + f.x) * 4;
            if (Buffer.compare(orig.data.subarray(a, a + rowBytes), sheet.data.subarray(b, b + rowBytes)) !== 0) badRows++;
        }
        pixels += f.w * f.h;
        if (badRows) mismatched.push(`${key}: ${badRows} 列不一致`);
    }
    console.log(`GENERAL_DETAIL_ATLAS_CROP compared=${keys.length} mismatched=${mismatched.length} pixels=${pixels}`);
    assert.deepStrictEqual(mismatched, []);
});
