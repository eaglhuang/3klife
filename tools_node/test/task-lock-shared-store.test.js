#!/usr/bin/env node
'use strict';

// Locks live in the git common dir; legacy per-checkout locks are honoured;
// a stale fence expires. Everything runs in throwaway directories.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

process.env.TASK_ID_REMOTE_CHECK = '0';
process.env.TASK_LOCK_FENCE_WAIT_MS = '200';

const lockStore = require('../lib/task-lock-store');
const guard = require('../lib/task-id-guard');
const handoffDiff = require('../lib/handoff-diff-core');
const releaseReservations = require('../adapters/atm-3klife/lock-release-reservations');
const { createLockAdapter } = require('../adapters/atm-3klife/lock-adapter');

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'task-lock-store-'));
const mainRoot = path.join(tempRoot, 'main');
process.env.TASK_LOCK_TRACE_JSONL = path.join(tempRoot, 'trace.jsonl');

function git(args) {
  cp.execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: mainRoot, stdio: 'pipe' });
}

function adapterFor(root) {
  return createLockAdapter({ projectRoot: root, lockDir: path.join(root, '.task-locks'), taskCardDir: path.join(root, 'docs', 'agent-briefs', 'tasks') });
}

function addWorktree(name) {
  const root = path.join(tempRoot, name);
  git(['worktree', 'add', '-q', root, '-b', name]);
  return root;
}

