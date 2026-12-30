'use strict';

/**
 * Cross-worktree / cross-branch / cross-PR task-card id occupancy.
 *
 * The local task-id guard only sees the current worktree. Parallel agents
 * working from other worktrees, unmerged branches, or open pull requests
 * could therefore pick the same id. This module widens the occupancy view:
 *
 *   1. base ref (origin/master) task cards and task stores
 *   2. unmerged local + remote branches (commit messages and touched paths)
 *   3. recent pull requests (title, head branch, body) via `gh`
 *   4. a shared reservation ledger in the git common dir, visible to every
 *      local worktree of the same clone (atomic via a `wx` lockfile)
 *   5. reservation refs on the remote (refs/atm-reservations/<id>), created
 *      only if absent, so a separate clone also sees an unpushed reservation
 *
 * Every remote source is best-effort: when git/gh/network is unavailable the
 * caller gets warnings and the local guard still applies.
 */

const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const DEFAULT_POLICY = Object.freeze(require('./task-id-allocation-policy.json'));

const occupancyCache = new Map();
const fetchedRoots = new Set();

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function idTokenRegex(prefix) {
  return new RegExp(`(?<![A-Za-z0-9-])${escapeRegExp(prefix)}-(\\d{4,})(?![0-9])`, 'g');
}

function runGit(root, args, options = {}) {
  const result = cp.spawnSync('git', ['-c', 'core.quotepath=off', ...args], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    timeout: options.timeoutMs,
    windowsHide: true,
    ...(options.input !== undefined ? { input: options.input } : {}),
    ...(options.env ? { env: { ...process.env, ...options.env } } : {}),
  });
  return {
    ok: result.status === 0,
    stdout: result.stdout || '',
    stderr: result.stderr || (result.error ? String(result.error.message || result.error) : ''),
  };
}

