'use strict';

/**
 * task-lock inventory: READ-ONLY census of every task lock this checkout can
 * see (shared <git-common-dir>/task-locks, this worktree's .task-locks, and
 * every other worktree's .task-locks). It never writes, moves or deletes.
 *
 * Lists each lock with its location, owner, age, whether the owning worktree
 * still exists and whether any pull request (open, merged or closed) mentions
 * the task id, then lists the "orphans": worktree gone AND no PR.
 *
 * Usage: task-lock.js inventory [--prefix PROG-2] [--json] [--orphans-only] [--no-gh] [--root <repo>]
 */

const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const lockStore = require('../../lib/task-lock-store');
const { DEFAULT_POLICY } = require('../../lib/task-id-remote-occupancy');

const DAY_MS = 24 * 3600 * 1000;

function parseArgs(rawArgs) {
  const options = { prefix: '', json: false, orphansOnly: false, gh: process.env.TASK_ID_SKIP_GH !== '1', root: '' };
  for (let i = 0; i < rawArgs.length; i += 1) {
    const arg = String(rawArgs[i]);
    if (arg === '--json') options.json = true;
    else if (arg === '--orphans-only') options.orphansOnly = true;
    else if (arg === '--no-gh') options.gh = false;
    else if (arg === '--prefix') options.prefix = String(rawArgs[++i] || '');
    else if (arg === '--root') options.root = String(rawArgs[++i] || '');
    else if (arg.startsWith('--root=')) options.root = arg.slice('--root='.length);
    else if (arg.startsWith('--prefix=')) options.prefix = arg.slice('--prefix='.length);
    else throw new Error(`inventory: unknown option "${arg}"`);
  }
  return options;
}

// One bulk query, not one per lock. Returns null when PR data is unavailable.
function listPullRequests(root) {
  const candidates = [process.env.GH_PATH, ...(DEFAULT_POLICY.ghExecutableCandidates || ['gh'])].filter(Boolean);
  let result = null;
  for (const executable of candidates) {
    result = cp.spawnSync(executable, ['pr', 'list', '--state', 'all', '--limit', '3000', '--json', 'number,title,headRefName,state'], {
      cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 120000, windowsHide: true,
    });
    if (!(result.error && result.error.code === 'ENOENT')) break;
  }
  if (!result || result.status !== 0) return null;
  try {
    return JSON.parse(result.stdout);
  } catch {
    return null;
  }
}

function worktreeExists(worktree) {
  if (!worktree) return null;
  try {
    return fs.existsSync(path.join(worktree, '.git'));
  } catch {
    return false;
  }
}

function tokenRegex(taskId) {
  return new RegExp(`(^|[^A-Za-z0-9])${taskId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^0-9]|$)`);
}

function buildRows(store, pullRequests, options, now) {
  return lockStore.listLocks(store, { skipBroken: true })
    .filter((record) => !options.prefix || record.taskId.startsWith(`${options.prefix}-`) || record.taskId.startsWith(options.prefix))
    .map((record) => {
      const lockedAt = Date.parse(record.data.lockedAt || '');
      const worktree = String(record.worktree || '').replace(/\\/g, '/');
      const matches = pullRequests ? pullRequests.filter((pr) => tokenRegex(record.taskId).test(`${pr.title} ${pr.headRefName}`)) : null;
      return {
        taskId: record.taskId,
        scope: record.scope,
        location: path.dirname(record.path).replace(/\\/g, '/'),
        owner: record.data.agentName || '',
        reservationOnly: Boolean(record.data.reservationOnly),
        ageDays: Number.isFinite(lockedAt) ? Math.floor((now - lockedAt) / DAY_MS) : null,
        worktree,
        worktreeExists: worktreeExists(worktree),
        prs: matches ? matches.map((pr) => ({ number: pr.number, state: pr.state })) : null,
      };
    });
}

function isOrphan(row) {
  return row.worktreeExists === false && Array.isArray(row.prs) && row.prs.length === 0;
}

function main(rawArgs, adapter, deps = {}) {
  const log = deps.log || ((line) => console.log(line));
  const errLog = deps.errLog || ((line) => console.error(line));
  const options = parseArgs(rawArgs);
  if (options.root) {
    const { LockAdapter } = require('./lock-adapter');
    const root = path.resolve(options.root);
    adapter = new LockAdapter({ projectRoot: root, lockDir: path.join(root, '.task-locks'), taskCardDir: path.join(root, 'docs', 'agent-briefs', 'tasks') });
  }
  const store = adapter.store();
  const now = Number(deps.now) || Date.now();
  const pullRequests = options.gh ? (deps.listPullRequests || listPullRequests)(store.root) : null;
  const rows = buildRows(store, pullRequests, options, now);
  const orphans = rows.filter(isOrphan);
  const byScope = {};
  for (const row of rows) byScope[row.scope] = (byScope[row.scope] || 0) + 1;

  if (options.json) {
    log(JSON.stringify({ total: rows.length, byScope, prLookup: pullRequests !== null, orphans: orphans.length, rows: options.orphansOnly ? orphans : rows }, null, 2));
    return 0;
  }
  if (pullRequests === null) errLog('warning: PR lookup unavailable (gh missing/failed or --no-gh); orphans (worktree gone AND no PR) cannot be determined.');
  log(`task-lock inventory (read-only)  root=${String(store.root).replace(/\\/g, '/')}${options.prefix ? `  prefix=${options.prefix}` : ''}`);
  log(`total locks: ${rows.length}  by scope: ${Object.entries(byScope).map(([k, v]) => `${k}=${v}`).join(' ') || '-'}  (shared=<git-common-dir>/task-locks, own=this worktree, foreign=other worktrees)`);
  if (!options.orphansOnly) {
    log('\ntaskId\tscope\towner\tageDays\treservationOnly\tworktreeExists\tPRs\tlocation');
    for (const row of rows) {
      const prs = row.prs === null ? '?' : (row.prs.map((pr) => `#${pr.number}:${pr.state}`).join(',') || '-');
      const wt = row.worktreeExists === null ? '?' : (row.worktreeExists ? 'yes' : 'NO');
      log(`${row.taskId}\t${row.scope}\t${row.owner}\t${row.ageDays === null ? '?' : row.ageDays}\t${row.reservationOnly ? 'y' : 'n'}\t${wt}\t${prs}\t${row.location}`);
    }
  }
  log(`\norphans (worktree gone AND no PR), listed only, nothing is released: ${pullRequests === null ? 'unknown' : orphans.length}`);
  for (const row of orphans) log(`${row.taskId}\t${row.scope}\t${row.owner}\t${row.ageDays === null ? '?' : row.ageDays}d\t${row.worktree || '(no worktree recorded)'}\t${row.location}`);
  return 0;
}

module.exports = { main, buildRows, isOrphan, parseArgs };
