'use strict';

/**
 * Where task locks live.
 *
 * New locks and the acquisition fence are written to `<git common dir>/task-locks`,
 * shared by every worktree of a clone and unaffected by `git worktree remove`.
 * Locks already in a per-checkout `.task-locks/` stay where they are and are
 * still honoured: this checkout's are updated/released in place, other
 * worktrees' are read-only. Outside git, or with a custom lockDir, only that
 * directory is used.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DEFAULT_POLICY } = require('./task-id-remote-occupancy');

const LEGACY_DIR = '.task-locks';
const SHARED_DIR = 'task-locks';
const FENCE_FILE = '.task-lock-acquire.json';
// A reserve can be slow (fetch, branch scan, gh); this is far above that.
const FENCE_TTL_MS = 10 * 60 * 1000;
const FENCE_WAIT_MS = 15 * 1000;

function pathKey(value) {
  let resolved = path.resolve(String(value || ''));
  try {
    resolved = fs.realpathSync.native(resolved);
  } catch {
    // missing path: compare as written
  }
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function samePath(left, right) {
  return pathKey(left) === pathKey(right);
}

function readIfExists(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

/** Common git dir of a checkout root, or null when root is not one. */
function gitCommonDir(root) {
  const dotGit = path.join(root, '.git');
  let gitDir = dotGit;
  try {
    if (fs.statSync(dotGit).isFile()) {
      const match = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(dotGit, 'utf8'));
      if (!match) return null;
      gitDir = path.resolve(root, match[1]);
    }
  } catch {
    return null;
  }
  if (!fs.existsSync(path.join(gitDir, 'HEAD'))) return null;
  const pointer = readIfExists(path.join(gitDir, 'commondir'));
  return pointer ? path.resolve(gitDir, pointer.trim()) : gitDir;
}

function worktreeRoots(commonDir) {
  const roots = path.basename(commonDir) === '.git' ? [path.dirname(commonDir)] : [];
  let names = [];
  try {
    names = fs.readdirSync(path.join(commonDir, 'worktrees'));
  } catch {
    names = [];
  }
  for (const name of names) {
    const pointer = readIfExists(path.join(commonDir, 'worktrees', name, 'gitdir'));
    if (pointer) roots.push(path.dirname(path.resolve(commonDir, 'worktrees', name, pointer.trim())));
  }
  return roots;
}

function resolveStore(root, lockDir = path.join(root, LEGACY_DIR)) {
  const ownDir = path.resolve(root, lockDir);
  const commonDir = samePath(ownDir, path.join(root, LEGACY_DIR)) ? gitCommonDir(root) : null;
  if (!commonDir) {
    return { root, ownDir, writeDir: ownDir, shared: false, foreign: [] };
  }
  const foreign = worktreeRoots(commonDir)
    .filter((other) => !samePath(other, root))
    .map((other) => ({ root: other, dir: path.join(other, LEGACY_DIR) }))
    .filter((entry) => fs.existsSync(entry.dir));
  return { root, ownDir, writeDir: path.join(commonDir, SHARED_DIR), shared: true, foreign };
}

function storeDirs(store) {
  const dirs = [{ scope: store.shared ? 'shared' : 'own', dir: store.writeDir, root: store.shared ? '' : store.root }];
  if (store.shared) dirs.push({ scope: 'own', dir: store.ownDir, root: store.root });
  return dirs.concat(store.foreign.map((entry) => ({ scope: 'foreign', dir: entry.dir, root: entry.root })));
}

function readRecord(source, name, options) {
  const filePath = path.join(source.dir, name);
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const worktree = source.scope === 'shared' ? String(data.worktree || '') : source.root;
    return { path: filePath, taskId: name.replace(/\.lock\.json$/, ''), scope: source.scope, worktree, data };
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    // A broken file in somebody else's checkout must not block everyone.
    if (source.scope === 'foreign' || options.skipBroken) {
      console.error(`⚠️  略過無法讀取的鎖檔: ${filePath} (${error.message})`);
      return null;
    }
    throw error;
  }
}

/** All locks visible from this checkout, ordered shared, own, other worktrees. */
function listLocks(store, options = {}) {
  const records = [];
  for (const source of storeDirs(store)) {
    let names = [];
    try {
      names = fs.readdirSync(source.dir);
    } catch (error) {
      if (!error || error.code !== 'ENOENT') throw error;
    }
    for (const name of names.filter((entry) => entry.endsWith('.lock.json')).sort()) {
      const record = readRecord(source, name, options);
      if (record) records.push(record);
    }
  }
  return records;
}

function findLocks(store, taskId) {
  const name = `${taskId}.lock.json`;
  return storeDirs(store)
    .filter((source) => fs.existsSync(path.join(source.dir, name)))
    .map((source) => readRecord(source, name, {}))
    .filter(Boolean);
}

/** The file this checkout operates on: an existing shared/own lock, else the shared target. */
function lockPathFor(store, taskId) {
  const name = `${taskId}.lock.json`;
  const existing = [store.writeDir, store.ownDir].map((dir) => path.join(dir, name)).find((file) => fs.existsSync(file));
  return existing || path.join(store.writeDir, name);
}

/** Extra field for lock data written to the shared directory. */
function worktreeTag(store, filePath) {
  if (!store.shared || !samePath(path.dirname(filePath), store.writeDir)) return {};
  return { worktree: path.resolve(store.root).replace(/\\/g, '/') };
}

function isOtherWorktree(data, root) {
  return Boolean(data && data.worktree) && !samePath(data.worktree, root);
}