function normalizeFsPath(value) {
  return path.resolve(String(value || '')).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function isGitToplevel(root) {
  const result = runGit(root, ['rev-parse', '--show-toplevel']);
  return result.ok && normalizeFsPath(result.stdout.trim()) === normalizeFsPath(root);
}

function remoteChecksEnabled(root, options = {}) {
  if (options.remote === false) return false;
  if (process.env.TASK_ID_REMOTE_CHECK === '0') return false;
  if (options.remote === true) return true;
  return isGitToplevel(root);
}

function gitCommonDir(root) {
  const result = runGit(root, ['rev-parse', '--git-common-dir']);
  if (!result.ok) return null;
  return path.resolve(root, result.stdout.trim());
}

function refExists(root, ref) {
  return Boolean(ref) && runGit(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).ok;
}

function resolveBaseRef(root, policy, options = {}) {
  const warnings = [];
  const baseRef = process.env.TASK_ID_BASE_REF || options.baseRef || policy.baseRef;
  const skipFetch = options.skipFetch || process.env.TASK_ID_SKIP_FETCH === '1';
  const fetchKey = normalizeFsPath(root);
  if (!skipFetch && policy.fetchRemote && policy.fetchBranch && !fetchedRoots.has(fetchKey)) {
    fetchedRoots.add(fetchKey);
    const fetched = runGit(root, ['fetch', '--quiet', '--no-tags', policy.fetchRemote, policy.fetchBranch], {
      timeoutMs: policy.fetchTimeoutMs,
    });
    if (!fetched.ok) {
      warnings.push(`git fetch ${policy.fetchRemote} ${policy.fetchBranch} failed; using cached ${baseRef}`);
    }
  }
  if (!refExists(root, baseRef)) {
    warnings.push(`base ref ${baseRef} unavailable; base/unmerged occupancy skipped`);
    return { baseRef: null, warnings };
  }
  return { baseRef, warnings };
}

function addSource(map, taskId, source) {
  if (!map.has(taskId)) map.set(taskId, []);
  const list = map.get(taskId);
  if (!list.some((entry) => entry.kind === source.kind && entry.detail === source.detail)) {
    list.push(source);
  }
}

function collectTokens(text, prefix, onMatch) {
  const regex = idTokenRegex(prefix);
  let match = regex.exec(text);
  while (match) {
    onMatch(`${prefix}-${match[1]}`);
    match = regex.exec(text);
  }
}

function collectBaseRefIds(root, baseRef, prefix, policy, map) {
  const paths = Array.isArray(policy.baseScanPaths) ? policy.baseScanPaths : [];
  const listed = runGit(root, ['ls-tree', '-r', '--name-only', baseRef, '--', ...paths]);
  if (listed.ok) {
    for (const file of listed.stdout.split(/\r?\n/).filter(Boolean)) {
      collectTokens(path.posix.basename(file), prefix, (taskId) => addSource(map, taskId, {
        kind: 'base-ref',
        detail: `${baseRef}:${file}`,
      }));
    }
  }
  // Task-store entries only: a `"id": "<ID>"` field. Free-text mentions in
  // descriptions or notes are not a registered card.
  const grep = runGit(root, ['grep', '-h', '-o', '-E', taskStoreIdPattern(prefix), baseRef, '--', ...paths]);
  if (grep.ok) {
    collectTokens(grep.stdout, prefix, (taskId) => addSource(map, taskId, {
      kind: 'base-ref',
      detail: `${baseRef} task store`,
    }));
  }
}

function taskStoreIdPattern(prefix) {
  return `"id"[[:space:]]*:[[:space:]]*"${escapeRegExp(prefix)}-[0-9]{4,}"`;
}

/**
 * Occupancy from unmerged branches counts only real card evidence: a task-card
 * file whose basename is the id, or an `"id"` field added to a task store on
 * that commit. Commit-message text (e.g. "fix ... PROG-2-9999") is a mention,
 * not a claim, and is ignored.
 */
function collectUnmergedIds(root, baseRef, prefix, policy, map) {
  const selectors = Array.isArray(policy.unmergedRefSelectors) ? policy.unmergedRefSelectors : [];
  const scanPaths = Array.isArray(policy.baseScanPaths) ? policy.baseScanPaths : [];
  if (selectors.length === 0 || scanPaths.length === 0) return;
  const limit = Number(policy.unmergedCommitLimit) || 3000;
  const idRegex = new RegExp(`^${escapeRegExp(prefix)}-\\d{4,}$`);
  const log = runGit(root, [
    'log', ...selectors, '--not', baseRef,
    `--max-count=${limit}`, '--format=%x1e%h', '-p', '-U0', '--no-color',
    `-G${escapeRegExp(prefix)}-[0-9]`, '--', ...scanPaths,
  ]);
  if (!log.ok) return;
  const storeIdField = new RegExp(`"id"\\s*:\\s*"(${escapeRegExp(prefix)}-\\d{4,})"`);
  for (const record of log.stdout.split('\x1e').filter((chunk) => chunk.trim())) {
    const lines = record.split(/\r?\n/);
    const sha = lines[0].trim();
    let file = null;
    for (const line of lines.slice(1)) {
      if (line.startsWith('+++ ')) {
        const target = line.slice(4).trim();
        file = target.startsWith('b/') ? target.slice(2) : null;
        continue;
      }
      if (!file || !line.startsWith('+')) continue;
      const added = line.slice(1);
      let taskId = null;
      if (file.endsWith('.md')) {
        const base = path.posix.basename(file, '.md');
        if (idRegex.test(base)) taskId = base;
      } else {
        const match = storeIdField.exec(added);
        if (match && idRegex.test(match[1])) taskId = match[1];
      }
      if (taskId) {
        addSource(map, taskId, { kind: 'unmerged-commit', detail: `commit ${sha} (${file})` });
      }
    }
  }
}

function ghCandidates(policy) {
  const configured = Array.isArray(policy.ghExecutableCandidates) ? policy.ghExecutableCandidates : ['gh'];
  return [process.env.GH_PATH, ...configured].filter(Boolean);
}

function defaultGhRunner(root, args, policy) {
  let result = null;
  for (const executable of ghCandidates(policy)) {
    result = cp.spawnSync(executable, args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: policy.ghTimeoutMs,
      windowsHide: true,
    });
    if (!(result.error && result.error.code === 'ENOENT')) break;
  }
  if (result.status !== 0) {
    const reason = result.error ? String(result.error.message || result.error) : (result.stderr || '').trim();
    throw new Error(reason || `gh exited ${result.status}`);
  }
  return result.stdout || '[]';
}

