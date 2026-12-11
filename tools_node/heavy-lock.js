#!/usr/bin/env node
'use strict';

/**
 * One-at-a-time lock for heavy local jobs (full tsc / run-cli / compute-gate).
 *
 * Replaces the bare `mkdir heavy.lock` convention, which records no holder and
 * therefore blocks everyone when a job dies without renaming the directory.
 *
 *   node tools_node/heavy-lock.js run --owner <name> [--wait 20m] -- <command...>
 *   node tools_node/heavy-lock.js status
 *
 * Lock directory: --dir, else HEAVY_LOCK_DIR, else <git common dir>/heavy-lock
 * (shared by every worktree of the clone).
 *
 * Reclaim rules:
 *   - holder or its child process is alive         -> never reclaimed
 *   - recorded on another host                     -> never reclaimed
 *   - both processes gone, or from before reboot   -> reclaimed
 *   - no readable owner (e.g. a bare mkdir)        -> reclaimed only after
 *     --ownerless-timeout (default 60m, minimum 10m)
 * Released and reclaimed locks are renamed to heavy.lock.done-*, never deleted.
 *
 * Exit codes: child exit code; 75 = busy; 76 = status found a stale lock.
 */

const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const LOCK_NAME = 'heavy.lock';
const OWNER_FILE = 'owner.json';
const EXIT_BUSY = 75;
const EXIT_STALE = 76;
const DEFAULT_OWNERLESS_TIMEOUT_MS = 60 * 60 * 1000;
const MIN_OWNERLESS_TIMEOUT_MS = 10 * 60 * 1000;
const POLL_MS = 15 * 1000;

function parseDuration(value, fallback) {
  if (value === undefined || value === '') return fallback;
  const match = String(value).match(/^(\d+)(s|m|h)$/);
  if (!match) throw new Error(`invalid duration "${value}" (use e.g. 90s, 20m, 2h)`);
  return Number(match[1]) * { s: 1000, m: 60000, h: 3600000 }[match[2]];
}

function resolveLockDir(explicit, cwd = process.cwd()) {
  const configured = explicit || process.env.HEAVY_LOCK_DIR;
  if (configured) return path.resolve(cwd, configured);
  const result = cp.spawnSync('git', ['rev-parse', '--git-common-dir'], { cwd, encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) throw new Error('not inside a git repository: pass --dir or set HEAVY_LOCK_DIR');
  return path.join(path.resolve(cwd, result.stdout.trim()), 'heavy-lock');
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== 'ESRCH'; // EPERM and friends: assume alive
  }
}

function readOwner(lockPath) {
  try {
    const owner = JSON.parse(fs.readFileSync(path.join(lockPath, OWNER_FILE), 'utf8'));
    return owner && Number.isInteger(owner.pid) && owner.token ? owner : null;
  } catch {
    return null;
  }
}

function writeOwner(lockPath, owner) {
  const target = path.join(lockPath, OWNER_FILE);
  const temp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(owner, null, 2)}\n`, 'utf8');
  fs.renameSync(temp, target);
}

/** @returns {{state: 'free'|'held'|'stale', reason?: string, owner?: object, key?: string}} */
function inspectLock(lockPath, options = {}) {
  let stat;
  try {
    stat = fs.statSync(lockPath);
  } catch (error) {
    if (error.code === 'ENOENT') return { state: 'free' };
    throw error;
  }
  if (!stat.isDirectory()) return { state: 'held', reason: 'not-a-directory' };

  const now = options.now || Date.now();
  const owner = readOwner(lockPath);
  if (!owner) {
    const timeout = Math.max(MIN_OWNERLESS_TIMEOUT_MS, options.ownerlessTimeoutMs ?? DEFAULT_OWNERLESS_TIMEOUT_MS);
    const ageMs = now - stat.mtimeMs;
    return {
      state: ageMs >= timeout ? 'stale' : 'held',
      reason: `no-owner (age ${Math.round(ageMs / 60000)}m, timeout ${Math.round(timeout / 60000)}m)`,
      key: `ownerless-${Math.trunc(stat.birthtimeMs || stat.mtimeMs)}`,
    };
  }
  const key = String(owner.token).replace(/[^A-Za-z0-9-]/g, '');
  if (owner.host !== os.hostname()) return { state: 'held', reason: 'other-host', owner, key };
  const bootedAt = now - os.uptime() * 1000;
  if (Date.parse(owner.startedAt) < bootedAt - 5 * 60 * 1000) {
    return { state: 'stale', reason: 'started-before-reboot', owner, key };
  }
  if (isProcessAlive(owner.pid) || isProcessAlive(owner.childPid)) {
    return { state: 'held', reason: 'holder-alive', owner, key };
  }
  return { state: 'stale', reason: 'holder-dead', owner, key };
}

/**
 * Move a stale lock aside. The target name is unique per stale instance and the
 * moved directory is never empty, so a second reclaimer holding the same stale
 * verdict cannot move a lock that someone else has acquired in the meantime.
 */
function reclaimStaleLock(lockPath, verdict) {
  const target = `${lockPath}.done-stale-${verdict.key}`;
  if (fs.existsSync(target)) return false;
  try {
    const before = fs.statSync(lockPath);
    fs.writeFileSync(path.join(lockPath, 'reclaimed.json'), `${JSON.stringify({
      reason: verdict.reason,
      reclaimedByPid: process.pid,
      reclaimedAt: new Date().toISOString(),
    })}\n`, 'utf8');
    fs.utimesSync(lockPath, before.atime, before.mtime);
    fs.renameSync(lockPath, target);
    return true;
  } catch {
    return false;
  }
}

function tryAcquire(lockDir, details, options = {}) {
  fs.mkdirSync(lockDir, { recursive: true });
  const lockPath = path.join(lockDir, LOCK_NAME);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      fs.mkdirSync(lockPath);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const verdict = inspectLock(lockPath, options);
      if (verdict.state === 'held') return { ok: false, lockPath, verdict };
      if (verdict.state === 'stale') {
        if (!reclaimStaleLock(lockPath, verdict)) return { ok: false, lockPath, verdict };
        console.error(`[heavy-lock] reclaimed stale lock (${verdict.reason}${verdict.owner ? `, owner ${verdict.owner.owner}` : ''})`);
      }
      continue;
    }
    const owner = {
      schema: 'heavy-lock/v1',
      ...details,
      pid: process.pid,
      host: os.hostname(),
      startedAt: new Date().toISOString(),
      token: crypto.randomUUID(),
    };
    writeOwner(lockPath, owner);
    return { ok: true, lockPath, owner };
  }
  return { ok: false, lockPath, verdict: inspectLock(lockPath, options) };
}

function releaseLock(lockPath, owner) {
  const current = readOwner(lockPath);
  if (!current || current.token !== owner.token) return false;
  const safeName = String(owner.owner || 'unknown').replace(/[^A-Za-z0-9._-]/g, '_');
  fs.renameSync(lockPath, `${lockPath}.done-${safeName}-${owner.token.slice(0, 8)}`);
  return true;
}

function quoteForShell(arg) {
  return /^[A-Za-z0-9_./\\:=@-]+$/.test(arg) ? arg : `"${arg.replace(/"/g, '\\"')}"`;
}

