#!/usr/bin/env node
'use strict';
// 檢查程式裡動態組出的翻譯鍵（`前綴.${x}`）。
// 回傳 1：enum 展開後缺鍵、對到的鍵只在部分語系、或出現基準檔以外的「一個鍵都對不到」樣板。
// 用法：node tools_node/check-dynamic-i18n-keys.js [--enum enum.json] [--update-baseline]
//   enum.json 例：{"ui.origin.region.${}.intro": ["sili", "yu"]}
// 沒給 enum 值的樣板只確認「有對到鍵」，不保證每個值都有。

const fs = require('fs');
const path = require('path');

const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const TEMPLATE = /`([a-z][A-Za-z0-9_]*\.(?:[A-Za-z0-9_.\-]|\$\{[^}`]*\})*\$\{[^}`]*\}(?:[A-Za-z0-9_.\-]|\$\{[^}`]*\})*)`/g;
const BASELINE = 'tools_node/dynamic-i18n-keys-baseline.json';

function walk(dir, suffix, out = []) {
    if (!fs.existsSync(dir)) return out;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, suffix, out);
        else if (e.name.endsWith(suffix)) out.push(p);
    }
    return out.sort();
}

function flat(obj, prefix, out) {
    for (const [k, v] of Object.entries(obj)) {
        if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, `${prefix}${k}.`, out);
        else out.add(prefix + k);
    }
}

function loadKeys(root) {
    const keys = {};
    for (const loc of LOCALES) {
        keys[loc] = new Set();
        for (const f of walk(path.join(root, 'assets/resources/i18n'), `${loc}.json`)) {
            const data = JSON.parse(fs.readFileSync(f, 'utf8'));
            flat(data.strings || data, '', keys[loc]);
        }
        if (!keys[loc].size) throw new Error(`找不到 ${loc} 翻譯檔：${root}`);
    }
    return keys;
}

function findTemplates(root, namespaces) {
    const templates = new Map();
    for (const f of walk(path.join(root, 'assets/scripts'), '.ts')) {
        fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
            if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
            for (const m of line.matchAll(TEMPLATE)) {
                const shape = m[1].replace(/\$\{[^}]*\}/g, '${}');
                if (!namespaces.has(shape.split('.')[0])) continue;
                if (!templates.has(shape)) templates.set(shape, `${path.relative(root, f).split(path.sep).join('/')}:${i + 1}`);
            }
        });
    }
    return templates;
}

function check(root, enumMap = {}, baseline = []) {
    const keys = loadKeys(root);
    const all = new Set(LOCALES.flatMap((l) => [...keys[l]]));
    const templates = findTemplates(root, new Set([...all].map((k) => k.split('.')[0])));
    const missing = [];
    const unmatched = [];
    const lacking = (key) => LOCALES.filter((l) => !keys[l].has(key));
    for (const [shape, place] of [...templates].sort()) {
        if (enumMap[shape]) {
            if (shape.split('${}').length !== 2) throw new Error(`enum 只支援單一變數的樣板：${shape}`);
            for (const value of enumMap[shape]) {
                const key = shape.replace('${}', () => String(value));
                const lack = lacking(key);
                if (lack.length) missing.push(`${key}  缺 ${lack.join(',')}  ${place}`);
            }
            continue;
        }
        const re = new RegExp(`^${shape.split('${}').map((s) => s.replace(/[.\-]/g, '\\$&')).join('[A-Za-z0-9_.\\-]+')}$`);
        const hits = [...all].filter((k) => re.test(k)).sort();
        if (!hits.length) unmatched.push({ shape, place });
        for (const k of hits) if (lacking(k).length) missing.push(`${k}  缺 ${lacking(k).join(',')}  ${place}`);
    }
    const known = new Set(baseline);
    return { total: templates.size, missing, unmatched, added: unmatched.filter((u) => !known.has(u.shape)) };
}

function main(argv) {
    const root = path.resolve(__dirname, '..');
    const i = argv.indexOf('--enum');
    const enumMap = i >= 0 ? JSON.parse(fs.readFileSync(argv[i + 1], 'utf8')) : {};
    const file = path.join(root, BASELINE);
    const baseline = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
    const r = check(root, enumMap, baseline);
    if (argv.includes('--update-baseline')) {
        fs.writeFileSync(file, `${JSON.stringify(r.unmatched.map((u) => u.shape), null, 2)}\n`);
        console.log(`基準已更新：${r.unmatched.length} 個樣板`);
        return 0;
    }
    for (const m of r.missing) console.error(`缺鍵：${m}`);
    for (const u of r.added) console.error(`新的樣板一個鍵都對不到：${u.shape}  ${u.place}`);
    console.log(`[dynamic-i18n] 樣板 ${r.total}；對不到 ${r.unmatched.length}（基準外 ${r.added.length}）；缺鍵 ${r.missing.length}`);
    return r.missing.length || r.added.length ? 1 : 0;
}

module.exports = { check, LOCALES };
if (require.main === module) process.exit(main(process.argv.slice(2)));
