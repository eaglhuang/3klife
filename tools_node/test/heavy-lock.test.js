#!/usr/bin/env node
'use strict';

// Stale heavy locks are reclaimed; live ones never are. Temp directory only.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const heavy = require('../heavy-lock');

const CLI = path.join(__dirname, '..', 'heavy-lock.js');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-lock-'));
let counter = 0;

function freshDir() {
  counter += 1;
  return path.join(root, `case-${counter}`);
}

function deadPid() {
  return spawnSync(process.execPath, ['-e', '']).pid;
}

function plant(dir, owner) {
  const lockPath = path.join(dir, heavy.LOCK_NAME);
  fs.mkdirSync(lockPath, { recursive: true });
  if (owner) {
    fs.writeFileSync(path.join(lockPath, 'owner.json'), JSON.stringify({
      owner: 'planted',
      host: os.hostname(),
      startedAt: new Date().toISOString(),
      token: `token-${counter}`,
      ...owner,
    }));
  }
  return lockPath;
}

function age(lockPath, minutes) {
  const then = new Date(Date.now() - minutes * 60000);
  fs.utimesSync(lockPath, then, then);
}

function cli(dir, ...args) {
  return spawnSync(process.execPath, [CLI, args[0], '--dir', dir, ...args.slice(1)], { encoding: 'utf8' });
}

const acquire = (dir) => heavy.tryAcquire(dir, { owner: 'tester' });

async function main() {
  // live holder: kept, however long it has been running
  let dir = freshDir();
  let lockPath = plant(dir, { pid: process.pid });
  age(lockPath, 24 * 60);
  assert.strictEqual(acquire(dir).ok, false);
  assert.strictEqual(heavy.inspectLock(lockPath).reason, 'holder-alive');

  // wrapper killed but its child still running: kept
  dir = freshDir();
  plant(dir, { pid: deadPid(), childPid: process.pid });
  assert.strictEqual(acquire(dir).ok, false);

  // another host: its pid means nothing here, kept
  dir = freshDir();
  plant(dir, { pid: deadPid(), host: 'some-other-host' });
  assert.strictEqual(acquire(dir).ok, false);

  // dead holder: reclaimed, old lock preserved under done-stale
  dir = freshDir();
  plant(dir, { pid: deadPid() });
  const taken = acquire(dir);
  assert.strictEqual(taken.ok, true);
  assert.ok(fs.readdirSync(dir).some((name) => name.startsWith('heavy.lock.done-stale-')));

  // release only removes our own lock
  assert.strictEqual(heavy.releaseLock(taken.lockPath, { owner: 'x', token: 'not-mine' }), false);
  assert.ok(fs.existsSync(taken.lockPath));
  assert.strictEqual(heavy.releaseLock(taken.lockPath, taken.owner), true);
  assert.ok(!fs.existsSync(taken.lockPath));

  // no owner (bare mkdir): kept while young, even with a tiny requested timeout
  dir = freshDir();
  lockPath = plant(dir);
  age(lockPath, 5);
  assert.strictEqual(heavy.inspectLock(lockPath, { ownerlessTimeoutMs: 1000 }).state, 'held');
  age(lockPath, 30);
  assert.strictEqual(acquire(dir).ok, false);
  age(lockPath, 61);
  assert.strictEqual(cli(dir, 'status').status, 76);
  assert.strictEqual(acquire(dir).ok, true);

  // late second reclaimer with an old verdict cannot move the new live lock
  for (const legacy of [false, true]) {
    dir = freshDir();
    lockPath = plant(dir, legacy ? null : { pid: deadPid() });
    if (legacy) age(lockPath, 90);
    const verdict = heavy.inspectLock(lockPath);
    assert.strictEqual(verdict.state, 'stale');
    assert.strictEqual(heavy.reclaimStaleLock(lockPath, verdict), true);
    const live = acquire(dir);
    assert.strictEqual(live.ok, true);
    assert.strictEqual(heavy.reclaimStaleLock(lockPath, verdict), false);
    assert.strictEqual(heavy.inspectLock(lockPath).owner.token, live.owner.token);
  }

  // run: passes the exit code through and releases
  dir = freshDir();
  let result = cli(dir, 'run', '--owner', 'tester', '--', 'node', '-e', 'process.exit(7)');
  assert.strictEqual(result.status, 7, result.stderr);
  assert.strictEqual(cli(dir, 'status').status, 0);

  // run: while a job is running a second one is refused with 75
  dir = freshDir();
  const marker = path.join(root, 'started');
  const script = path.join(root, 'job.js');
  fs.writeFileSync(script, `require('fs').writeFileSync(${JSON.stringify(marker)}, '1'); setTimeout(() => {}, 60000);`);
  const holder = spawn(process.execPath, [CLI, 'run', '--dir', dir, '--owner', 'first', '--', 'node', script], { stdio: 'ignore' });
  let childPid = 0;
  try {
    const limit = Date.now() + 30000;
    while (!fs.existsSync(marker)) {
      assert.ok(Date.now() < limit, 'job did not start');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    childPid = heavy.inspectLock(path.join(dir, heavy.LOCK_NAME)).owner.childPid;
    result = cli(dir, 'run', '--owner', 'second', '--', 'node', '-e', '0');
    assert.strictEqual(result.status, 75, result.stderr);
    assert.ok(result.stderr.includes('first'), result.stderr);
  } finally {
    // only the processes this test started
    for (const pid of [childPid, holder.pid]) {
      try { if (pid) process.kill(pid); } catch { /* already gone */ }
    }
    await new Promise((resolve) => (holder.exitCode === null && holder.signalCode === null ? holder.once('exit', resolve) : resolve()));
  }

  assert.strictEqual(heavy.parseDuration('2h', 0), 7200000);
  assert.throws(() => heavy.parseDuration('soon', 0));
  console.log('PASS heavy-lock');
}

main()
  .catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => {
    try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* temp dir */ }
  });
