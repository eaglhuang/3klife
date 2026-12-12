#!/usr/bin/env node
// doc-id-legacy-freeze-check.js — legacy doc-id registry shards are frozen (PROG-2-12171).
// New doc_ids are registered as one file per entry (docs/doc-id-registry-entries/..., PROG-2-11156).
// This guard compares the legacy shard files (docs/doc-id-registry-shards/**/*.json, incl. auto-parts) with the PR base as
// id -> record maps (layout-only changes such as --reshard-current are ignored):
//   ADDED id            -> error   (register through an entry file: node tools_node/doc-id-registry.js --assign <path>)
//   changed/removed id  -> warning (renumber/title tooling may still rewrite legacy records)
// Policy: tools_node/lib/doc-id-allocation-policy.json "legacyFreeze": { enforce, allowBranchPrefixes }.
// Base ref: env I18N_BASE_REF, else HEAD^1 of a pull_request merge commit, else merge-base with origin/master. Skips if unavailable.
'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { resolveBaseRef } = require('./i18n-base-ref');

const ROOT = path.resolve(__dirname, '..');
const POLICY = require('./lib/doc-id-allocation-policy.json');
const SHARD_PREFIX = `${POLICY.shardDir || 'docs/doc-id-registry-shards'}/`;

function git(root, args) { return cp.execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); }

function entriesOf(raw) {
    const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.entries) ? raw.entries : []);
    return list.filter((e) => e && typeof e.id === 'string');
}

/** Pure: base/head are Maps id -> JSON string of the record. */
function compareLegacy(base, head) {
    const added = [];
    const changed = [];
    const removed = [];
    for (const [id, rec] of head) {
        if (!base.has(id)) added.push(id);
        else if (base.get(id) !== rec) changed.push(id);
    }
    for (const id of base.keys()) if (!head.has(id)) removed.push(id);
    return { added, changed, removed };
}

function isLegacyShard(file) { return file.startsWith(SHARD_PREFIX) && file.endsWith('.json') && !file.endsWith('.shardrc.json') && !file.endsWith('registry-index.json'); }

function mapFrom(files, read) {
    const m = new Map();
    for (const f of files) {
        let raw;
        try { raw = JSON.parse(read(f)); } catch { continue; }
        for (const e of entriesOf(raw)) {
            if (!m.has(e.id)) m.set(e.id, JSON.stringify({ path: e.path, title: e.title, category: e.category, subtype: e.subtype || '' }));
        }
    }
    return m;
}

function run(opts = {}) {
    const root = opts.root || ROOT;
    const ref = opts.ref || resolveBaseRef(root);
    const cfg = POLICY.legacyFreeze || { enforce: false, allowBranchPrefixes: [] };
    let baseFiles;
    try { baseFiles = git(root, ['ls-tree', '-r', '--name-only', ref, SHARD_PREFIX]).split('\n').filter(isLegacyShard); } catch { return { skipped: true, ref, errors: [], warnings: [] }; }
    const headFiles = [];
    const walk = (rel) => {
        const abs = path.join(root, rel);
        if (!fs.existsSync(abs)) return;
        for (const d of fs.readdirSync(abs, { withFileTypes: true })) {
            const r = `${rel}/${d.name}`;
            if (d.isDirectory()) walk(r); else if (isLegacyShard(r)) headFiles.push(r);
        }
    };
    walk(SHARD_PREFIX.replace(/\/$/, ''));
    headFiles.sort(); baseFiles.sort();
    const base = mapFrom(baseFiles, (f) => git(root, ['show', `${ref}:${f}`]));
    const head = mapFrom(headFiles, (f) => fs.readFileSync(path.join(root, f), 'utf8'));
    const d = compareLegacy(base, head);
    let branch = opts.branch || process.env.I18N_BRANCH || process.env.GITHUB_HEAD_REF || '';
    if (!branch) { try { branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim(); } catch { branch = ''; } }
    const allowed = (cfg.allowBranchPrefixes || []).some((p) => branch.startsWith(p));
    const errors = [];
    const warnings = [];
    const sample = (a) => a.slice(0, 5).join(', ') + (a.length > 5 ? ` (+${a.length - 5})` : '');
    if (d.added.length && !allowed) {
        const msg = `legacy doc-id registry shards are frozen; ${d.added.length} id(s) added there: ${sample(d.added)}. Register via an entry file (node tools_node/doc-id-registry.js --assign <path>).`;
        if (cfg.enforce) errors.push(msg); else warnings.push(msg);
    }
    if (d.changed.length) warnings.push(`legacy shard record(s) changed: ${sample(d.changed)}`);
    if (d.removed.length) warnings.push(`legacy shard record(s) removed: ${sample(d.removed)}`);
    return { skipped: false, ref, branch, errors, warnings, diff: d };
}

function main() {
    const r = run();
    if (r.skipped) { console.log(`[doc-id-freeze] skipped: base ref ${r.ref} not available`); return; }
    r.warnings.forEach((w) => console.warn(`[doc-id-freeze] WARN ${w}`));
    r.errors.forEach((e) => console.error(`[doc-id-freeze] ERROR ${e}`));
    if (r.errors.length) process.exit(1);
    console.log(`[doc-id-freeze] OK vs ${r.ref}`);
}

if (require.main === module) main();

module.exports = { compareLegacy, run };