/** Lock files that scope checks of one checkout apply: its own, plus the requested task's. */
function checkoutLockFiles(root, lockDir, taskId = '') {
  const store = resolveStore(root, lockDir);
  return listLocks(store, { skipBroken: true })
    .filter((record) => record.scope !== 'foreign')
    .filter((record) => record.scope === 'own' || record.taskId === taskId || !isOtherWorktree(record.data, root))
    .map((record) => record.path);
}

/**
 * An unpromoted reservation expires with the same TTL as the shared id ledger.
 */
function isStaleReservation(entry, now = Date.now()) {
  if (!entry.reservationOnly) return false;
  const lockedAt = Date.parse(entry.lockedAt || '');
  if (!Number.isFinite(lockedAt)) return true;
  const ttlHours = Number(DEFAULT_POLICY.reservationTtlHours) || 168;
  return now - lockedAt > ttlHours * 3600 * 1000;
}

function parseJsonOrNull(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: exists but owned by someone else. Anything unclear counts as alive.
    return !(error && error.code === 'ESRCH');
  }
}

/**
 * Why a fence may be superseded, or '' when it must be honoured. Age alone
 * decides when no pid is recorded; a recorded pid that is gone also retires it.
 * A reused pid only looks alive, so it falls back to the age limit.
 */
function fenceStaleReason(filePath, raw) {
  const holder = parseJsonOrNull(raw) || {};
  let since = Date.parse(holder.acquiredAt || '');
  if (!Number.isFinite(since)) {
    try {
      since = fs.statSync(filePath).mtimeMs;
    } catch {
      return '';
    }
  }
  if (Date.now() - since > FENCE_TTL_MS) return 'expired';
  const pid = Number(holder.pid);
  return Number.isInteger(pid) && pid > 0 && pid !== process.pid && !pidAlive(pid) ? `dead-pid-${pid}` : '';
}

// Only one process may retire a given stale fence: the one that creates its
// preserved copy. The copy is kept as evidence of the crashed holder.
function retireFence(filePath, raw, reason = 'expired') {
  const aside = `${filePath}.${reason}-${crypto.createHash('sha1').update(raw).digest('hex').slice(0, 12)}`;
  try {
    fs.writeFileSync(aside, raw, { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    if (!error || error.code !== 'EEXIST') throw error;
    if (Date.now() - fs.statSync(aside).mtimeMs < 60 * 1000) return false;
  }
  if (readIfExists(filePath) !== raw) return false;
  fs.rmSync(filePath, { force: true });
  console.error(`⚠️  task-lock fence 已失效 (${reason})（原內容保留於 ${aside}）`);
  return true;
}

function busyError(filePath, raw) {
  const busy = new Error(`fence busy: ${filePath}`);
  busy.code = 'EEXIST';
  busy.holder = parseJsonOrNull(raw);
  busy.fencePath = filePath;
  return busy;
}

/** Fences left in per-checkout `.task-locks/` by earlier versions (this and other worktrees). */
function legacyFencePaths(store) {
  if (!store.shared) return [];
  return [store.ownDir].concat(store.foreign.map((entry) => entry.dir)).map((dir) => path.join(dir, FENCE_FILE));
}

/** Retire stale legacy fences; return the first live one as {filePath, raw}, else null. */
function liveLegacyFence(store) {
  for (const filePath of legacyFencePaths(store)) {
    const raw = readIfExists(filePath);
    if (raw === null) continue;
    const reason = fenceStaleReason(filePath, raw);
    if (!reason) return { filePath, raw };
    retireFence(filePath, raw, reason);
  }
  return null;
}

/**
 * Take the acquisition fence. Waits briefly (all worktrees share it), expires a
 * fence older than FENCE_TTL_MS or whose recorded pid is dead (also for legacy
 * per-checkout fences), otherwise throws with .code 'EEXIST',
 * .holder (parsed content or null) and .fencePath.
 */
function acquireFence(store, data, options = {}) {
  fs.mkdirSync(store.writeDir, { recursive: true });
  const filePath = path.join(store.writeDir, FENCE_FILE);
  const content = `${JSON.stringify(data, null, 2)}\n`;
  const configured = Number.parseInt(process.env.TASK_LOCK_FENCE_WAIT_MS, 10);
  const explicit = Number(options.waitMs);
  const waitMs = Number.isFinite(explicit) && explicit >= 0 ? explicit : (Number.isFinite(configured) ? configured : FENCE_WAIT_MS);
  const deadline = Date.now() + waitMs;
  for (;;) {
    const legacy = liveLegacyFence(store);
    if (legacy) {
      if (Date.now() >= deadline) throw busyError(legacy.filePath, legacy.raw);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
      continue;
    }
    try {
      fs.writeFileSync(filePath, content, { encoding: 'utf8', flag: 'wx' });
      return { filePath, content };
    } catch (error) {
      if (!error || error.code !== 'EEXIST') throw error;
    }
    const raw = readIfExists(filePath);
    const reason = raw === null ? '' : fenceStaleReason(filePath, raw);
    if (raw === null || (reason && retireFence(filePath, raw, reason))) continue;
    if (Date.now() >= deadline) throw busyError(filePath, raw);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
}

/** Release only our own fence; a successor's fence is left alone. */
function releaseFence(fence) {
  try {
    if (fence && readIfExists(fence.filePath) === fence.content) fs.unlinkSync(fence.filePath);
  } catch {
    // best-effort cleanup only
  }
}

module.exports = {
  FENCE_TTL_MS,
  LEGACY_DIR,
  acquireFence,
  checkoutLockFiles,
  findLocks,
  gitCommonDir,
  isOtherWorktree,
  isStaleReservation,
  listLocks,
  lockPathFor,
  releaseFence,
  resolveStore,
  samePath,
  worktreeTag,
};
