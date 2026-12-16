#!/usr/bin/env node
// i18n-requests-check.js — validate i18n translation request files (PROG-2-12156).
// Request files: i18n-requests/<task-or-pr>.json, schema: i18n-requests/i18n-request.schema.json.
// Files whose name starts with "_" are ignored (examples/templates).
//
// Errors (exit 1): bad shape, bad key format, key not globally unique (locale files, shards, parts, other requests),
//                  zhTW wider than maxWidth.
// Warnings (exit 0): zhTW text identical to an existing key's zhTW -> reuse that key (common.* first) instead of a new one.
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const KEY_RE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/;
const FIELDS = ['key', 'zhTW', 'screen', 'maxWidth', 'note'];

/** Width in full-width cells: ASCII (and half-width) = 0.5, everything else = 1. Placeholders like {0} count as 1 cell. */
function textWidth(text) {
    const stripped = String(text).replace(/\{\d+\}/g, '國');
    let w = 0;
    for (const ch of stripped) w += ch.charCodeAt(0) < 0x2e80 ? 0.5 : 1;
    return w;
}

function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }

/** Existing keys -> zhTW text, from big file, parts, shards. Also returns where each key lives. */
function loadExisting(root) {
    const keys = new Map(); // key -> { zh, where }
    const add = (obj, where) => { for (const [k, v] of Object.entries(obj)) if (!keys.has(k)) keys.set(k, { zh: typeof v === 'string' ? v : '', where }); };
    add(readJson(path.join(root, 'assets/resources/i18n/zh-TW.json')), 'assets/resources/i18n/zh-TW.json');
    const parts = path.join(root, 'assets/resources/i18n/parts');
    if (fs.existsSync(parts)) for (const f of fs.readdirSync(parts)) if (f.endsWith('.zh-TW.json')) add(readJson(path.join(parts, f)), `parts/${f}`);
    const src = path.join(root, 'i18n-src');
    if (fs.existsSync(src)) for (const f of fs.readdirSync(src)) if (f.endsWith('.zh-TW.json')) add(readJson(path.join(src, f)), `i18n-src/${f}`);
    return keys;
}

/** Shard-owned zh-TW text per key (i18n-src). A request whose key is already a shard key with identical zhTW is "fulfilled" by the translation manager. */
function loadShardZh(root) {
    const m = new Map();
    const src = path.join(root, 'i18n-src');
    if (fs.existsSync(src)) for (const f of fs.readdirSync(src)) if (f.endsWith('.zh-TW.json')) for (const [k, v] of Object.entries(readJson(path.join(src, f)))) m.set(k, v);
    return m;
}

function listRequestFiles(dir) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_') && f !== 'i18n-request.schema.json').sort();
}

/** @returns {{errors: string[], warnings: string[], count: number}} */
function checkRequests(opts = {}) {
    const root = opts.root || ROOT;
    const dir = opts.requestsDir || path.join(root, 'i18n-requests');
    const errors = [];
    const warnings = [];
    const existing = loadExisting(root);
    const shardZh = loadShardZh(root);
    const zhIndex = new Map(); // zh text -> key (first wins)
    for (const [k, v] of existing) if (v.zh && !zhIndex.has(v.zh)) zhIndex.set(v.zh, k);
    const seenInRequests = new Map(); // key -> file
    const seenZh = new Map(); // zh -> `file:key`
    let count = 0;
    for (const f of listRequestFiles(dir)) {
        let doc;
        try { doc = readJson(path.join(dir, f)); } catch (e) { errors.push(`${f}: invalid JSON (${e.message})`); continue; }
        if (!doc || typeof doc !== 'object' || Array.isArray(doc)) { errors.push(`${f}: root must be an object {task, requests}`); continue; }
        if (typeof doc.task !== 'string' || !doc.task) errors.push(`${f}: "task" must be a non-empty string`);
        if (!Array.isArray(doc.requests) || doc.requests.length === 0) { errors.push(`${f}: "requests" must be a non-empty array`); continue; }
        doc.requests.forEach((r, i) => {
            const at = `${f}[${i}]`;
            if (!r || typeof r !== 'object') { errors.push(`${at}: must be an object`); return; }
            for (const x of Object.keys(r)) if (!FIELDS.includes(x)) errors.push(`${at}: unknown field "${x}"`);
            for (const x of ['key', 'zhTW', 'screen', 'note']) if (typeof r[x] !== 'string' || !r[x].trim()) errors.push(`${at}: "${x}" must be a non-empty string`);
            if (typeof r.maxWidth !== 'number' || !(r.maxWidth > 0)) errors.push(`${at}: "maxWidth" must be a number > 0`);
            if (typeof r.key !== 'string') return;
            count++;
            if (!KEY_RE.test(r.key)) errors.push(`${at}: key "${r.key}" must look like screen.part.name (letters/digits/_ segments joined by dots)`);
            const fulfilled = shardZh.has(r.key) && shardZh.get(r.key) === r.zhTW; // already merged into a shard by the translation manager
            if (fulfilled) { if (!seenInRequests.has(r.key)) seenInRequests.set(r.key, f); else errors.push(`${at}: key "${r.key}" is also requested in ${seenInRequests.get(r.key)}`); return; }
            if (existing.has(r.key)) errors.push(`${at}: key "${r.key}" already exists (${existing.get(r.key).where}); reuse it instead of requesting`);
            if (seenInRequests.has(r.key)) errors.push(`${at}: key "${r.key}" is also requested in ${seenInRequests.get(r.key)}`);
            else seenInRequests.set(r.key, f);
            if (typeof r.zhTW === 'string' && typeof r.maxWidth === 'number') {
                const w = textWidth(r.zhTW);
                if (w > r.maxWidth) errors.push(`${at}: zhTW width ${w} exceeds maxWidth ${r.maxWidth}`);
            }
            if (typeof r.zhTW === 'string' && r.zhTW) {
                const hit = zhIndex.get(r.zhTW);
                if (hit) warnings.push(`${at}: zhTW "${r.zhTW}" is identical to existing key "${hit}" - reuse it (common.* first) instead of adding "${r.key}"`);
                const prev = seenZh.get(r.zhTW);
                if (prev) warnings.push(`${at}: zhTW "${r.zhTW}" is identical to pending request ${prev}`);
                else seenZh.set(r.zhTW, `${f}:${r.key}`);
            }
        });
    }
    return { errors, warnings, count };
}

function main() {
    const r = checkRequests();
    r.warnings.forEach((w) => console.warn(`[i18n-requests] WARN ${w}`));
    r.errors.forEach((e) => console.error(`[i18n-requests] ERROR ${e}`));
    if (r.errors.length) process.exit(1);
    console.log(`[i18n-requests] OK: ${r.count} request(s), ${r.warnings.length} warning(s)`);
}

if (require.main === module) main();

module.exports = { checkRequests, textWidth, KEY_RE };
