'use strict';

/**
 * doc-id-worktree-floor.js
 *
 * Extra allocation-floor sources beyond the base ref and the reservation
 * ledger (PROG-2-11026):
 *   - every git worktree of this repository, read from the filesystem so that
 *     uncommitted registry additions (which bypassed reserveDocId) count;
 *   - head branches of open pull requests (gh pr list), read via
 *     `git show origin/<branch>:<shard>` (per-entry files by name only),
 *     for ids not yet on the base ref.
 *
 * Failures (no gh, offline, missing refs) degrade to warnings and never block
 * allocation. Helpers are injected by the guard to avoid a circular require.
 */

const path = require('path');
const entryStore = require('./doc-id-entry-store');

const cache = new Map();

function normalizePath(value) {
  return String(value || '').replace(/\\/g, '/');
}

function defaultGhRunner(root, args, timeout) {
  const cp = require('child_process');
  return cp.spawnSync('gh', args, { cwd: root, encoding: 'utf8', timeout, windowsHide: true });
}

/** Worktree paths from `git worktree list --porcelain`; the first is the main directory. */
function listWorktrees(root, helpers) {
  const out = helpers.gitStdout(root, ['worktree', 'list', '--porcelain']);
  if (!out) return [];
  return out.split('\n')
    .filter((line) => line.startsWith('worktree '))
    .map((line) => line.slice('worktree '.length).trim());
}

function addIds(target, entries, helpers) {
  for (const entry of entries) {
    if (helpers.splitDocId(entry.id)) target.add(entry.id);
  }
}

function maxByPrefix(ids, helpers) {
  const max = {};
  for (const id of ids) {
    const parsed = helpers.splitDocId(id);
    if (parsed) max[parsed.prefix] = Math.max(max[parsed.prefix] || 0, parsed.number);
  }
  return max;
}

function collectWorktreeSources(root, policy, helpers, warnings) {
  const sources = [];
  const worktrees = listWorktrees(root, helpers);
  const mainDir = worktrees[0] ? path.resolve(worktrees[0]) : null;
  for (const wt of worktrees) {
    const ids = new Set();
    try {
      addIds(ids, helpers.readShardEntries(wt, null, policy), helpers);
    } catch (error) {
      warnings.push(`doc-id floor: cannot read registry shards in worktree ${normalizePath(wt)}: ${error.message}`);
      continue;
    }
    sources.push({ kind: 'worktree', label: normalizePath(wt), ids });
  }
  if (mainDir) {
    const shardDir = normalizePath(policy.shardDir);
    const registryDirs = [shardDir, policy.entryDir].filter(Boolean).map((dir) => `${normalizePath(dir)}/`);
    const dirty = helpers.gitStdout(mainDir, ['status', '--porcelain', '--', ...registryDirs]);
    if (dirty && dirty.trim()) {
      warnings.push(`doc-id floor: main directory ${normalizePath(mainDir)} has uncommitted registry changes under ${registryDirs.join(' or ')}; commit them or allocate there only via reserveDocId.`);
    }
  }
  return sources;
}

function collectOpenPrSources(root, policy, helpers, options, warnings) {
  if (options.skipOpenPrs || (!options.ghRunner && process.env.DOC_ID_SKIP_OPEN_PRS === '1')) return [];
  const timeout = policy.fetchTimeoutMs;
  const runner = options.ghRunner || ((args) => defaultGhRunner(root, args, timeout));
  let branches;
  try {
    const result = runner(['pr', 'list', '--state', 'open', '--json', 'headRefName', '--limit', '200']);
    if (!result || result.error || result.status !== 0) {
      const reason = (result && ((result.error && result.error.message) || String(result.stderr || '').trim())) || 'no result';
      warnings.push(`doc-id floor: open PR branches unavailable (gh pr list failed: ${reason}); floor excludes unmerged PR ids.`);
      return [];
    }
    branches = JSON.parse(result.stdout || '[]').map((pr) => pr && pr.headRefName).filter(Boolean);
  } catch (error) {
    warnings.push(`doc-id floor: open PR branches unavailable (${error.message}); floor excludes unmerged PR ids.`);
    return [];
  }
  const remote = policy.fetchRemote || 'origin';
  if (branches.length && !options.skipFetch && process.env.DOC_ID_SKIP_FETCH !== '1' && policy.fetchRemote) {
    const refspecs = branches.map((b) => `+refs/heads/${b}:refs/remotes/${remote}/${b}`);
    const fetched = helpers.runGit(root, ['fetch', '--quiet', '--no-tags', remote, ...refspecs], { timeout });
    if (fetched.status !== 0) warnings.push('doc-id floor: fetching open PR branches failed; using whatever refs are already local.');
  }
  const shardDir = normalizePath(policy.shardDir);
  const sources = [];
  for (const branch of branches) {
    const ref = `${remote}/${branch}`;
    const listing = helpers.gitStdout(root, ['ls-tree', '--name-only', ref, '--', `${shardDir}/`], { timeout });
    if (listing === null) continue; // branch ref not available locally
    const ids = new Set();
    for (const file of listing.split('\n').map((l) => l.trim()).filter((l) => /^registry-[a-z0-9-]+\.json$/i.test(path.basename(l)))) {
      const text = helpers.gitStdout(root, ['show', `${ref}:${file}`], { timeout });
      if (text === null) continue; // shard missing on this branch
      try {
        addIds(ids, helpers.entriesFromShardJson(JSON.parse(text)), helpers);
      } catch (_) { /* unreadable shard on a PR branch: skip */ }
    }
    const entryFiles = entryStore.listEntryFilesAtRef(root, ref, policy.entryDir, { timeout }) || [];
    addIds(ids, entryFiles.map((file) => ({ id: entryStore.idFromEntryPath(file) })), helpers);
    sources.push({ kind: 'open-pr', label: ref, ids });
  }
  return sources;
}

/**
 * Collect worktree and open-PR ids. Cached per process run (keyed by root)
 * unless options.noCache is set. Returns { ids, sources, warnings }.
 */
function collectExtraFloor(root, policy, helpers, options = {}) {
  const key = normalizePath(path.resolve(root));
  if (!options.noCache && cache.has(key)) return cache.get(key);
  const warnings = [];
  const sources = [
    ...collectWorktreeSources(root, policy, helpers, warnings),
    ...collectOpenPrSources(root, policy, helpers, options, warnings),
  ];
  const ids = new Set();
  for (const source of sources) {
    source.maxByPrefix = maxByPrefix(source.ids, helpers);
    for (const id of source.ids) ids.add(id);
  }
  const result = { ids, sources, warnings };
  if (options.warn !== false) for (const text of warnings) (options.onWarning || console.warn)(`WARN ${text}`);
  if (!options.noCache) cache.set(key, result);
  return result;
}

function clearFloorCache() {
  cache.clear();
}

module.exports = { collectExtraFloor, clearFloorCache, listWorktrees, maxByPrefix };
