#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { check, LOCALES } = require('../check-dynamic-i18n-keys');

function fixture(code, perLocale) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dyn-i18n-'));
    fs.mkdirSync(path.join(root, 'assets/scripts'), { recursive: true });
    fs.mkdirSync(path.join(root, 'assets/resources/i18n'), { recursive: true });
    fs.writeFileSync(path.join(root, 'assets/scripts/a.ts'), code);
    for (const l of LOCALES) fs.writeFileSync(path.join(root, `assets/resources/i18n/${l}.json`), JSON.stringify(perLocale(l)));
    return root;
}
const roots = [];
const make = (...a) => { const r = fixture(...a); roots.push(r); return r; };

try {
    const same = () => ({ 'ui.a.one': '1' });
    let r = check(make('t(`ui.a.${x}`);\n', same));
    assert.deepStrictEqual([r.total, r.missing, r.added], [1, [], []]);

    r = check(make('t(`ui.none.${x}`);\n', same));
    assert.strictEqual(r.added.length, 1, '對不到任何鍵要被抓到');
    r = check(make('t(`ui.none.${x}`);\n', same), {}, ['ui.none.${}']);
    assert.strictEqual(r.added.length, 0, '基準內的不算新增');

    r = check(make('t(`ui.a.${x}`);\n', (l) => (l === 'ja' ? { 'ui.a.one': '1' } : { 'ui.a.one': '1', 'ui.a.two': '2' })));
    assert.strictEqual(r.missing.length, 1, '只缺某一語要被抓到');

    r = check(make('t(`ui.a.${x}`);\n', same), { 'ui.a.${}': ['one', 'two'] });
    assert.strictEqual(r.missing.length, 1, 'enum 展開缺鍵要被抓到');

    r = check(make('// t(`ui.none.${x}`)\n', same));
    assert.strictEqual(r.total, 0, '註解不算');
    console.log('check-dynamic-i18n-keys: 5 cases passed');
} finally {
    for (const d of roots) fs.rmSync(d, { recursive: true, force: true });
}
