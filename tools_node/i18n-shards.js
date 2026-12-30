#!/usr/bin/env node
// i18n-shards.js — i18n shard source of truth + projection into the four big locale files (PROG-2-12143).
//
// Authority model (migration is incremental, per screen/system):
//   i18n-src/<shard>.<locale>.json   authoritative strings for the keys that shard owns (four locales, same key set)
//   assets/resources/i18n/<locale>.json   runtime files, unchanged path/format; shard-owned keys are a PROJECTION of the shards,
//                                         every other key is still edited directly until its screen/system is migrated.
// The runtime reader is untouched: it keeps reading the big files (plus the existing resources/i18n/parts merge).
// i18n-src/ lives outside assets/ so Cocos never packs it (no .meta, no runtime double-load / merge warnings).
//
// Usage:
//   node tools_node/i18n-shards.js                      # drift check (exit 1 on drift or shard problems)
//   node tools_node/i18n-shards.js --write              # regenerate the projection in the big files (surgical line edits only)
//   node tools_node/i18n-shards.js --extract <shard> --prefix scout.[,other.]   # create shard files from the big files
//
// The big files are NOT re-serialized: only the lines of shard-owned keys are replaced/inserted, so unrelated lines
// keep their exact bytes (the big files have mixed indentation, a re-format would be a huge conflict-prone diff).
// Limitation: deleting a key means deleting it from the shard AND from the big files (the projection never deletes).

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const DEFAULT_I18N_DIR = path.join(ROOT, 'assets', 'resources', 'i18n');
const DEFAULT_SHARD_DIR = path.join(ROOT, 'i18n-src');
const SHARD_NAME_RE = /^[A-Za-z0-9_-]+$/;
const SHARD_FILE_RE = /^([A-Za-z0-9_-]+)\.(zh-TW|zh-CN|en|ja)\.json$/;
const ENTRY_RE = /^(\s*)("(?:[^"\\]|\\.)*")\s*:\s*(.*?)(,?)\s*$/;

/** Read every shard. Returns { shards: {name: {locale: obj|null}}, problems: string[] } */
function loadShards(shardDir) {
    const shards = {};
    const problems = [];
    if (!fs.existsSync(shardDir)) return { shards, problems };
    for (const f of fs.readdirSync(shardDir).sort()) {
        if (!f.endsWith('.json')) continue;
        const m = SHARD_FILE_RE.exec(f);
        if (!m) { problems.push(`shard file name must be <shard>.<locale>.json: ${f}`); continue; }
        const obj = JSON.parse(fs.readFileSync(path.join(shardDir, f), 'utf8'));
        (shards[m[1]] = shards[m[1]] || {})[m[2]] = obj;
    }
    for (const [name, byLocale] of Object.entries(shards)) {
        for (const loc of LOCALES) {
            if (!byLocale[loc]) problems.push(`shard ${name}: missing ${loc} file`);
        }
        const base = byLocale['zh-TW'];
        if (!base) continue;
        for (const loc of LOCALES.slice(1)) {
            const o = byLocale[loc];
            if (!o) continue;
            for (const k of Object.keys(base)) if (!(k in o)) problems.push(`shard ${name}: key missing in ${loc}: ${k}`);
            for (const k of Object.keys(o)) if (!(k in base)) problems.push(`shard ${name}: key only in ${loc}: ${k}`);
        }
        for (const loc of LOCALES) {
            for (const [k, v] of Object.entries(byLocale[loc] || {})) {
                if (typeof v !== 'string') problems.push(`shard ${name}/${loc}: value of ${k} must be a string`);
            }
        }
    }
    // a key may belong to exactly one shard
    const owner = new Map();
    for (const [name, byLocale] of Object.entries(shards)) {
        for (const k of Object.keys(byLocale['zh-TW'] || {})) {
            if (owner.has(k)) problems.push(`key owned by two shards (${owner.get(k)}, ${name}): ${k}`);
            else owner.set(k, name);
        }
    }
    return { shards, problems, owner };
}

