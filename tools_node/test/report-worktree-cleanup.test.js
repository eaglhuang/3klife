#!/usr/bin/env node
'use strict';

// The cleanup report keeps everything it must and never removes anything.
// Runs against a throwaway clone; "later" is simulated with options.now.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { buildReport } = require('../report-worktree-cleanup');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-report-'));
const main = path.join(root, 'main');

function git(cwd, ...args) {
  const result = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd, encoding: 'utf8' });
  assert.strictEqual(result.status, 0, `${args.join(' ')}: ${result.stderr}`);
}

function add(name) {
  const dir = path.join(root, name);
  git(main, 'worktree', 'add', '-q', '-b', name, dir);
  return dir;
}

try {
  git(root, 'init', '-q', '--bare', 'origin.git');
  git(root, 'init', '-q', 'main');
  fs.writeFileSync(path.join(main, '.gitignore'), '.task-locks/\n');
  git(main, 'add', '.gitignore');
  git(main, 'commit', '-qm', 'init');
  git(main, 'remote', 'add', 'origin', path.join(root, 'origin.git'));
  git(main, 'push', '-q', 'origin', 'HEAD:refs/heads/master');

  add('idle');
  const dirty = add('dirty');
  fs.writeFileSync(path.join(dirty, 'new.txt'), 'x');
  const unpushed = add('unpushed');
  fs.writeFileSync(path.join(unpushed, 'work.txt'), 'x');
  git(unpushed, 'add', 'work.txt');
  git(unpushed, 'commit', '-qm', 'local only');
  git(main, 'worktree', 'lock', add('locked'));
  const holder = add('holder');
  fs.mkdirSync(path.join(holder, '.task-locks'));
  fs.writeFileSync(path.join(holder, '.task-locks', 'PROG-2-0001.lock.json'), '{}');

  const reasons = (options) => Object.fromEntries(buildReport(main, options)
    .map((entry) => [path.basename(entry.path), entry.reason]));

  // freshly created: nothing is a candidate
  assert.strictEqual(reasons().idle, 'created within 6h');

  const later = reasons({ now: Date.now() + 7 * 3600000 });
  assert.deepStrictEqual(later, {
    main: 'main worktree',
    idle: '',
    dirty: 'uncommitted or untracked files',
    unpushed: 'HEAD not on any remote branch',
    locked: 'git worktree lock',
    holder: 'holds task locks',
  });

  // a recent write keeps an otherwise idle worktree
  const later2 = Date.now() + 7 * 3600000;
  const recent = new Date(later2 - 60000);
  fs.utimesSync(path.join(root, 'idle', '.gitignore'), recent, recent);
  assert.strictEqual(reasons({ now: later2 }).idle, 'written within 6h');

  // report only: every worktree is still there
  for (const name of ['idle', 'dirty', 'unpushed', 'locked', 'holder']) {
    assert.ok(fs.existsSync(path.join(root, name)), name);
  }
  console.log('PASS report-worktree-cleanup');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