function collectPullRequestIds(root, prefix, policy, map, options = {}) {
  if (process.env.TASK_ID_SKIP_GH === '1' && !options.ghRunner) {
    return null;
  }
  const runner = options.ghRunner || defaultGhRunner;
  const args = [
    'pr', 'list',
    '--state', policy.pullRequestState || 'all',
    '--limit', String(policy.pullRequestLimit || 300),
    '--search', prefix,
    '--json', 'number,title,headRefName,body,state',
  ];
  let prs;
  try {
    prs = JSON.parse(runner(root, args, policy));
  } catch (error) {
    return `gh pr list unavailable (${error.message}); pull-request occupancy skipped`;
  }
  for (const pr of Array.isArray(prs) ? prs : []) {
    const text = [pr.title, pr.headRefName, pr.body].filter(Boolean).join('\n');
    collectTokens(text, prefix, (taskId) => addSource(map, taskId, {
      kind: 'pull-request',
      detail: `PR #${pr.number} (${String(pr.state || '').toLowerCase()})`,
    }));
  }
  return null;
}

// ---------------------------------------------------------------------------
// Cross-clone reservation refs (refs/atm-reservations/<id> on the remote)
// ---------------------------------------------------------------------------

const EMPTY_TREE_SHA = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

function remoteReservationEnabled(policy) {
  if (process.env.TASK_ID_REMOTE_RESERVATION === '0') return false;
  return policy.remoteReservationEnabled !== false;
}

function reservationRef(policy, taskId) {
  return `${policy.remoteReservationRefPrefix}${taskId}`;
}

// A repo with no such remote has nothing to claim across clones: skip silently.
function hasReservationRemote(root, policy) {
  return runGit(root, ['remote', 'get-url', policy.remoteReservationRemote]).ok;
}

function firstLine(text) {
  return String(text || '').split(/\r?\n/).find((line) => line.trim()) || '';
}

/**
 * List reservation refs on the remote. Returns { ok, refs: Map<taskId, sha>,
 * reason }. ok=false means the remote could not be queried (offline, no
 * remote, timeout), never "no reservations".
 */
function listRemoteReservationRefs(root, policy, taskId) {
  if (!hasReservationRemote(root, policy)) return { ok: true, refs: new Map(), skipped: true };
  const pattern = taskId ? reservationRef(policy, taskId) : `${policy.remoteReservationRefPrefix}*`;
  const result = runGit(root, ['ls-remote', policy.remoteReservationRemote, pattern], {
    timeoutMs: policy.remoteReservationTimeoutMs,
  });
  if (!result.ok) return { ok: false, refs: new Map(), reason: firstLine(result.stderr) || 'git ls-remote failed' };
  const refs = new Map();
  for (const line of result.stdout.split(/\r?\n/)) {
    const match = line.match(/^([0-9a-f]{40,64})\s+(\S+)$/);
    if (!match || !match[2].startsWith(policy.remoteReservationRefPrefix)) continue;
    refs.set(match[2].slice(policy.remoteReservationRefPrefix.length), match[1]);
  }
  return { ok: true, refs };
}

// Best effort: read agentName/time of a foreign reservation for the collision message.
function describeRemoteReservation(root, policy, taskId) {
  const fetched = runGit(root, ['fetch', '--quiet', '--no-tags', policy.remoteReservationRemote, reservationRef(policy, taskId)], {
    timeoutMs: policy.remoteReservationTimeoutMs,
  });
  if (!fetched.ok) return {};
  const body = runGit(root, ['log', '-1', '--format=%B', 'FETCH_HEAD']);
  if (!body.ok) return {};
  try {
    const data = JSON.parse(body.stdout.trim());
    return { agentName: String(data.agentName || ''), reservedAt: String(data.reservedAt || '') };
  } catch {
    return {};
  }
}

