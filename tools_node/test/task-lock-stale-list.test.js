#!/usr/bin/env node
'use strict';

// PROG-2-12822: read-only listing of locks older than 24 hours.
// The listing must never release or modify a lock.

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { LockAdapter } = require('../adapters/atm-3klife/lock-adapter');

delete process.env.TASK_LOCK_TRACE_JSONL;
process.env.TASK_ID_SKIP_FETCH = '1';
process.env.TASK_ID_SKIP_GH = '1';

const HOUR = 3600e3;
const NOW = Date.parse('2026-12-31T12:00:00.000Z');
const cleanups = [];

function makeRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stale-list-test-'));
  cleanups.push(root);
  fs.mkdirSync(path.join(root, '.task-locks'), { recursive: true });
  const adapter = new LockAdapter({
    projectRoot: root,
    lockDir: path.join(root, '.task-locks'),
    taskCardDir: path.join(root, 'docs', 'agent-briefs', 'tasks'),
  });
  return { root, adapter };
}

function writeLock(root, taskId, ageHours, extra = {}) {
  const file = path.join(root, '.task-locks', `${taskId}.lock.json`);
  const data = Object.assign({
    taskId,
    agentName: 'holder-a',
    lockedAt: new Date(NOW - ageHours * HOUR).toISOString(),
    files: ['docs/x.md'],
    scopeFingerprint: '',
    scopeFingerprintVersion: 'scope-fingerprint/v1',
  }, extra);
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  return file;
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('lists only locks older than 24 hours', () => {
  const { root, adapter } = makeRepo();
  writeLock(root, 'PROG-2-80001', 30);
  writeLock(root, 'PROG-2-80002', 2);
  writeLock(root, 'PROG-2-80003', 24);
  const rows = adapter.staleLocks({ nowMs: NOW, thresholdHours: 24 });
  assert.deepStrictEqual(rows.map((row) => row.taskId), ['PROG-2-80001']);
});

test('row carries task, holder, age and lock file path', () => {
  const { root, adapter } = makeRepo();
  const file = writeLock(root, 'PROG-2-80004', 50, { agentName: 'holder-b' });
  const [row] = adapter.staleLocks({ nowMs: NOW, thresholdHours: 24 });
  assert.strictEqual(row.taskId, 'PROG-2-80004');
  assert.strictEqual(row.agentName, 'holder-b');
  assert.ok(Math.abs(row.ageHours - 50) < 0.01, `ageHours=${row.ageHours}`);
  assert.strictEqual(row.lockFileExists, true);
  assert.ok(row.lockFile.endsWith('PROG-2-80004.lock.json'));
  assert.ok(fs.existsSync(file));
});

test('listing never releases or modifies a lock', () => {
  const { root, adapter } = makeRepo();
  const file = writeLock(root, 'PROG-2-80005', 99);
  const before = fs.readFileSync(file, 'utf8');
  adapter.staleLocks({ nowMs: NOW, thresholdHours: 24 });
  assert.strictEqual(fs.readFileSync(file, 'utf8'), before);
});

test('formatter shows holder, age and the no-auto-release note', () => {
  const { formatStaleLocks } = require('../lib/stale-lock-list');
  const text = formatStaleLocks([{
    taskId: 'PROG-2-80006', agentName: 'holder-c', ageHours: 30.5,
    lockFile: '.task-locks/PROG-2-80006.lock.json', lockFileExists: true, worktree: '',
  }]);
  assert.ok(text.includes('PROG-2-80006'));
  assert.ok(text.includes('holder-c'));
  assert.ok(text.includes('30.5'));
  assert.ok(text.includes('未知'), 'missing worktree shows 未知');
  assert.ok(/不會自動解/.test(text));
});

test('stale-locks is pure read: no lock dir created, .gitignore untouched', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stale-list-readonly-'));
  cleanups.push(root);
  const gitignore = path.join(root, '.gitignore');
  fs.writeFileSync(gitignore, 'node_modules/\n', 'utf8');
  const lockDir = path.join(root, '.task-locks');
  const adapter = new LockAdapter({
    projectRoot: root,
    lockDir,
    taskCardDir: path.join(root, 'docs', 'agent-briefs', 'tasks'),
  });
  const rows = adapter.staleLocks({ nowMs: NOW, thresholdHours: 24 });
  assert.deepStrictEqual(rows, []);
  assert.strictEqual(fs.existsSync(lockDir), false, 'lock dir must not be created');
  assert.strictEqual(fs.readFileSync(gitignore, 'utf8'), 'node_modules/\n', '.gitignore must not change');
});

let failed = 0;
for (const { name, fn } of tests) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`not ok - ${name}: ${error && error.message ? error.message.split('\n')[0] : error}`);
  }
}
for (const dir of cleanups) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* ignore */ }
}
console.log(`${tests.length - failed} passed, ${failed} failed`);
process.exitCode = failed > 0 ? 1 : 0;
