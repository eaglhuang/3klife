#!/usr/bin/env node
'use strict';

const assert = require('assert');
const { assessLockStaleness, POLICY } = require('../lib/lock-staleness');

const DAY = 24 * 3600 * 1000;
const now = Date.parse('2026-12-16T00:00:00Z');
const ago = (days) => new Date(now - days * DAY).toISOString();
const base = { taskId: 'PROG-2-10799', reservationOnly: false, worktree: 'C:/wt/a', worktreeExists: true, worktreeBranch: 'feat/other-work' };

assert.strictEqual(POLICY.hintAfterDays, 3, 'threshold comes from the policy file');

// Old, file-scoped, holder worktree reused for another task -> suspected.
const reused = assessLockStaleness({ ...base, lockedAt: ago(10) }, now);
assert.ok(reused && reused.suspected, 'old lock on an unrelated branch is flagged');
assert.strictEqual(reused.ageDays, 10);
assert.match(reused.reasons[0], /does not mention PROG-2-10799/);
assert.match(reused.action, /nothing was released/i, 'the hint states that it changes nothing');
assert.match(reused.prCheck, /not checked/, 'the open-PR lookup is explicitly not done here');

// Worktree gone -> suspected.
const gone = assessLockStaleness({ ...base, lockedAt: ago(5), worktreeExists: false, worktreeBranch: null }, now);
assert.ok(gone && /no longer exists/.test(gone.reasons[0]));

// Not flagged: young, branch mentions the task, pure reservation, unknown timestamp, unknown worktree.
assert.strictEqual(assessLockStaleness({ ...base, lockedAt: ago(2) }, now), null, 'younger than the threshold');
assert.strictEqual(assessLockStaleness({ ...base, lockedAt: ago(30), worktreeBranch: 'feat/prog-2-10799-kaimeng' }, now), null, 'branch carries the task id');
assert.strictEqual(assessLockStaleness({ ...base, lockedAt: ago(30), reservationOnly: true }, now), null, 'pure reservations expire by TTL instead');
assert.strictEqual(assessLockStaleness({ ...base, lockedAt: 'garbage' }, now), null, 'bad timestamp is not guessed at');
assert.strictEqual(assessLockStaleness({ ...base, lockedAt: ago(30), worktree: '', worktreeBranch: undefined }, now), null, 'no worktree info -> no claim');
assert.strictEqual(assessLockStaleness({ ...base, lockedAt: ago(30), worktreeBranch: undefined }, now), null, 'branch unknown -> no claim');

console.log('lock-staleness tests passed');