/** Keys in resources/i18n/parts (runtime-merged additive files); a shard key there would warn at runtime. */
function listPartKeys(i18nDir) {
    const dir = path.join(i18nDir, 'parts');
    const keys = new Set();
    if (!fs.existsSync(dir)) return keys;
    for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith('.json') || f === 'index.json') continue;
        for (const k of Object.keys(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))) keys.add(k);
    }
    return keys;
}

/** Index the entry lines of a big locale file: key -> { line, indent, comma }. */
function indexEntries(lines) {
    const map = new Map();
    lines.forEach((line, i) => {
        const m = ENTRY_RE.exec(line);
        if (!m) return;
        map.set(JSON.parse(m[2]), { line: i, indent: m[1], valueText: m[3], comma: m[4] === ',' });
    });
    return map;
}

/**
 * Project shard values into one big-file text. Returns { text, drift: [{key, kind, expected, actual}] }.
 * kind: 'value' (differs) | 'missing' (absent from big file).
 */
function projectLocale(text, wanted /* Map key -> {value, shard} */) {
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    const entries = indexEntries(lines);
    const drift = [];
    const toInsert = [];
    for (const [key, { value, shard }] of wanted) {
        const e = entries.get(key);
        if (!e) { drift.push({ key, kind: 'missing', expected: value }); toInsert.push({ key, value, shard }); continue; }
        let actual;
        try { actual = JSON.parse(e.valueText); } catch { actual = undefined; }
        if (actual !== value) {
            drift.push({ key, kind: 'value', expected: value, actual });
            lines[e.line] = `${e.indent}${JSON.stringify(key)}: ${JSON.stringify(value)}${e.comma ? ',' : ''}`;
        }
    }
    // insert missing keys after the last line owned by the same shard, else before the closing brace
    const lastLineOfShard = new Map();
    for (const [key, { shard }] of wanted) {
        const e = entries.get(key);
        if (e && (!lastLineOfShard.has(shard) || e.line > lastLineOfShard.get(shard))) lastLineOfShard.set(shard, e.line);
    }
    let closing = lines.length - 1;
    while (closing > 0 && lines[closing].trim() !== '}') closing--;
    const lastEntryLine = Math.max(...[...entries.values()].map((x) => x.line));
    const inserts = []; // {after, line}
    for (const it of toInsert) {
        const after = lastLineOfShard.has(it.shard) ? lastLineOfShard.get(it.shard) : lastEntryLine;
        inserts.push({ after, key: it.key, value: it.value });
        lastLineOfShard.set(it.shard, after); // keep grouped; order handled below
    }
    // apply from bottom to top; within the same anchor keep shard order
    const byAnchor = new Map();
    for (const ins of inserts) (byAnchor.get(ins.after) || byAnchor.set(ins.after, []).get(ins.after)).push(ins);
    for (const anchor of [...byAnchor.keys()].sort((a, b) => b - a)) {
        const group = byAnchor.get(anchor);
        const anchorEntry = [...entries.values()].find((x) => x.line === anchor);
        const anchorHadComma = anchorEntry ? anchorEntry.comma : true;
        const newLines = group.map((g, i) => {
            const last = i === group.length - 1;
            return `  ${JSON.stringify(g.key)}: ${JSON.stringify(g.value)}${last && !anchorHadComma ? '' : ','}`;
        });
        if (!anchorHadComma) lines[anchor] = lines[anchor].replace(/\s*$/, ',');
        lines.splice(anchor + 1, 0, ...newLines);
    }
    void closing;
    return { text: lines.join(eol), drift };
}

function wantedFor(shards, locale) {
    const wanted = new Map();
    for (const [shard, byLocale] of Object.entries(shards)) {
        for (const [k, v] of Object.entries(byLocale[locale] || {})) wanted.set(k, { value: v, shard });
    }
    return wanted;
}

