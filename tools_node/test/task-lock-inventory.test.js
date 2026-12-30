#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { LockAdapter } = require('../adapters/atm-3klife/lock-adapter');
const inventory = require('../adapters/atm-3klife/lock-inventory');

const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'task-lock-inventory-')));
const root = path.join(base, 'repo');
fs.mkdirSync(root);
cp.spawnSync('git', ['init', '-q', root], { encoding: 'utf8' });
const gone = path.join(base, 'deleted-worktree').replace(/\\/g, '/');

function writeLock(dir, id, extra = {}) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.lock.json`), JSON.stringify({
    taskId: id, agentName: 'agent-x', lockedAt: new Date(Date.now() - 5 * 86400000).toISOString(), files: [], reservationOnly: true, ...extra,
  }), 'utf8');
}
const shared = path.join(root, '.git', 'task-locks');
writeLock(shared, 'PROG-9-0001', { worktree: gone });                    // worktree gone, no PR -> orphan
writeLock(shared, 'PROG-9-0002', { worktree: gone });                    // worktree gone, has PR -> not orphan
writeLock(shared, 'PROG-9-0003', { worktree: root.replace(/\\/g, '/') }); // worktree present -> not orphan
writeLock(path.join(root, '.task-locks'), 'PROG-9-0004');               // own lock, no PR, worktree present

function snapshot() {
  const out = [];
  (function walk(dir) {
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      if (name === 'objects' || name === 'hooks') continue;
      if (fs.statSync(full).isDirectory()) walk(full);
      else if (full.includes('task-locks')) out.push(`${path.relative(root, full)}:${fs.readFileSync(full, 'utf8')}`);
    }
  })(root);
  return out.join('\n');
}

function run(args, deps) {
  const lines = [];
  const errs = [];
  const adapter = new LockAdapter({ projectRoot: root, lockDir: path.join(root, '.task-locks'), taskCardDir: path.join(root, 'docs', 'agent-briefs', 'tasks') });
  const code = inventory.main(args, adapter, { log: (l) => lines.push(l), errLog: (l) => errs.push(l), ...deps });
  return { code, out: lines.join('\n'), err: errs.join('\n') };
}

const before = snapshot();
const prs = [{ number: 77, title: 'feat PROG-9-0002 something', headRefName: 'x', state: 'MERGED' }];

const json = run(['--json'], { listPullRequests: () => prs });
const data = JSON.parse(json.out);
assert.equal(data.total, 4);
assert.deepEqual(data.byScope, { shared: 3, own: 1 });
assert.equal(data.prLookup, true);
assert.equal(data.orphans, 1);
const orphan = data.rows.find((row) => row.taskId === 'PROG-9-0001');
assert.equal(orphan.worktreeExists, false);
assert.deepEqual(data.rows.find((row) => row.taskId === 'PROG-9-0002').prs, [{ number: 77, state: 'MERGED' }]);
assert.equal(data.rows.find((row) => row.taskId === 'PROG-9-0003').worktreeExists, true);
assert.equal(data.rows.find((row) => row.taskId === 'PROG-9-0004').scope, 'own');

// A PR for PROG-9-00010 must not match PROG-9-0001 (token boundary); 0002 loses its PR here, so 2 orphans.
const nearMiss = run(['--json'], { listPullRequests: () => [{ number: 1, title: 'PROG-9-00010', headRefName: '', state: 'OPEN' }] });
assert.equal(JSON.parse(nearMiss.out).orphans, 2);

const text = run(['--orphans-only'], { listPullRequests: () => prs });
assert.match(text.out, /orphans \(worktree gone AND no PR\).*: 1/);
assert.match(text.out, /PROG-9-0001\tshared/);
assert.doesNotMatch(text.out, /PROG-9-0002\tshared/);

// No PR data: orphans are reported as unknown, never guessed.
const noGh = run(['--no-gh']);
assert.match(noGh.err, /PR lookup unavailable/);
assert.match(noGh.out, /: unknown/);

assert.equal(run(['--prefix', 'PROG-9-0002', '--json'], { listPullRequests: () => prs }).out.includes('PROG-9-0001'), false);
assert.throws(() => inventory.parseArgs(['--apply']), /unknown option/);
assert.equal(snapshot(), before, 'inventory must not change any lock file');

try {
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
} catch {
  // temp dir only
}
console.log('task-lock inventory tests passed');
