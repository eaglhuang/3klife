'use strict';

// Read-only: explain why a blocking file lock looks abandoned. No lock is ever changed here.
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const POLICY = JSON.parse(fs.readFileSync(path.join(__dirname, 'lock-staleness-policy.json'), 'utf8'));
const DAY_MS = 24 * 3600 * 1000;

/**
 * Pure assessment. facts: { taskId, lockedAt, reservationOnly, worktree, worktreeExists, worktreeBranch }.
 * A lock is "suspected stale" when it is file-scoped, older than the hint threshold, and its holder's worktree is
 * gone or is on a branch that does not mention the task id. Open PRs are not looked up here (no network), so the
 * message says so.
 */
function assessLockStaleness(facts, now = Date.now(), policy = POLICY) {
  if (!facts || facts.reservationOnly) return null; // pure reservations already expire by TTL
  const lockedAt = Date.parse(facts.lockedAt);
  if (!Number.isFinite(lockedAt)) return null;
  const ageDays = Math.floor((now - lockedAt) / DAY_MS);
  if (ageDays < policy.hintAfterDays) return null;
  const reasons = [];
  if (facts.worktree && facts.worktreeExists === false) {
    reasons.push('holder worktree no longer exists');
  } else if (facts.worktree && facts.worktreeBranch !== undefined && facts.worktreeBranch !== null
    && !String(facts.worktreeBranch).toLowerCase().includes(String(facts.taskId).toLowerCase())) {
    reasons.push(`holder worktree is on branch "${facts.worktreeBranch || '(detached)'}", which does not mention ${facts.taskId}`);
  }
  if (reasons.length === 0) return null;
  return {
    suspected: true,
    ageDays,
    reasons,
    prCheck: 'not checked (offline hint); run: node tools_node/task-lock.js inventory',
    action: 'Hint only: nothing was released or handed over. Ask the holder first; releasing needs the owner or the user (task-lock.js unlock).',
  };
}

function currentBranch(worktree) {
  try {
    const run = cp.spawnSync('git', ['-C', worktree, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8', timeout: 5000 });
    return run.status === 0 ? String(run.stdout).trim() : null;
  } catch {
    return null;
  }
}

/** Gather the facts from disk and assess one lock entry (as returned by LockAdapter.readAllLocks). */
function describeLockStaleness(entry, now = Date.now()) {
  if (!entry || entry.reservationOnly || !entry.worktree) return null;
  const worktreeExists = fs.existsSync(entry.worktree);
  return assessLockStaleness({
    taskId: entry.taskId,
    lockedAt: entry.lockedAt,
    reservationOnly: entry.reservationOnly,
    worktree: entry.worktree,
    worktreeExists,
    worktreeBranch: worktreeExists ? currentBranch(entry.worktree) : null,
  }, now);
}

module.exports = { assessLockStaleness, describeLockStaleness, POLICY };
