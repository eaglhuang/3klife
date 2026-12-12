#!/usr/bin/env node
// i18n-dup-zhtw-check.js — warn when a NEW i18n key has the same zh-TW text as an existing key (PROG-2-12157).
// New key = present in the working tree (big file + parts + shards) but absent from the base ref (default origin/master).
// Warning only (exit 0). Keys under "common." are the canonical home of generic words and are never flagged.
// If the base ref is unavailable (shallow clone etc.) the check is skipped with a note.
'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const BIG = 'assets/resources/i18n/zh-TW.json';
const PARTS = 'assets/resources/i18n/parts';

function readJsonSafe(text) { try { return JSON.parse(text); } catch { return {}; } }

function workingKeys(root) {
    const m = {};
    Object.assign(m, readJsonSafe(fs.readFileSync(path.join(root, BIG), 'utf8')));
    for (const dir of [path.join(root, PARTS), path.join(root, 'i18n-src')]) {
        if (!fs.existsSync(dir)) continue;
        for (const f of fs.readdirSync(dir)) {
            if (f.endsWith('.zh-TW.json')) for (const [k, v] of Object.entries(readJsonSafe(fs.readFileSync(path.join(dir, f), 'utf8')))) if (!(k in m)) m[k] = v;
        }
    }
    return m;
}

function git(root, args) { return cp.execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); }

function baseKeys(root, ref) {
    const m = {};
    Object.assign(m, readJsonSafe(git(root, ['show', `${ref}:${BIG}`])));
    for (const f of git(root, ['ls-tree', '--name-only', ref, `${PARTS}/`]).split('\n').filter((x) => x.endsWith('.zh-TW.json'))) {
        for (const [k, v] of Object.entries(readJsonSafe(git(root, ['show', `${ref}:${f}`])))) if (!(k in m)) m[k] = v;
    }
    return m;
}

/** Pure: returns [{ key, text, existing: [keys] }] */
function findNewDuplicates(base, current) {
    const byText = new Map();
    for (const [k, v] of Object.entries(current)) {
        if (typeof v !== 'string' || !v.trim()) continue;
        (byText.get(v) || byText.set(v, []).get(v)).push(k);
    }
    const out = [];
    for (const [k, v] of Object.entries(current)) {
        if (k in base || k.startsWith('common.') || k.startsWith('_') || typeof v !== 'string' || !v.trim()) continue;
        const others = byText.get(v).filter((x) => x !== k);
        if (others.length) out.push({ key: k, text: v, existing: others });
    }
    return out;
}

function run(opts = {}) {
    const root = opts.root || ROOT;
    const ref = opts.ref || require('./i18n-base-ref').resolveBaseRef(root);
    let base;
    try { base = baseKeys(root, ref); } catch { return { skipped: true, ref, warnings: [] }; }
    const dups = findNewDuplicates(base, workingKeys(root));
    return { skipped: false, ref, warnings: dups.map((d) => `new key "${d.key}" has the same zh-TW text "${d.text}" as existing ${d.existing.slice(0, 3).map((x) => `"${x}"`).join(', ')}; reuse an existing key (common.* first)`) };
}

function main() {
    const r = run();
    if (r.skipped) { console.log(`[i18n-dup-zhtw] skipped: base ref ${r.ref} not available`); return; }
    r.warnings.forEach((w) => console.warn(`[i18n-dup-zhtw] WARN ${w}`));
    console.log(`[i18n-dup-zhtw] ${r.warnings.length} warning(s) vs ${r.ref}`);
}

if (require.main === module) main();

module.exports = { findNewDuplicates, run };