function writeLegacy(root, taskId, extra = {}) {
  const file = path.join(root, '.task-locks', `${taskId}.lock.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ taskId, agentName: 'agent-old', lockedAt: new Date().toISOString(), files: [], ...extra }));
  return file;
}

const shared = (taskId) => path.join(mainRoot, '.git', 'task-locks', `${taskId}.lock.json`);
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const quiet = (fn) => {
  const { log, error } = console;
  console.log = () => {};
  console.error = () => {};
  try { return fn(); } finally { console.log = log; console.error = error; }
};

try {
  fs.mkdirSync(mainRoot, { recursive: true });
  git(['init', '-q']);
  fs.writeFileSync(path.join(mainRoot, '.gitignore'), '.task-locks/\n');
  fs.writeFileSync(path.join(mainRoot, 'a.txt'), 'a\n');
  git(['add', '-A']);
  git(['commit', '-qm', 'init']);
  const one = addWorktree('one');
  const two = addWorktree('two');

  // shared location, cross-worktree conflicts, survives worktree removal
  quiet(() => adapterFor(one).lock('T-1-0001', 'agent-a', ['a.txt']));
  assert.ok(fs.existsSync(shared('T-1-0001')));
  assert.throws(() => quiet(() => adapterFor(two).lock('T-1-0002', 'agent-b', ['a.txt'])), /cross-shard/);
  assert.throws(() => quiet(() => adapterFor(two).lock('T-1-0001', 'agent-b')), /agent-a/);
  git(['worktree', 'remove', '--force', one]);
  assert.strictEqual(read(shared('T-1-0001')).agentName, 'agent-a');

  // legacy locks: honoured from everywhere, never overwritten or moved
  const mainLegacy = writeLegacy(mainRoot, 'T-1-0010', { files: ['legacy.txt'] });
  const before = fs.readFileSync(mainLegacy, 'utf8');
  assert.throws(() => quiet(() => adapterFor(two).lock('T-1-0011', 'agent-b', ['legacy.txt'])), /cross-shard/);
  assert.throws(() => quiet(() => adapterFor(two).lock('T-1-0010', 'agent-b')), /agent-old/);
  assert.strictEqual(quiet(() => guard.reserveNextTaskId(two, 'T-1', 'agent-b')).taskId, 'T-1-0011');
  assert.strictEqual(fs.readFileSync(mainLegacy, 'utf8'), before);
  // same owner from another worktree: a shared lock carries the scope over
  quiet(() => adapterFor(two).lock('T-1-0010', 'agent-old'));
  assert.deepStrictEqual(read(shared('T-1-0010')).files, ['legacy.txt']);
  assert.strictEqual(fs.readFileSync(mainLegacy, 'utf8'), before);
  // same owner in the owning checkout: updated in place
  const ownLegacy = writeLegacy(two, 'T-1-0012');
  quiet(() => adapterFor(two).lock('T-1-0012', 'agent-old', ['own.txt']));
  assert.deepStrictEqual(read(ownLegacy).files, ['own.txt']);
  assert.ok(!fs.existsSync(shared('T-1-0012')));

  // a reservation made in another worktree is not released from here
  const reserved = quiet(() => guard.reserveNextTaskId(two, 'R-1', 'agent-a')).taskId;
  assert.ok(fs.existsSync(shared(reserved)));
  assert.strictEqual(guard.releaseReservedTaskId(mainRoot, reserved, 'agent-a'), false);
  const plan = releaseReservations.buildPlan(adapterFor(mainRoot), { prefix: 'R-1', olderThanMs: 0, ids: [] });
  assert.ok(plan.rows[0].codes.includes('OTHER_WORKTREE'), JSON.stringify(plan.rows));

  // scope check sees this checkout's shared lock, not other worktrees' locks
  fs.writeFileSync(path.join(two, 'mine.txt'), 'x');
  quiet(() => adapterFor(two).lock('T-1-0020', 'agent-b', ['mine.txt']));
  quiet(() => adapterFor(mainRoot).lock('T-1-0021', 'agent-c', ['elsewhere.txt']));
  const coverage = handoffDiff.buildGitTaskScopeCoverage({
    repositoryRoot: two,
    gitEntries: handoffDiff.readGitChangedEntries(two),
    taskId: 'T-1-0020',
  });
  assert.deepStrictEqual(coverage.uncoveredFiles, [], JSON.stringify(coverage.issues));
  assert.ok(!coverage.locks.some((lock) => lock.taskId === 'T-1-0021'));

  // fence: fresh blocks, stale expires and is preserved, dead holder cannot release a successor
  const store = lockStore.resolveStore(two);
  const fence = path.join(store.writeDir, '.task-lock-acquire.json');
  const writeFence = (ageMs) => fs.writeFileSync(fence, JSON.stringify({ prefix: 'F-1', agentName: 'dead', acquiredAt: new Date(Date.now() - ageMs).toISOString() }));
  writeFence(0);
  assert.throws(() => quiet(() => guard.reserveNextTaskId(two, 'F-1', 'agent-a')), /busy/);
  assert.throws(() => quiet(() => adapterFor(two).lock('F-1-0009', 'agent-a')), /busy/);
  writeFence(lockStore.FENCE_TTL_MS + 1000);
  assert.strictEqual(quiet(() => guard.reserveNextTaskId(two, 'F-1', 'agent-a')).taskId, 'F-1-0001');
  assert.ok(!fs.existsSync(fence));
  assert.strictEqual(fs.readdirSync(store.writeDir).filter((name) => name.includes('.expired-')).length, 1);
  const mine = lockStore.acquireFence(store, { agentName: 'a' });
  writeFence(0);
  lockStore.releaseFence(mine);
  assert.ok(fs.existsSync(fence), 'successor fence survives');
  fs.unlinkSync(fence);

  // outside git: everything stays in .task-locks
  const plain = path.join(tempRoot, 'plain');
  fs.mkdirSync(plain);
  quiet(() => adapterFor(plain).lock('N-1-0001', 'agent-a'));
  const plainLock = path.join(plain, '.task-locks', 'N-1-0001.lock.json');
  assert.strictEqual(read(plainLock).worktree, undefined);
  quiet(() => adapterFor(plain).unlock('N-1-0001', 'agent-a'));
  assert.ok(!fs.existsSync(plainLock));

  console.log('PASS task-lock-shared-store');
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
