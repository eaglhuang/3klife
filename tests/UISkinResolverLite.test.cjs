'use strict';
// node --test tests/UISkinResolverLite.test.cjs
// preferLite 路徑：有縮小版用縮小版；沒有時圖集（目前只有原尺寸）不被查詢，不因圖集載入更大的圖。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
require('ts-node').register({ transpileOnly: true, project: path.join(ROOT, 'tsconfig.test.json') });
const { loadPreferLiteSkinFrame, UI_ATLAS_HAS_LITE_SIZE } = require(path.join(ROOT, 'assets', 'scripts', 'ui', 'core', 'SkinAtlasLookup.ts'));

const P = 'sprites/ui_families/common/commerce/btn_primary_normal/spriteFrame';

function spy(result, throws = false) {
    const calls = [];
    const fn = async (p) => { calls.push(p); if (throws) throw new Error('boom'); return result; };
    fn.calls = calls;
    return fn;
}

test('lite 有：回傳縮小版，不查圖集、不走原路', async () => {
    const lite = spy('LITE'), direct = spy('DIRECT'), atlas = spy('ATLAS');
    const out = await loadPreferLiteSkinFrame(P, lite, direct, atlas, { enabled: true, atlasHasLite: true });
    assert.strictEqual(out, 'LITE');
    assert.deepStrictEqual(lite.calls, [P]);
    assert.deepStrictEqual(direct.calls, []);
    assert.deepStrictEqual(atlas.calls, []);
});

test('lite 無、圖集只有原尺寸（預設）：不查圖集，原路載入原圖', async () => {
    const lite = spy(null), direct = spy('DIRECT'), atlas = spy('ATLAS');
    const out = await loadPreferLiteSkinFrame(P, lite, direct, atlas, { enabled: true });
    assert.strictEqual(out, 'DIRECT');
    assert.deepStrictEqual(atlas.calls, [], '圖集只有原尺寸，lite 路徑不可查圖集');
    assert.deepStrictEqual(direct.calls, [P]);
});

test('lite 無、開關關閉：只走原路', async () => {
    const lite = spy(null), direct = spy('DIRECT'), atlas = spy('ATLAS');
    const out = await loadPreferLiteSkinFrame(P, lite, direct, atlas, { enabled: false, atlasHasLite: true });
    assert.strictEqual(out, 'DIRECT');
    assert.deepStrictEqual(atlas.calls, []);
});

test('lite 無、圖集有 lite 尺寸且開關開啟：才查圖集（接線成立）', async () => {
    const lite = spy(null), direct = spy('DIRECT'), atlas = spy('ATLAS');
    const out = await loadPreferLiteSkinFrame(P, lite, direct, atlas, { enabled: true, atlasHasLite: true });
    assert.strictEqual(out, 'ATLAS');
    assert.deepStrictEqual(atlas.calls, [P]);
    assert.deepStrictEqual(direct.calls, []);
});

test('lite 讀取丟錯：視同沒有縮小版，原路載入，不查圖集', async () => {
    const lite = spy(null, true), direct = spy('DIRECT'), atlas = spy('ATLAS');
    const out = await loadPreferLiteSkinFrame(P, lite, direct, atlas, { enabled: true });
    assert.strictEqual(out, 'DIRECT');
    assert.deepStrictEqual(atlas.calls, []);
});

test('預設：UI_ATLAS_HAS_LITE_SIZE 為 false', () => {
    assert.strictEqual(UI_ATLAS_HAS_LITE_SIZE, false);
});

test('圖集清單沒有縮小尺寸的 sheet（檔名不含 lite），lite 不因圖集載入更大的圖', () => {
    for (const d of ['shared', 'street', 'general-detail']) {
        const dir = path.join(ROOT, 'assets', 'resources', 'ui-atlas', d);
        const m = JSON.parse(fs.readFileSync(path.join(dir, `${d === 'general-detail' ? 'general_detail' : d}_atlas.json`), 'utf8'));
        for (const s of m.sheets) assert.ok(!/lite/i.test(s.file), `${d} 有 lite 圖集：${s.file}`);
    }
});

test('UISkinResolver 的 preferLite 路徑接 loadPreferLiteSkinFrame，且不再直接 loadLiteFrame 後原路', () => {
    const src = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'ui', 'core', 'UISkinResolver.ts'), 'utf8');
    assert.match(src, /loadPreferLiteSkinFrame<SpriteFrame>\(path, loadLiteFrame, /);
    assert.match(src, /lookupUiAtlasSpriteFrame\)/);
    assert.ok(!/const lite = await loadLiteFrame\(path\)/.test(src), '舊的 lite 直取分支應已移除');
});
