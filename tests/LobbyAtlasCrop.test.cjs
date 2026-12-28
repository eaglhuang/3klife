'use strict';
// node --test tests/LobbyAtlasCrop.test.cjs
// 大廳 3 張按鈕（原散圖）已併入共用圖集（大廳圖集已取消，PROG-2-12785）：
// 共用圖集子矩形與原散圖必須逐像素一致。全部共用圖的比對見 SharedAtlasCrop.test.cjs。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const ROOT = path.resolve(__dirname, '..');
const SHEET_DIR = path.join(ROOT, 'assets', 'resources', 'ui-atlas', 'shared');
const manifest = JSON.parse(fs.readFileSync(path.join(SHEET_DIR, 'shared_atlas.json'), 'utf8'));
const LOBBY_KEYS = [
    'assets/resources/sprites/ui_families/common/commerce/btn_primary_normal.png',
    'assets/resources/sprites/ui_families/common/commerce/btn_primary_pressed.png',
    'assets/resources/sprites/ui_families/common/commerce/btn_primary_disabled.png',
];

const cache = new Map();
function decode(file) {
    if (!cache.has(file)) cache.set(file, PNG.sync.read(fs.readFileSync(file)));
    return cache.get(file);
}

test('大廳按鈕三態在共用圖集中，子矩形與原散圖逐像素一致', () => {
    const mismatched = [];
    let pixels = 0;
    for (const key of LOBBY_KEYS) {
        const f = manifest.frames[key];
        assert.ok(f, `共用圖集缺少大廳按鈕：${key}`);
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
    console.log(`LOBBY_ATLAS_CROP compared=${LOBBY_KEYS.length} mismatched=${mismatched.length} pixels=${pixels}`);
    assert.deepStrictEqual(mismatched, []);
});
