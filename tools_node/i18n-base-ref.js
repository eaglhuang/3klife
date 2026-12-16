// i18n-base-ref.js — pick the comparison base for i18n gates (PROG-2-12161).
// CI (pull_request) checks out a merge commit: HEAD^1 is the base tip the merge was built on, so diffing against it shows exactly
// the PR's own changes even if master moved afterwards. Locally: merge-base with origin/master, else origin/master.
'use strict';
const cp = require('child_process');

function git(root, args) { return cp.execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }

function resolveBaseRef(root, explicit) {
    const env = explicit || process.env.I18N_BASE_REF;
    if (env) return env;
    try { git(root, ['rev-parse', '--verify', 'HEAD^2']); git(root, ['rev-parse', '--verify', 'HEAD^1']); return 'HEAD^1'; } catch { /* not a merge commit */ }
    try { return git(root, ['merge-base', 'origin/master', 'HEAD']); } catch { /* no history */ }
    return 'origin/master';
}

module.exports = { resolveBaseRef };
