'use strict';
// node --test tests/V66TopResTap.test.cjs
// v66 頂欄三格點擊（PROG-2-12785）：開關預設關、數字格式、事件名、版面節點數與文字在開關關閉時不變。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
require('ts-node').register({ transpileOnly: true, project: path.join(ROOT, 'tsconfig.test.json') });
const m = require(path.join(ROOT, 'assets', 'scripts', 'ui', 'core', 'V66TopResTap.ts'));

const LAYOUTS = ['lobby-city-hub-main.json', 'lobby-city-hub-main.portrait.json'].map((f) =>
    path.join(ROOT, 'assets', 'resources', 'ui-spec', 'layouts', f));

/** 節點數：有 type 欄位的物件（與版面節點一一對應）。 */
function countNodes(o) {
    let n = 0;
    const walk = (x) => {
        if (Array.isArray(x)) x.forEach(walk);
        else if (x && typeof x === 'object') {
            if ('type' in x) n++;
            Object.values(x).forEach(walk);
        }
    };
    walk(o);
    return n;
}

test('開關預設關閉', () => {
    assert.strictEqual(m.V66_TOP_RES_TAP, false);
});

test('關閉時不覆寫文字（回傳空物件）', () => {
    const labels = { grain: '糧草', gold: '金', silver: '銀兩' };
    const values = { grain: 12000, gold: 5, silver: 99999 };
    assert.deepStrictEqual(m.v66TopResTexts(false, labels, values), {});
});

test('開啟時覆寫三格文字，沿用既有 label id', () => {
    const out = m.v66TopResTexts(true,
        { grain: '糧草', gold: '金', silver: '銀兩' },
        { grain: 12000, gold: 5, silver: 99999 });
    assert.deepStrictEqual(out, { resFood: '糧草 1.2萬', resGold: '金 5', resSilver: '銀兩 9.9萬' });
});

test('數字格式：萬以下原樣，萬以上一位小數且整數不帶 .0', () => {
    assert.strictEqual(m.v66FormatResNumber(0), '0');
    assert.strictEqual(m.v66FormatResNumber(9999), '9999');
    assert.strictEqual(m.v66FormatResNumber(10000), '1萬');
    assert.strictEqual(m.v66FormatResNumber(12345), '1.2萬');
    assert.strictEqual(m.v66FormatResNumber(120000), '12萬');
});

test('事件名與面板 id 固定', () => {
    assert.strictEqual(m.V66_RES_TAP_EVENT.grain, 'V66_RES_TAP_GRAIN');
    assert.strictEqual(m.V66_RES_TAP_EVENT.gold, 'V66_RES_TAP_GOLD');
    assert.strictEqual(m.V66_RES_TAP_EVENT.silver, 'V66_RES_TAP_SILVER');
    assert.deepStrictEqual(m.V66_RES_CHIP_ID, { grain: 'v66ResGrainChip', gold: 'v66ResGoldChip', silver: 'v66ResSilverChip' });
    assert.strictEqual(m.V66_RES_TAP_MIN_PX, 88);
});

test('版面：節點數與改動前相同（只加 id，不加節點），三格 id 各出現一次', () => {
    for (const file of LAYOUTS) {
        const json = JSON.parse(fs.readFileSync(file, 'utf8'));
        assert.strictEqual(countNodes(json), 54, path.basename(file));
        const text = fs.readFileSync(file, 'utf8');
        for (const id of Object.values(m.V66_RES_CHIP_ID)) {
            assert.strictEqual(text.split(`"id": "${id}"`).length - 1, 1, `${id} in ${path.basename(file)}`);
        }
    }
});
