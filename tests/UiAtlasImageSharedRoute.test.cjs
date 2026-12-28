'use strict';
// node --test tests/UiAtlasImageSharedRoute.test.cjs
// UiAtlasImage 統一入口：共用圖集查詢（findUiAtlasRoute）、頁面圖集命中、未命中退回；總開關預設 false。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const UI_ATLAS_FILE = path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'UiAtlasImage.ts');
const sharedManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'ui-atlas', 'shared', 'shared_atlas.json'), 'utf8'));

require('ts-node').register({ transpileOnly: true, project: path.join(ROOT, 'tsconfig.test.json') });
require(path.join(ROOT, 'tests', 'register-cc-test-stub.js'));
const { findUiAtlasRoute } = require(path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'UiAtlasRoute.ts'));
const { SHARED_ATLAS_TAG, SHARED_ATLAS_DIR } = require(path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'SharedAtlasIndex.ts'));

test('共用圖集的圖：依 resPath 命中 shared，tag 為 ui-atlas:shared', () => {
    const origKey = Object.keys(sharedManifest.frames)[0];
    const resPath = origKey.replace(/^assets\/resources\//, '').replace(/\.png$/, '') + '/spriteFrame';
    const hit = findUiAtlasRoute(resPath);
    assert.ok(hit, '應命中');
    assert.strictEqual(hit.source, 'shared');
    assert.strictEqual(hit.tag, SHARED_ATLAS_TAG);
    assert.strictEqual(hit.dir, SHARED_ATLAS_DIR);
    assert.strictEqual(hit.sheet, sharedManifest.frames[origKey].sheet);
});

test('大廳獨用按鈕（btn_primary_*）已併入共用圖集，命中 shared', () => {
    const key = 'assets/resources/sprites/ui_families/common/commerce/btn_primary_normal.png';
    const hit = findUiAtlasRoute(key.replace(/^assets\/resources\//, '').replace(/\.png$/, ''));
    assert.ok(hit);
    assert.strictEqual(hit.source, 'shared');
});

test('頁面專屬圖（大街）：不在 shared，命中大街圖集', () => {
    const street = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'ui-atlas', 'street', 'street_atlas.json'), 'utf8'));
    const origKey = Object.keys(street.frames).find((k) => !sharedManifest.frames[k]);
    assert.ok(origKey, '大街圖集應有不在共用圖集的圖');
    const hit = findUiAtlasRoute(origKey.replace(/^assets\/resources\//, '').replace(/\.png$/, ''));
    assert.ok(hit);
    assert.strictEqual(hit.source, 'street');
});

test('未命中（頭像類不進圖集，或不存在的圖）：回傳 null', () => {
    assert.strictEqual(findUiAtlasRoute('no/such/path/spriteFrame'), null);
});

test('同一張圖不得同時出現在共用圖集與頁面圖集（大街、武將詳情）', () => {
    const keys = new Set(Object.keys(sharedManifest.frames));
    const pageFiles = ['street/street_atlas.json', 'general-detail/general_detail_atlas.json'];
    const dup = [];
    for (const rel of pageFiles) {
        const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'ui-atlas', rel), 'utf8'));
        for (const k of Object.keys(m.frames)) if (keys.has(k)) dup.push(k);
    }
    assert.deepStrictEqual(dup, []);
});

test('UiAtlasImage 總開關預設為 false（大街、武將詳情）；大廳開關已移除', () => {
    const src = fs.readFileSync(UI_ATLAS_FILE, 'utf8');
    for (const name of ['UI_ATLAS_STREET_ENABLED', 'UI_ATLAS_GENERAL_DETAIL_ENABLED']) {
        assert.match(src, new RegExp(`export const ${name} = false;`));
    }
    assert.ok(!/UI_ATLAS_LOBBY_ENABLED|LOBBY_ATLAS/.test(src), '大廳圖集相關常數應已移除');
});
