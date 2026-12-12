#!/usr/bin/env node
// i18n-permission-check.js — translation-manager permission gate for i18n files (PROG-2-12160).
// Policy table: docs/i18n-translation-policy.json (managers, paths, severities) - nothing is hard-coded here.
//   - A non-manager PR that changes a translation shard (i18n-src/*)            -> severity.shardChangedByNonManager (default warn)
//   - ... that changes a MIGRATED key (owned by a shard) in a projection file   -> severity.migratedKeyChangedInProjectionByNonManager (default error)
//   - ... that changes an unmigrated key in a projection file                   -> severity.unmigratedKeyChangedInProjectionByNonManager
//     (default allow while the split is in progress; flip to error once every key is sharded)
// Manager identity: actor id in policy actors (env I18N_ACTOR, else GITHUB_ACTOR) or branch starting with a policy branchPrefix
// (env I18N_BRANCH, else GITHUB_HEAD_REF, else current branch). Base ref: env I18N_BASE_REF, default origin/master.
// If the base ref is unavailable the check is skipped with a note.
'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const POLICY_FILE = 'docs/i18n-translation-policy.json';
const SHARD_RE = /^i18n-src\/[A-Za-z0-9_-]+\.(zh-TW|zh-CN|en|ja)\.json$/;

function git(root, args) { return cp.execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); }
function parse(text) { try { return JSON.parse(text); } catch { return {}; } }
function loadPolicy(root) { return JSON.parse(fs.readFileSync(path.join(root, POLICY_FILE), 'utf8')); }

function isManager(policy, actor, branch) {
    const m = policy.translationManagers || {};
    if (actor && (m.actors || []).includes(actor)) return true;
    return !!branch && (m.branchPrefixes || []).some((p) => branch.startsWith(p));
}

/** Pure decision. Returns { errors, warnings }. */
function evaluate({ policy, manager, changedShardFiles, changedKeys /* {file: string[]} */, migratedKeys /* Set */ }) {
    const errors = [];
    const warnings = [];
    if (manager) return { errors, warnings };
    const sev = policy.severity || {};
    const emit = (level, msg) => { if (level === 'error') errors.push(msg); else if (level === 'warn') warnings.push(msg); };
    if (changedShardFiles.length) emit(sev.shardChangedByNonManager || 'warn', `translation shard(s) changed by a non-manager: ${changedShardFiles.join(', ')}. Add an i18n-requests/*.json request instead.`);
    for (const [file, keys] of Object.entries(changedKeys)) {
        const migrated = keys.filter((k) => migratedKeys.has(k));
        const other = keys.filter((k) => !migratedKeys.has(k));
        if (migrated.length) emit(sev.migratedKeyChangedInProjectionByNonManager || 'error', `${file}: projected (shard-owned) keys changed by a non-manager: ${migrated.slice(0, 5).join(', ')}${migrated.length > 5 ? ` (+${migrated.length - 5})` : ''}. Edit the shard via the translation manager.`);
        if (other.length) emit(sev.unmigratedKeyChangedInProjectionByNonManager || 'allow', `${file}: ${other.length} unmigrated key(s) changed by a non-manager (policy: ${sev.unmigratedKeyChangedInProjectionByNonManager || 'allow'}): ${other.slice(0, 3).join(', ')}`);
    }
    return { errors, warnings };
}

function diffKeys(a, b) {
    const out = [];
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[k] !== b[k]) out.push(k);
    return out;
}

function run(opts = {}) {
    const root = opts.root || ROOT;
    const ref = opts.ref || require('./i18n-base-ref').resolveBaseRef(root);
    const policy = loadPolicy(root);
    let branch = opts.branch || process.env.I18N_BRANCH || process.env.GITHUB_HEAD_REF || '';
    if (!branch) { try { branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim(); } catch { branch = ''; } }
    const actor = opts.actor || process.env.I18N_ACTOR || process.env.GITHUB_ACTOR || '';
    let changed;
    try { changed = git(root, ['diff', '--name-only', ref, 'HEAD']).split('\n').filter(Boolean); } catch { return { skipped: true, ref, errors: [], warnings: [] }; }
    const manager = isManager(policy, actor, branch);
    const exclude = new Set();
    const changedShardFiles = changed.filter((f) => SHARD_RE.test(f) && !exclude.has(f));
    const migratedKeys = new Set();
    for (const f of fs.existsSync(path.join(root, 'i18n-src')) ? fs.readdirSync(path.join(root, 'i18n-src')) : []) {
        if (/\.zh-TW\.json$/.test(f)) for (const k of Object.keys(parse(fs.readFileSync(path.join(root, 'i18n-src', f), 'utf8')))) migratedKeys.add(k);
    }
    for (const f of changed.filter((x) => /^i18n-src\/.*\.zh-TW\.json$/.test(x))) { // shards deleted/renamed in this change still count
        try { for (const k of Object.keys(parse(git(root, ['show', `${ref}:${f}`])))) migratedKeys.add(k); } catch { /* new file */ }
    }
    const changedKeys = {};
    if (!manager) {
        for (const f of (policy.projectionFiles || []).filter((x) => changed.includes(x))) {
            let base = {};
            try { base = parse(git(root, ['show', `${ref}:${f}`])); } catch { base = {}; }
            const keys = diffKeys(base, parse(fs.readFileSync(path.join(root, f), 'utf8')));
            if (keys.length) changedKeys[f] = keys;
        }
    }
    const r = evaluate({ policy, manager, changedShardFiles, changedKeys, migratedKeys });
    return { skipped: false, ref, manager, actor, branch, ...r };
}

function main() {
    const r = run();
    if (r.skipped) { console.log(`[i18n-permission] skipped: base ref ${r.ref} not available`); return; }
    r.warnings.forEach((w) => console.warn(`[i18n-permission] WARN ${w}`));
    r.errors.forEach((e) => console.error(`[i18n-permission] ERROR ${e}`));
    if (r.errors.length) process.exit(1);
    console.log(`[i18n-permission] OK (manager=${r.manager}, actor=${r.actor || '-'}, branch=${r.branch || '-'})`);
}

if (require.main === module) main();

module.exports = { evaluate, isManager, run, loadPolicy };