/**
 * Create refs/atm-reservations/<id> only if it does not exist. The payload is
 * an empty-tree commit whose message holds only the id, agent name and time.
 * Never forces: a non-fast-forward push to an existing ref is rejected.
 * Returns { status: 'claimed', sha } | { status: 'taken', agentName?, reservedAt? }
 *       | { status: 'unavailable', reason }.
 */
function claimRemoteReservation(root, { taskId, agentName, reservedAt }, policy) {
  const ref = reservationRef(policy, taskId);
  if (!hasReservationRemote(root, policy)) return { status: 'skipped' };
  const existing = listRemoteReservationRefs(root, policy, taskId);
  if (!existing.ok) return { status: 'unavailable', reason: existing.reason };
  if (existing.refs.has(taskId)) return { status: 'taken', ...describeRemoteReservation(root, policy, taskId) };

  const tree = runGit(root, ['hash-object', '-t', 'tree', '-w', '--stdin'], { input: '' });
  const treeSha = tree.ok ? tree.stdout.trim() : EMPTY_TREE_SHA;
  const identity = {
    GIT_AUTHOR_NAME: 'atm-reservation',
    GIT_AUTHOR_EMAIL: 'atm-reservation@invalid',
    GIT_COMMITTER_NAME: 'atm-reservation',
    GIT_COMMITTER_EMAIL: 'atm-reservation@invalid',
    GIT_AUTHOR_DATE: reservedAt,
    GIT_COMMITTER_DATE: reservedAt,
  };
  const commit = runGit(root, ['commit-tree', treeSha, '-m', JSON.stringify({ taskId, agentName, reservedAt })], { env: identity });
  if (!commit.ok) return { status: 'unavailable', reason: firstLine(commit.stderr) || 'git commit-tree failed' };
  const sha = commit.stdout.trim();

  const pushed = runGit(root, ['push', '--quiet', policy.remoteReservationRemote, `${sha}:${ref}`], {
    timeoutMs: policy.remoteReservationTimeoutMs,
  });
  if (pushed.ok) return { status: 'claimed', sha };

  // Push failed: distinguish "someone else created it first" from "cannot push".
  const after = listRemoteReservationRefs(root, policy, taskId);
  if (after.ok && after.refs.get(taskId) === sha) return { status: 'claimed', sha };
  if (after.ok && after.refs.has(taskId)) return { status: 'taken', ...describeRemoteReservation(root, policy, taskId) };
  return { status: 'unavailable', reason: firstLine(pushed.stderr) || 'git push of reservation ref failed' };
}

/** Compare-and-delete: removes the ref only while it still points at sha. */
function releaseRemoteReservation(root, { taskId, sha }, policy) {
  if (!sha || !remoteReservationEnabled(policy)) return { ok: false, skipped: true };
  const ref = reservationRef(policy, taskId);
  const result = runGit(root, ['push', '--quiet', policy.remoteReservationRemote, `--force-with-lease=${ref}:${sha}`, `:${ref}`], {
    timeoutMs: policy.remoteReservationTimeoutMs,
  });
  return result.ok ? { ok: true } : { ok: false, reason: firstLine(result.stderr) || 'git push delete failed' };
}

// ---------------------------------------------------------------------------
// Shared reservation ledger (git common dir, shared by all local worktrees)
// ---------------------------------------------------------------------------

function ledgerPath(root, policy) {
  const commonDir = gitCommonDir(root);
  return commonDir ? path.join(commonDir, policy.reservationLedgerFile) : null;
}

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function withLedgerLock(filePath, fn) {
  const lockPath = `${filePath}.lock`;
  const deadline = Date.now() + 10000;
  for (;;) {
    try {
      fs.writeFileSync(lockPath, String(process.pid), { flag: 'wx' });
      break;
    } catch (error) {
      if (!error || error.code !== 'EEXIST') throw error;
      try {
        if (Date.now() - fs.statSync(lockPath).mtimeMs > 30000) {
          fs.unlinkSync(lockPath);
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() > deadline) {
        const busy = new Error('task id reservation ledger busy; retry shortly');
        busy.code = 'TASK_ID_RESERVATION_BUSY';
        throw busy;
      }
      sleepMs(50);
    }
  }
  try {
    return fn();
  } finally {
    try { fs.unlinkSync(lockPath); } catch { /* best effort */ }
  }
}

function readLedger(filePath) {
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(data.reservations) ? data.reservations : [];
  } catch {
    return [];
  }
}

