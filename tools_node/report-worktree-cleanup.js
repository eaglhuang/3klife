#!/usr/bin/env node
'use strict';

/**
 * Report which git worktrees meet the cleanup rule. Report only: this tool has
 * no delete mode and never changes a worktree, a lock or the index.
 *
 * Rule (2026-12-08): a worktree is a candidate only when ALL of these hold
 *   - created more than 6 hours ago
 *   - nothing written in it for 6 hours (node_modules not scanned)
 *   - clean (no modified or untracked files)
 *   - HEAD is contained in a remote branch
 *   - not locked with `git worktree lock`
 * Additionally kept here: the main worktree, the one you run this from, any
 * with .task-locks/*.lock.json (removing it would silently drop the locks), and
 * any with a node_modules junction/symlink (removal would follow the link).
 * Ignored files disappear with a removed worktree; keep outputs elsewhere.
 *
 * Usage: node tools_node/report-worktree-cleanup.js [--hours 6] [--json]
 */

const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { findLinks } = require('./check-worktree-links');

const DEFAULT_HOURS = 6;
const SKIP_DIRS = new Set(['.git', 'node_modules']);

function git(cwd, args) {
  const result = cp.spawnSync('git', ['--no-optional-locks', '-c', 'core.quotepath=off', ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
  return { ok: result.status === 0, stdout: result.stdout || '' };
}

function parseWorktrees(porcelain) {
  return porcelain.split(/\r?\n\r?\n/).filter((block) => block.startsWith('worktree ')).map((block) => {
    const lines = block.split(/\r?\n/);
    return {
      path: lines[0].slice('worktree '.length).trim(),
      locked: lines.some((line) => line === 'locked' || line.startsWith('locked ')),
      prunable: lines.some((line) => line.startsWith('prunable')),
    };
  });
}

function pathKey(value) {
  let resolved = path.resolve(value);
  try {
    resolved = fs.realpathSync.native(resolved);
  } catch {
    // missing directory
  }
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** True as soon as one file or directory was written after `since`. Links are not followed. */
function writtenSince(dir, since) {
  const pending = [dir];
  while (pending.length > 0) {
    const current = pending.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(current, entry.name);
      if (fs.lstatSync(full).mtimeMs > since) return true;
      if (entry.isDirectory()) pending.push(full);
    }
  }
  return false;
}

function hasTaskLocks(worktree) {
  try {
    return fs.readdirSync(path.join(worktree, '.task-locks')).some((name) => name.endsWith('.lock.json'));
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

/** Reasons to keep a worktree; empty means it is a cleanup candidate. Stops at the first reason. */
function keepReason(entry, context) {
  if (entry.main) return 'main worktree';
  if (entry.current) return 'current worktree';
  if (entry.locked) return 'git worktree lock';
  if (entry.prunable || !fs.existsSync(entry.path)) return 'directory missing (see git worktree prune --dry-run)';
  if (findLinks([entry.path]).length > 0) return 'node_modules link';
  if (hasTaskLocks(entry.path)) return 'holds task locks';

  const dotGit = fs.statSync(path.join(entry.path, '.git'));
  const since = context.now - context.hours * 3600000;
  if ((dotGit.birthtimeMs || dotGit.mtimeMs) > since) return `created within ${context.hours}h`;

  const status = git(entry.path, ['status', '--porcelain', '--untracked-files=normal']);
  if (!status.ok) return 'git status failed';
  if (status.stdout.trim()) return 'uncommitted or untracked files';

  const remote = git(entry.path, ['for-each-ref', '--count=1', '--contains', 'HEAD', 'refs/remotes']);
  if (!remote.ok || !remote.stdout.trim()) return 'HEAD not on any remote branch';

  // HEAD moves and staging only touch the private git dir, not the work tree.
  const gitDir = git(entry.path, ['rev-parse', '--absolute-git-dir']).stdout.trim();
  const gitWritten = ['index', 'HEAD', 'logs/HEAD'].some((name) => {
    try {
      return fs.statSync(path.join(gitDir, name)).mtimeMs > since;
    } catch {
      return false;
    }
  });
  if (gitWritten || writtenSince(entry.path, since)) return `written within ${context.hours}h`;
  return '';
}

function buildReport(cwd, options = {}) {
  const listed = git(cwd, ['worktree', 'list', '--porcelain']);
  if (!listed.ok) throw new Error('git worktree list failed');
  const top = git(cwd, ['rev-parse', '--show-toplevel']).stdout.trim();
  const context = { now: options.now || Date.now(), hours: options.hours || DEFAULT_HOURS };
  return parseWorktrees(listed.stdout).map((entry, index) => {
    let reason;
    try {
      reason = keepReason({ ...entry, main: index === 0, current: pathKey(entry.path) === pathKey(top) }, context);
    } catch (error) {
      reason = `could not inspect: ${error.code || error.message}`; // unknown is always kept
    }
    return { path: entry.path, candidate: reason === '', reason };
  });
}

function main(argv = process.argv.slice(2)) {
  let hours = DEFAULT_HOURS;
  let json = false;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--json') {
      json = true;
    } else if (argv[index] === '--hours' && Number(argv[index + 1]) > 0) {
      hours = Number(argv[index + 1]);
      index += 1;
    } else {
      console.error('Usage: report-worktree-cleanup.js [--hours 6] [--json]  (report only, nothing is removed)');
      return 2;
    }
  }
  const worktrees = buildReport(process.cwd(), { hours });
  if (json) {
    console.log(JSON.stringify({ dryRun: true, hours, worktrees }, null, 2));
    return 0;
  }
  const candidates = worktrees.filter((entry) => entry.candidate);
  console.log(`[dry-run] ${worktrees.length} worktrees, ${candidates.length} meet the cleanup rule (${hours}h). Nothing was removed.`);
  for (const entry of candidates) console.log(`  candidate  ${entry.path}`);
  for (const entry of worktrees.filter((item) => !item.candidate)) console.log(`  keep       ${entry.path}  (${entry.reason})`);
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { buildReport, main, parseWorktrees };