function spawnCommand(command) {
  // npx / npm are .cmd shims on Windows and need a shell.
  if (process.platform === 'win32' && !/^node(\.exe)?$/i.test(command[0])) {
    return cp.spawn(command.map(quoteForShell).join(' '), { stdio: 'inherit', shell: true });
  }
  return cp.spawn(command[0], command.slice(1), { stdio: 'inherit' });
}

function parseArgs(argv) {
  const separator = argv.indexOf('--');
  const head = separator < 0 ? argv : argv.slice(0, separator);
  const options = { action: head[0], command: separator < 0 ? [] : argv.slice(separator + 1) };
  const names = { '--owner': 'owner', '--dir': 'dir', '--wait': 'wait', '--ownerless-timeout': 'ownerlessTimeout' };
  for (let index = 1; index < head.length; index += 2) {
    const name = names[head[index]];
    if (!name || head[index + 1] === undefined) throw new Error(`unknown or incomplete argument: ${head[index]}`);
    options[name] = head[index + 1];
  }
  return options;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const usable = options.action === 'status'
    || (options.action === 'run' && options.command.length > 0 && (options.owner || process.env.AGENT_IDENTITY));
  if (!usable) {
    console.error('Usage: heavy-lock.js run --owner <name> [--wait 20m] [--ownerless-timeout 60m] [--dir <dir>] -- <command...>');
    console.error('       heavy-lock.js status [--dir <dir>]');
    return 2;
  }
  const lockDir = resolveLockDir(options.dir);
  const inspectOptions = { ownerlessTimeoutMs: parseDuration(options.ownerlessTimeout, DEFAULT_OWNERLESS_TIMEOUT_MS) };

  if (options.action === 'status') {
    const lockPath = path.join(lockDir, LOCK_NAME);
    const verdict = inspectLock(lockPath, inspectOptions);
    console.log(JSON.stringify({ lockPath, ...verdict }, null, 2));
    return { free: 0, held: EXIT_BUSY, stale: EXIT_STALE }[verdict.state];
  }

  const details = {
    owner: options.owner || process.env.AGENT_IDENTITY,
    command: options.command.join(' '),
    cwd: process.cwd(),
  };
  const deadline = Date.now() + parseDuration(options.wait, 0);
  let lock = tryAcquire(lockDir, details, inspectOptions);
  while (!lock.ok && Date.now() < deadline) {
    await sleep(Math.min(POLL_MS, Math.max(100, deadline - Date.now())));
    lock = tryAcquire(lockDir, details, inspectOptions);
  }
  if (!lock.ok) {
    const holder = lock.verdict.owner;
    console.error(`[heavy-lock] busy: ${lock.verdict.reason}${holder ? ` — ${holder.owner} pid ${holder.pid} since ${holder.startedAt}: ${holder.command}` : ''}`);
    console.error(`[heavy-lock] ${lock.lockPath}`);
    return EXIT_BUSY;
  }

  try {
    const child = spawnCommand(options.command);
    // Keep the wrapper alive until the job ends so the lock stays attributable.
    const forward = (signal) => child.kill(signal);
    process.on('SIGINT', forward);
    process.on('SIGTERM', forward);
    try {
      if (child.pid) writeOwner(lock.lockPath, { ...lock.owner, childPid: child.pid });
    } catch (error) {
      // The wrapper pid already guards the lock; never abandon a running job.
      console.error(`[heavy-lock] warning: could not record child pid: ${error.message}`);
    }
    return await new Promise((resolve) => {
      child.on('error', (error) => {
        console.error(`[heavy-lock] cannot start command: ${error.message}`);
        resolve(127);
      });
      child.on('exit', (code) => resolve(code === null ? 1 : code));
    });
  } finally {
    if (!releaseLock(lock.lockPath, lock.owner)) {
      console.error('[heavy-lock] warning: lock was no longer ours at release time');
    }
  }
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (error) => {
    console.error(`[heavy-lock] ${error.message}`);
    process.exitCode = 2;
  });
}

module.exports = {
  LOCK_NAME,
  inspectLock,
  main,
  parseDuration,
  reclaimStaleLock,
  releaseLock,
  tryAcquire,
};