function writeLedger(filePath, reservations) {
  const tempPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify({ version: 1, reservations }, null, 2)}\n`, 'utf8');
  fs.renameSync(tempPath, filePath);
}

function isExpired(entry, policy, now) {
  const reservedAt = Date.parse(entry.reservedAt || '');
  if (!Number.isFinite(reservedAt)) return true;
  return now - reservedAt > Number(policy.reservationTtlHours || 168) * 3600 * 1000;
}

function worktreeGone(entry, policy) {
  if (policy.pruneMissingWorktreeReservations === false || !entry.worktree) return false;
  return !fs.existsSync(entry.worktree);
}

// An entry backed by a remote reservation ref is dropped only once its card has
// landed: TTL expiry or a vanished worktree must not orphan the remote ref.
function pruneLedger(reservations, policy, now, landedIds) {
  return reservations.filter((entry) => {
    if (!entry || !entry.taskId) return false;
    if (landedIds && landedIds.has(entry.taskId)) return false;
    if (entry.remoteRefSha) return true;
    return !isExpired(entry, policy, now) && !worktreeGone(entry, policy);
  });
}

function listSharedReservations(root, policy = DEFAULT_POLICY, options = {}) {
  const filePath = ledgerPath(root, policy);
  if (!filePath) return [];
  const now = options.now || Date.now();
  return pruneLedger(readLedger(filePath), policy, now, null).map((entry) => ({
    ...entry,
    ledgerPath: filePath,
  }));
}

function sameWorktree(entry, root) {
  return normalizeFsPath(entry.worktree || '') === normalizeFsPath(root);
}

/**
 * Atomically claim taskId in the shared ledger and, when the remote is
 * reachable, in a remote reservation ref. Returns { ok: true, warning? } or
 * { ok: false, holder } when another agent, worktree or clone already holds it.
 */
function recordSharedReservation(root, { taskId, agentName }, policy = DEFAULT_POLICY, options = {}) {
  const filePath = ledgerPath(root, policy);
  if (!filePath) return { ok: true, skipped: true };
  const now = options.now || Date.now();
  let outcome = { ok: true };
  let landedRefs = [];
  withLedgerLock(filePath, () => {
    const current = readLedger(filePath);
    const reservations = pruneLedger(current, policy, now, options.landedIds || null);
    landedRefs = current.filter((entry) => entry && entry.remoteRefSha && !reservations.includes(entry));
    const holder = reservations.find((entry) => entry.taskId === taskId
      && !(entry.agentName === agentName && sameWorktree(entry, root)));
    if (holder) {
      outcome = { ok: false, holder };
      writeLedger(filePath, reservations);
      return;
    }
    const own = reservations.find((entry) => entry.taskId === taskId);
    const reservedAt = new Date(now).toISOString();
    let remoteRefSha = own && own.remoteRefSha ? own.remoteRefSha : '';
    if (!remoteRefSha && remoteReservationEnabled(policy)) {
      const claim = claimRemoteReservation(root, { taskId, agentName, reservedAt }, policy);
      if (claim.status === 'taken') {
        outcome = {
          ok: false,
          holder: {
            taskId,
            agentName: claim.agentName || 'another clone',
            worktree: `${policy.remoteReservationRemote} (${policy.remoteReservationRefPrefix})`,
            reservedAt: claim.reservedAt || '',
            remote: true,
          },
        };
        writeLedger(filePath, reservations);
        return;
      }
      if (claim.status === 'claimed') remoteRefSha = claim.sha;
      else if (claim.status === 'unavailable') outcome.warning = `reservation not claimed across clones (${claim.reason}); only this clone's worktrees can see it`;
    }
    const kept = reservations.filter((entry) => entry.taskId !== taskId);
    kept.push({
      taskId,
      agentName,
      worktree: path.resolve(root).replace(/\\/g, '/'),
      reservedAt: own && own.remoteRefSha ? own.reservedAt : reservedAt,
      ...(remoteRefSha ? { remoteRefSha } : {}),
    });
    writeLedger(filePath, kept);
  });
  for (const entry of landedRefs) releaseRemoteReservation(root, { taskId: entry.taskId, sha: entry.remoteRefSha }, policy);
  invalidateOccupancyCache();
  return outcome;
}

