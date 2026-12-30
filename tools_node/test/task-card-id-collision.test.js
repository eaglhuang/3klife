#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { findNewCardIdCollisions, cardIdOf } = require('../lib/task-card-id-collision');

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'card-id-collision-')));
const git = (...args) => {
  const r = cp.spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
const write = (rel, text = 'x\n') => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text, 'utf8');
};

assert.equal(cardIdOf('docs/agent-briefs/tasks/PROG/PROG-2-0001.md'), 'PROG-2-0001');
assert.equal(cardIdOf('docs/tasks/UI-2-0121_task.md'), 'UI-2-0121');
assert.equal(cardIdOf('docs/agent-briefs/tasks/README.md'), '');

git('init', '-q', '-b', 'master');
git('config', 'user.email', 't@example.invalid');
git('config', 'user.name', 't');
write('docs/agent-briefs/tasks/PROG/PROG-2-0001.md');
write('docs/agent-briefs/tasks/PROG/PROG-2-0002.md');
git('add', '-A');
git('commit', '-q', '-m', 'base');
git('checkout', '-q', '-b', 'feature');

// edit to an old card: never examined
write('docs/agent-briefs/tasks/PROG/PROG-2-0001.md', 'edited\n');
// hand-filled id that already exists on base under another folder: collision
write('docs/agent-briefs/tasks/OTHER/PROG-2-0002.md');
// fresh id: fine; id also added by another open PR: collision
write('docs/agent-briefs/tasks/PROG/PROG-2-0010.md');
write('docs/agent-briefs/tasks/PROG/PROG-2-0011.md');
git('add', '-A');
git('commit', '-q', '-m', 'feature');

const result = findNewCardIdCollisions(root, 'master', { listOpenPrCards: () => [{ number: 99, cardIds: ['PROG-2-0011', 'PROG-2-7777'] }] });
assert.equal(result.added, 3);
const summary = result.findings.map((f) => `${f.id}:${f.kind}:${f.other}`).sort();
assert.deepEqual(summary, ['PROG-2-0002:base-ref:docs/agent-briefs/tasks/PROG/PROG-2-0002.md', 'PROG-2-0011:open-pr:#99']);

// PR list unavailable: base-ref still reported, a warning says cross-PR was skipped
const degraded = findNewCardIdCollisions(root, 'master', { listOpenPrCards: () => { throw new Error('no gh'); } });
assert.equal(degraded.findings.length, 1);
assert.match(degraded.warnings[0], /NOT RUN \(未檢查\)/);
assert.equal(degraded.crossPrChecked, false);
assert.equal(findNewCardIdCollisions(root, 'master', {}).crossPrChecked, false);
assert.equal(result.crossPrChecked, true);

// the CLI is report-only by default and fails only with --strict
const env = { ...process.env, TASK_ID_SKIP_GH: '1' };
const probe = path.join(root, 'tools_node');
fs.mkdirSync(probe, { recursive: true });
fs.cpSync(path.join(__dirname, '..'), probe, { recursive: true, filter: (src) => !src.includes(`${path.sep}test`) });
const run = (extra) => cp.spawnSync(process.execPath, [path.join(probe, 'validate-task-card-id-collision.js'), '--base', 'master', ...extra], { cwd: root, encoding: 'utf8', env });
const soft = run([]);
assert.equal(soft.status, 0, soft.stderr);
assert.match(soft.stdout, /::warning file=docs\/agent-briefs\/tasks\/OTHER\/PROG-2-0002\.md::/);
assert.match(soft.stdout, /report-only/);
assert.match(soft.stdout, /cross-PR: NOT CHECKED \(未檢查\)/);
assert.match(soft.stdout, /::warning::\[card-id-collision\] cross-PR collision check NOT RUN/);
assert.equal(run(['--strict']).status, 1);

try {
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
} catch {
  // temp dir only
}
console.log('task-card-id-collision tests passed');
