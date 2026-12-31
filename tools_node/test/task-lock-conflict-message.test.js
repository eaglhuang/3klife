#!/usr/bin/env node
'use strict';

// PROG-2-12822: conflict output names the holder's worktree (or 未知) and the
// next step. It must never suggest a forced unlock.

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { LockAdapter } = require('../adapters/atm-3klife/lock-adapter');

delete process.env.TASK_LOCK_TRACE_JSONL;
process.env.TASK_ID_SKIP_FETCH = '1';
process.env.TASK_ID_SKIP_GH = '1';

const cleanups = [];

function makeRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'conflict-msg-test-'));
  cleanups.push(root);
  fs.mkdirSync(path.join(root, '.task-locks'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'shared.md'), 'x', 'utf8');
  return new LockAdapter({
    projectRoot: root,
    lockDir: path.join(root, '.task-locks'),
    taskCardDir: path.join(root, 'docs', 'agent-briefs', 'tasks'),
  });
}

function holdLock(adapter, extra) {
  const data = Object.assign({
    taskId: 'PROG-2-81001',
    agentName: 'holder-x',
    lockedAt: new Date().toISOString(),
    files: ['docs/shared.md'],
    scopeFingerprint: '',
    scopeFingerprintVersion: 'scope-fingerprint/v1',
  }, extra);
  fs.writeFileSync(path.join(adapter.lockDir, 'PROG-2-81001.lock.json'), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('conflict result carries holder worktree when recorded', () => {
  const adapter = makeRepo();
  holdLock(adapter, { worktree: 'C:/Users/User/worktrees/holder-wt' });
  const result = adapter.checkCrossShard('PROG-2-81002', ['docs/shared.md']);
  assert.strictEqual(result.conflicts[0].worktree, 'C:/Users/User/worktrees/holder-wt');
});

test('conflict result says 未知 when holder worktree is unknown', () => {
  const adapter = makeRepo();
  holdLock(adapter, {});
  const result = adapter.checkCrossShard('PROG-2-81002', ['docs/shared.md']);
  assert.strictEqual(result.conflicts[0].worktree, '未知');
});

test('lock failure message gives worktree and next step, no forced unlock', () => {
  const adapter = makeRepo();
  holdLock(adapter, { worktree: 'C:/Users/User/worktrees/holder-wt' });
  let message = '';
  try {
    adapter.lock('PROG-2-81001', 'someone-else', ['docs/shared.md']);
  } catch (error) {
    message = error.message;
  }
  assert.ok(message.length > 0, 'lock should fail on conflict');
  assert.ok(message.includes('holder-wt'), message);
  assert.ok(message.includes('先聯絡持有者，或改做別的工作'), message);
  assert.ok(!/強制|--force|force/i.test(message), message);
});

test('conflict next-step text is exported for the CLI', () => {
  const { conflictNextStep } = require('../lib/stale-lock-list');
  const text = conflictNextStep();
  assert.ok(text.includes('先聯絡持有者，或改做別的工作'));
  assert.ok(!/強制|force/i.test(text));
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
