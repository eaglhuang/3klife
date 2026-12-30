#!/usr/bin/env node
'use strict';

// Fences (new shared and legacy per-checkout location) are superseded when
// older than the TTL or when their recorded pid is dead; never silently.
// Temp fixture repos only.
const assert = require('assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.TASK_ID_REMOTE_CHECK = '0';
process.env.TASK_LOCK_FENCE_WAIT_MS = '200';

const lockStore = require('../lib/task-lock-store');
const guard = require('../lib/task-id-guard');

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'task-lock-fence-'));
const FENCE = '.task-lock-acquire.json';
let counter = 0;

function quiet(fn) {
  const original = console.error;
  console.error = () => {};
  try {
    return fn();
  } finally {
    console.error = original;
  }
}

function makeRepo() {
  const root = path.join(tempRoot, `repo${counter += 1}`);
  fs.mkdirSync(root);
  cp.execFileSync('git', ['init', '-q', root], { stdio: 'pipe' });
  return root;
}

function deadPid() {
  const child = cp.spawnSync(process.execPath, ['-e', '0']);
  return child.pid;
}

function writeFence(file, holder, ageMs) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ prefix: 'F-1', agentName: 'x', acquiredAt: new Date(Date.now() - ageMs).toISOString(), ...holder }));
}

function reserve(root) {
  return quiet(() => guard.reserveNextTaskId(root, 'F-1', 'agent-a')).taskId;
}

function asides(dir) {
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.startsWith(`${FENCE}.`)) : [];
}

try {
  const livePid = process.ppid; // a process that is certainly running
  const dead = deadPid();
  const stale = lockStore.FENCE_TTL_MS + 1000;
  const locations = {
    legacy: (root) => path.join(root, '.task-locks', FENCE),
    shared: (root) => path.join(lockStore.resolveStore(root).writeDir, FENCE),
  };

  for (const [name, locate] of Object.entries(locations)) {
    // within timeout: no pid or live pid blocks
    for (const holder of [{}, { pid: livePid }]) {
      const root = makeRepo();
      writeFence(locate(root), holder, 1000);
      assert.throws(() => reserve(root), /busy/, `${name} fresh ${JSON.stringify(holder)} blocks`);
      assert.ok(fs.existsSync(locate(root)), 'live fence untouched');
    }
    // dead pid within timeout: superseded and preserved
    let root = makeRepo();
    writeFence(locate(root), { pid: dead }, 1000);
    assert.strictEqual(reserve(root), 'F-1-0001', `${name} dead pid superseded`);
    assert.ok(!fs.existsSync(locate(root)), 'fence released after reserve');
    assert.strictEqual(asides(path.dirname(locate(root))).filter((entry) => entry.includes(`dead-pid-${dead}`)).length, 1);
    // after timeout: superseded even for a live pid or no pid
    for (const holder of [{}, { pid: livePid }]) {
      root = makeRepo();
      writeFence(locate(root), holder, stale);
      assert.strictEqual(reserve(root), 'F-1-0001', `${name} expired ${JSON.stringify(holder)} superseded`);
      assert.strictEqual(asides(path.dirname(locate(root))).filter((entry) => entry.includes('.expired-')).length, 1);
    }
  }

  // a legacy fence in another worktree is honoured the same way
  const main = makeRepo();
  cp.execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'init'], { cwd: main, stdio: 'pipe' });
  const other = path.join(tempRoot, 'other');
  cp.execFileSync('git', ['worktree', 'add', '-q', other, '-b', 'other'], { cwd: main, stdio: 'pipe' });
  writeFence(path.join(other, '.task-locks', FENCE), { pid: dead }, 1000);
  assert.strictEqual(reserve(main), 'F-1-0001');
  writeFence(path.join(other, '.task-locks', FENCE), { pid: livePid }, 1000);
  assert.throws(() => reserve(main), /busy/);

  console.log('PASS task-lock-fence-staleness');
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
