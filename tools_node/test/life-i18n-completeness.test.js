#!/usr/bin/env node
'use strict';

// 生活圈四語系完整性檢查的測試：
//  - 真實 locale 檔必須零問題（之後缺鍵會在這裡失敗）
//  - 每一項檢查都用假資料確認會被抓到

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  checkLocales,
  checkDuplicateKeys,
  loadLocales,
  LOCALES,
} = require('../check-life-i18n');

const scope = (k) => k.startsWith('life.');
const noAllow = new Set();

function fixture(overrides = {}) {
    const base = {
        'zh-TW': { 'life.a': '收割 {0} 份', 'life.b': '這裡是市集' },
        'zh-CN': { 'life.a': '收割 {0} 份', 'life.b': '这里是市集' },
        en: { 'life.a': 'Harvest {0} units', 'life.b': 'This is the market' },
        ja: { 'life.a': '{0}個収穫', 'life.b': 'ここは市場です' },
    };
    for (const loc of Object.keys(overrides)) {
        base[loc] = { ...base[loc], ...overrides[loc] };
    }
    return base;
}

function run(locales, extra = {}) {
    return checkLocales(locales, { scope, jaSameAllow: noAllow, ...extra });
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('真實 locale 檔四語系完整（零問題）', () => {
    const issues = checkLocales(loadLocales());
    assert.deepStrictEqual(issues, [], `生活圈鍵有問題：\n${JSON.stringify(issues, null, 2)}`);
    const dupes = checkDuplicateKeys();
    assert.deepStrictEqual(dupes, [], `生活圈鍵重複：\n${JSON.stringify(dupes, null, 2)}`);
});

test('fixture 乾淨時無問題', () => {
    assert.deepStrictEqual(run(fixture()), []);
});

test('缺鍵：任一語系缺就回報', () => {
    const f = fixture();
    delete f.ja['life.a'];
    const issues = run(f);
    assert.ok(issues.some(i => i.check === 'missing' && i.locale === 'ja' && i.key === 'life.a'));
});

test('未翻譯：en 與 zh-TW 相同且含中文字要抓', () => {
    const f = fixture({ en: { 'life.b': '這裡是市集' } });
    const issues = run(f);
    assert.ok(issues.some(i => i.check === 'untranslated' && i.locale === 'en' && i.key === 'life.b'));
});

test('未翻譯：ja 同形且不在白名單要抓，在白名單則放行', () => {
    const f = fixture({ ja: { 'life.b': '這裡是市集' } });
    assert.ok(run(f).some(i => i.check === 'untranslated' && i.locale === 'ja'));
    assert.ok(!run(f, { jaSameAllow: new Set(['life.b']) }).some(i => i.check === 'untranslated'));
});

test('佔位符不一致要抓', () => {
    const f = fixture({ en: { 'life.a': 'Harvest {1} units' } });
    assert.ok(run(f).some(i => i.check === 'placeholder' && i.locale === 'en'));
});

test('禁用字樣：AI、系統要抓', () => {
    assert.ok(run(fixture({ 'zh-TW': { 'life.b': '系統提示：這裡是市集' } })).some(i => i.check === 'forbidden'));
    assert.ok(run(fixture({ en: { 'life.b': 'AI says hi' } })).some(i => i.check === 'forbidden'));
});

test('簡繁混用：zh-TW 出現簡體、zh-CN 出現繁體要抓', () => {
    assert.ok(run(fixture({ 'zh-TW': { 'life.b': '这里是市集' } })).some(i => i.check === 'script-mix' && i.locale === 'zh-TW'));
    assert.ok(run(fixture({ 'zh-CN': { 'life.b': '這里是市集' } })).some(i => i.check === 'script-mix' && i.locale === 'zh-CN'));
});

test('重複鍵要抓（JSON.parse 會吃掉，需掃原文）', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'life-i18n-'));
    try {
        for (const loc of LOCALES) {
            const body = loc === 'en'
                ? '{\n  "life.a": "x",\n  "life.a": "y"\n}\n'
                : '{\n  "life.a": "x"\n}\n';
            fs.writeFileSync(path.join(dir, `${loc}.json`), body, 'utf8');
        }
        const issues = checkDuplicateKeys(dir, { scope });
        assert.deepStrictEqual(issues.map(i => [i.locale, i.key]), [['en', 'life.a']]);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

let failed = 0;
for (const t of tests) {
    try {
        t.fn();
        console.log(`ok   ${t.name}`);
    } catch (err) {
        failed += 1;
        console.error(`FAIL ${t.name}\n  ${err.message}`);
    }
}
console.log(`[life-i18n-completeness] ${tests.length - failed}/${tests.length} passed`);
process.exitCode = failed === 0 ? 0 : 1;
