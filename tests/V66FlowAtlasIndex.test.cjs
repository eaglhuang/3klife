'use strict';
// node --test tests/V66FlowAtlasIndex.test.cjs
// v66 小件圖集索引：命中、查無、九宮格 insets、子矩形不越界（PROG-2-12785）。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'ui-atlas', 'v66-flow', 'v66_flow_atlas.json'), 'utf8'));

require('ts-node').register({ transpileOnly: true, project: path.join(ROOT, 'tsconfig.test.json') });
const idx = require(path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'V66FlowAtlasIndex.ts'));

test('命中小件：回傳圖集檔名與 manifest 相同的矩形', () => {
    const f = idx.v66FlowFrameOf('reconnect_capsule');
    assert.ok(f);
    assert.deepStrictEqual({ sheet: f.sheet, x: f.x, y: f.y, w: f.w, h: f.h }, {
        sheet: manifest.frames.reconnect_capsule.sheet,
        x: manifest.frames.reconnect_capsule.x,
        y: manifest.frames.reconnect_capsule.y,
        w: manifest.frames.reconnect_capsule.w,
        h: manifest.frames.reconnect_capsule.h,
    });
    assert.deepStrictEqual(f.insets, [38, 38, 0, 0]);
});

test('查無小件回傳 null（不拋錯、不取到原型屬性）', () => {
    assert.strictEqual(idx.v66FlowFrameOf('no_such_piece'), null);
    assert.strictEqual(idx.v66FlowFrameOf('toString'), null);
});

test('33 件全數可取，且子矩形在 1024 圖集內', () => {
    const names = Object.keys(manifest.frames);
    assert.strictEqual(names.length, 33);
    for (const n of names) {
        const f = idx.v66FlowFrameOf(n);
        assert.ok(f, n);
        assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.w <= manifest.sheetWidth && f.y + f.h <= manifest.sheetHeight, n);
    }
});

test('圖集路徑與 tag 常數', () => {
    const f = idx.v66FlowFrameOf('card_bg');
    assert.strictEqual(idx.v66FlowSheetPath(f), 'ui-atlas/v66-flow/v66_flow_atlas_1');
    assert.strictEqual(idx.V66_FLOW_ATLAS_TAG, 'ui-atlas:v66-flow');
});
