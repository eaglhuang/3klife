#!/usr/bin/env node
'use strict';

// task-lock must not report success while dropping the scope, and must not
// claim to have unlocked anything it did not.
// Everything runs inside a throwaway git repository.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SELF = __filename;

if (process.argv[2] === '--child') {
  const root = process.argv[3];
  const { main } = require('../task-lock');
  const { createLockAdapter } = require('../adapters/atm-3klife/lock-adapter');
  const adapter = createLockAdapter({
    projectRoot: root,
    lockDir: path.join(root, '.task-locks'),
    taskCardDir: path.join(root, 'docs', 'agent-briefs', 'tasks'),
  });
  process.exit(main(process.argv.slice(4), adapter));
}

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'task-lock-scope-'));
const mainRoot = path.join(tempRoot, 'main');
const otherRoot = path.join(tempRoot, 'other');
const env = { ...process.env, TASK_ID_REMOTE_CHECK: '0', TASK_LOCK_TRACE_JSONL: path.join(tempRoot, 'trace.jsonl') };

function git(args) {
  const result = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: mainRoot, encoding: 'utf8' });
  assert.strictEqual(result.status, 0, result.stderr);
}

function run(root, ...args) {
  const result = spawnSync(process.execPath, [SELF, '--child', root, ...args], { encoding: 'utf8', env });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

// new locks live in the git common dir, shared by all worktrees
const sharedFile = (id) => path.join(mainRoot, '.git', 'task-locks', `${id}.lock.json`);

function readLock(id) {
  return JSON.parse(fs.readFileSync(sharedFile(id), 'utf8'));
}

try {
  fs.mkdirSync(mainRoot, { recursive: true });
  git(['init', '-q']);
  fs.writeFileSync(path.join(mainRoot, 'a.txt'), 'a\n');
  git(['add', 'a.txt']);
  git(['commit', '-qm', 'init']);
  git(['worktree', 'add', '-q', otherRoot, '-b', 'other']);

  const id = 'PROG-2-0001';
  const lockFile = sharedFile(id);

  // reserve cannot take a scope: refuse before creating anything
  let r = run(mainRoot, 'reserve', 'PROG-2', 'agent-a', '--files', 'a.txt');
  assert.strictEqual(r.status, 1, r.out);
  assert.ok(!fs.existsSync(lockFile));

  assert.strictEqual(run(mainRoot, 'reserve', 'PROG-2', 'agent-a', '--no-reassign').status, 0);

  // files without --files (or a typo flag) must not silently produce an empty scope
  for (const bad of [['a.txt'], ['--file', 'a.txt']]) {
    r = run(mainRoot, 'lock', id, 'agent-a', ...bad);
    assert.strictEqual(r.status, 1, r.out);
    assert.strictEqual(readLock(id).reservationOnly, true, 'reservation untouched');
  }

  // locking without a scope still works but says so
  r = run(mainRoot, 'lock', id, 'agent-a');
  assert.strictEqual(r.status, 0, r.out);
  assert.ok(r.out.includes('scope 是空的'), r.out);

  r = run(mainRoot, 'lock', id, 'agent-a', '--files=a.txt');
  assert.strictEqual(r.status, 0, r.out);
  assert.deepStrictEqual(readLock(id).files, ['a.txt']);
  assert.ok(!r.out.includes('scope 是空的'), r.out);

  // a legacy per-checkout lock of another worktree is visible but read-only
  const legacyId = 'PROG-2-0050';
  const legacyFile = path.join(mainRoot, '.task-locks', `${legacyId}.lock.json`);
  fs.mkdirSync(path.dirname(legacyFile), { recursive: true });
  fs.writeFileSync(legacyFile, JSON.stringify({ taskId: legacyId, agentName: 'agent-a', lockedAt: new Date().toISOString(), files: [] }));
  r = run(otherRoot, 'check', legacyId);
  assert.ok(r.out.includes('在其他工作樹被鎖定'), r.out);
  r = run(otherRoot, 'unlock', legacyId, 'agent-a');
  assert.strictEqual(r.status, 1, r.out);
  assert.ok(r.out.includes('agent-a') && r.out.includes('/main'), r.out);
  assert.ok(fs.existsSync(legacyFile), 'foreign lock is never deleted');

  // a shared lock is released from any worktree; afterwards unlock exits 1
  r = run(otherRoot, 'unlock', id, 'agent-a');
  assert.strictEqual(r.status, 0, r.out);
  assert.ok(!fs.existsSync(lockFile));
  r = run(mainRoot, 'unlock', id, 'agent-a');
  assert.strictEqual(r.status, 1, r.out);
  assert.ok(r.out.includes('未被鎖定'), r.out);

  console.log('PASS task-lock-scope-and-worktree');
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
