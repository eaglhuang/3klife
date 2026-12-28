'use strict';
// node --test tests/UISkinResolverAtlas.test.cjs
// UISkinResolver 取圖分流：開關關閉與原路相同（atlas 不呼叫）；開啟時命中走圖集、未命中退回原路。
const test = require('node:test');
const assert = require('node:assert');

require('ts-node').register({ transpileOnly: true, project: require('path').resolve(__dirname, '..', 'tsconfig.test.json') });
const { loadSkinFrameViaAtlas, UI_ATLAS_SKIN_RESOLVER_ENABLED } = require('../assets/scripts/ui/core/SkinAtlasLookup.ts');

function spy(result) {
    const calls = [];
    const fn = async (p) => { calls.push(p); return typeof result === 'function' ? result(p) : result; };
    fn.calls = calls;
    return fn;
}

test('開關預設為 false', () => {
    assert.strictEqual(UI_ATLAS_SKIN_RESOLVER_ENABLED, false);
});

test('開關關閉：回傳與原路相同，且不呼叫圖集', async () => {
    const direct = spy('DIRECT');
    const atlas = spy('ATLAS');
    const out = await loadSkinFrameViaAtlas('a/b.png', direct, atlas, false);
    assert.strictEqual(out, 'DIRECT');
    assert.deepStrictEqual(direct.calls, ['a/b.png']);
    assert.deepStrictEqual(atlas.calls, []);
});

test('開關關閉（預設參數）：同樣只走原路', async () => {
    const direct = spy(null);
    const atlas = spy('ATLAS');
    const out = await loadSkinFrameViaAtlas('x.png', direct, atlas);
    assert.strictEqual(out, null);
    assert.deepStrictEqual(atlas.calls, []);
});

test('開關開啟、圖集命中：走圖集，不呼叫原路', async () => {
    const direct = spy('DIRECT');
    const atlas = spy('ATLAS');
    const out = await loadSkinFrameViaAtlas('sprites/x.png', direct, atlas, true);
    assert.strictEqual(out, 'ATLAS');
    assert.deepStrictEqual(atlas.calls, ['sprites/x.png']);
    assert.deepStrictEqual(direct.calls, []);
});

test('開關開啟、圖集未命中：退回原路', async () => {
    const direct = spy('DIRECT');
    const atlas = spy(null);
    const out = await loadSkinFrameViaAtlas('sprites/y.png', direct, atlas, true);
    assert.strictEqual(out, 'DIRECT');
    assert.deepStrictEqual(direct.calls, ['sprites/y.png']);
});

test('開關開啟、圖集丟錯：退回原路，不拋出', async () => {
    const direct = spy('DIRECT');
    const atlas = async () => { throw new Error('boom'); };
    const out = await loadSkinFrameViaAtlas('sprites/z.png', direct, atlas, true);
    assert.strictEqual(out, 'DIRECT');
    assert.deepStrictEqual(direct.calls, ['sprites/z.png']);
});

test('preferLite 分流函式與 lite 旗標由 SkinAtlasLookup 匯出', () => {
    const lookup = require('../assets/scripts/ui/core/SkinAtlasLookup.ts');
    assert.strictEqual(typeof lookup.loadPreferLiteSkinFrame, 'function');
    assert.strictEqual(lookup.UI_ATLAS_HAS_LITE_SIZE, false);
});