function dropSharedReservation(root, { taskId, agentName }, policy = DEFAULT_POLICY) {
  const filePath = ledgerPath(root, policy);
  if (!filePath || !fs.existsSync(filePath)) return false;
  let dropped = false;
  let removed = [];
  withLedgerLock(filePath, () => {
    const reservations = readLedger(filePath);
    const kept = reservations.filter((entry) => !(entry.taskId === taskId && entry.agentName === agentName && sameWorktree(entry, root)));
    dropped = kept.length !== reservations.length;
    removed = reservations.filter((entry) => !kept.includes(entry));
    if (dropped) writeLedger(filePath, kept);
  });
  for (const entry of removed) {
    if (entry.remoteRefSha) releaseRemoteReservation(root, { taskId: entry.taskId, sha: entry.remoteRefSha }, policy);
  }
  invalidateOccupancyCache();
  return dropped;
}

// ---------------------------------------------------------------------------
// Aggregated occupancy
// ---------------------------------------------------------------------------

function invalidateOccupancyCache() {
  occupancyCache.clear();
}

/**
 * @returns {{ enabled: boolean, baseRef: string|null, sources: Map<string, Array<{kind:string, detail:string}>>, reservations: Array<object>, warnings: string[] }}
 */
function collectRemoteOccupancy(root, prefix, options = {}) {
  const policy = { ...DEFAULT_POLICY, ...(options.policy || {}) };
  const empty = { enabled: false, baseRef: null, sources: new Map(), reservations: [], warnings: [] };
  if (!prefix || !remoteChecksEnabled(root, options)) return empty;

  const cacheKey = `${normalizeFsPath(root)}|${prefix}`;
  const cached = occupancyCache.get(cacheKey);
  const now = options.now || Date.now();
  if (!options.noCache && cached && now - cached.at < Number(policy.occupancyCacheMs || 0)) {
    return cached.value;
  }

  const sources = new Map();
  const { baseRef, warnings } = resolveBaseRef(root, policy, options);
  if (baseRef) {
    collectBaseRefIds(root, baseRef, prefix, policy, sources);
    collectUnmergedIds(root, baseRef, prefix, policy, sources);
  }
  const ghWarning = collectPullRequestIds(root, prefix, policy, sources, options);
  if (ghWarning) warnings.push(ghWarning);

  const reservations = listSharedReservations(root, policy, { now })
    .filter((entry) => String(entry.taskId).startsWith(`${prefix}-`));

  if (remoteReservationEnabled(policy)) {
    const listed = listRemoteReservationRefs(root, policy);
    if (!listed.ok) {
      warnings.push(`reservation refs unavailable (${listed.reason}); cross-clone reservations not checked`);
    } else {
      const ownShas = new Set(listSharedReservations(root, policy, { now }).map((entry) => entry.remoteRefSha).filter(Boolean));
      for (const [taskId, sha] of listed.refs) {
        if (!taskId.startsWith(`${prefix}-`) || ownShas.has(sha)) continue;
        addSource(sources, taskId, { kind: 'remote-reservation', detail: `${policy.remoteReservationRefPrefix}${taskId}` });
      }
    }
  }

  const value = { enabled: true, baseRef, sources, reservations, warnings };
  occupancyCache.set(cacheKey, { at: now, value });
  return value;
}

module.exports = {
  DEFAULT_POLICY,
  claimRemoteReservation,
  collectRemoteOccupancy,
  dropSharedReservation,
  idTokenRegex,
  invalidateOccupancyCache,
  isGitToplevel,
  listSharedReservations,
  recordSharedReservation,
  releaseRemoteReservation,
  remoteChecksEnabled,
  sameWorktree,
};