/** Full check/write. opts: { i18nDir, shardDir, write } -> { ok, problems, drift: {locale: [...]}, written: [] } */
function run(opts = {}) {
    const i18nDir = opts.i18nDir || DEFAULT_I18N_DIR;
    const shardDir = opts.shardDir || DEFAULT_SHARD_DIR;
    const { shards, problems } = loadShards(shardDir);
    const partKeys = listPartKeys(i18nDir);
    for (const [name, byLocale] of Object.entries(shards)) {
        for (const k of Object.keys(byLocale['zh-TW'] || {})) {
            if (partKeys.has(k)) problems.push(`shard ${name}: key also defined in resources/i18n/parts (runtime merge conflict): ${k}`);
        }
    }
    const drift = {};
    const written = [];
    for (const locale of LOCALES) {
        const file = path.join(i18nDir, `${locale}.json`);
        const text = fs.readFileSync(file, 'utf8');
        const res = projectLocale(text, wantedFor(shards, locale));
        drift[locale] = res.drift;
        if (opts.write && res.drift.length > 0 && problems.length === 0) {
            JSON.parse(res.text); // never write a broken file
            fs.writeFileSync(file, res.text);
            written.push(locale);
        }
    }
    const drifted = LOCALES.some((l) => drift[l].length > 0);
    const ok = problems.length === 0 && (opts.write ? true : !drifted);
    return { ok, problems, drift, written, shardNames: Object.keys(shards) };
}

/** Create shard files from the big files for keys starting with any prefix. Does not modify the big files. */
function extract(shardName, prefixes, opts = {}) {
    if (!SHARD_NAME_RE.test(shardName)) throw new Error(`bad shard name: ${shardName}`);
    const i18nDir = opts.i18nDir || DEFAULT_I18N_DIR;
    const shardDir = opts.shardDir || DEFAULT_SHARD_DIR;
    const picked = {};
    for (const locale of LOCALES) {
        const obj = JSON.parse(fs.readFileSync(path.join(i18nDir, `${locale}.json`), 'utf8'));
        picked[locale] = {};
        for (const [k, v] of Object.entries(obj)) if (prefixes.some((p) => k.startsWith(p))) picked[locale][k] = v;
    }
    const base = Object.keys(picked['zh-TW']);
    for (const locale of LOCALES.slice(1)) {
        const ks = Object.keys(picked[locale]);
        if (ks.length !== base.length || ks.some((k) => !(k in picked['zh-TW']))) {
            throw new Error(`key sets differ between zh-TW and ${locale}; fix alignment before extracting`);
        }
    }
    if (base.length === 0) throw new Error('no keys matched');
    fs.mkdirSync(shardDir, { recursive: true });
    for (const locale of LOCALES) {
        fs.writeFileSync(path.join(shardDir, `${shardName}.${locale}.json`), JSON.stringify(picked[locale], null, 2) + '\n');
    }
    return base.length;
}

function main() {
    const args = process.argv.slice(2);
    const arg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
    if (args.includes('--extract')) {
        const prefixes = (arg('--prefix') || '').split(',').filter(Boolean);
        const n = extract(arg('--extract'), prefixes);
        console.log(`[i18n-shards] extracted ${n} keys x ${LOCALES.length} locales into i18n-src/${arg('--extract')}.<locale>.json`);
        return;
    }
    const write = args.includes('--write');
    const r = run({ write });
    r.problems.forEach((p) => console.error(`[i18n-shards] problem: ${p}`));
    for (const l of LOCALES) {
        for (const d of r.drift[l]) console.error(`[i18n-shards] ${write ? 'fixed' : 'drift'} ${l} ${d.kind}: ${d.key}`);
    }
    if (!r.ok) {
        console.error('[i18n-shards] FAIL: edit i18n-src/<shard>.<locale>.json (authoritative) and run: node tools_node/i18n-shards.js --write');
        process.exit(1);
    }
    console.log(write ? `[i18n-shards] projection regenerated (${r.written.join(',') || 'no change'})` : `[i18n-shards] OK: ${r.shardNames.length} shard(s), big files in sync`);
}

if (require.main === module) main();

module.exports = { LOCALES, loadShards, projectLocale, run, extract };
