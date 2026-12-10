#!/usr/bin/env node
'use strict';

// PROG-2-11156: per-entry registry overlay and branch migration.
// Runs the real CLI against a copy of the tooling inside a temporary repository.

const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TOOLS = path.resolve(__dirname, '..');
const SHARDS = 'docs/doc-id-registry-shards';
const ENTRIES = 'docs/doc-id-registry-entries';
const STUB = 'docs/doc-id-registry.json';
const ENV = { ...process.env, DOC_ID_SKIP_FETCH: '1', DOC_ID_SKIP_OPEN_PRS: '1' };
delete ENV.DOC_ID_BASE_REF;

function git(root, ...args) {
  const result = cp.spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout.trim();
}

function node(root, script, ...args) {
  return cp.spawnSync(process.execPath, [path.join(root, 'tools_node', script), ...args], { cwd: root, encoding: 'utf8', env: ENV });
}

function ok(root, script, ...args) {
  const result = node(root, script, ...args);
  assert.equal(result.status, 0, `${script} ${args.join(' ')}\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}

function write(root, rel, content) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), content, 'utf8');
}

const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const taskDoc = (name) => `docs/agent-briefs/tasks/${name}.md`;
const entryFile = (id) => `${ENTRIES}/task/${id.slice(-4, -2)}/${id}.json`;

function commitAll(root, message) {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', message);
}

function legacyShard(root) {
  return JSON.parse(read(root, `${SHARDS}/registry-task.json`));
}

function changedFiles(root) {
  return git(root, 'status', '--porcelain', '--untracked-files=all').split('\n').filter(Boolean)
    .map((line) => line.trim().replace(/^\S+\s+/, '')).sort();
}

/** A repository with one legacy entry, built by the real full rebuild. */
function setupRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-id-overlay-'));
  for (const name of ['doc-id-registry.js', 'doc-id-migrate-branch.js', 'resolve-doc-id.js', 'shard-manager.js', 'lib', 'adapters']) {
    fs.cpSync(path.join(TOOLS, name), path.join(root, 'tools_node', name), { recursive: true });
  }
  write(root, `${SHARDS}/.shardrc.json`, read(path.resolve(TOOLS, '..'), `${SHARDS}/.shardrc.json`));
  write(root, '.gitignore', '.task-locks/\n');
  write(root, taskDoc('legacy'), '# Legacy card\n');
  git(root, 'init', '-q', '-b', 'master');
  git(root, 'config', 'user.email', 'test@example.invalid');
  git(root, 'config', 'user.name', 'doc-id-test');
  git(root, 'config', 'core.autocrlf', 'false');
  ok(root, 'doc-id-registry.js');
  // The rebuild above had no legacy registry, so it wrote shards only.
  assert.equal(legacyShard(root).length, 1);
  assert.ok(!fs.existsSync(path.join(root, ENTRIES)));
  commitAll(root, 'base');
  git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
  return root;
}

function withRepo(fn) {
  const root = setupRepo();
  try {
    fn(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function assignOnBranch(root, branch, name) {
  git(root, 'checkout', '-q', '-b', branch, 'master');
  write(root, taskDoc(name), `# ${name}\n`);
  ok(root, 'doc-id-registry.js', '--assign', taskDoc(name));
}

const mergeTree = (root, a, b) => cp.spawnSync('git', ['merge-tree', '--write-tree', a, b], { cwd: root, encoding: 'utf8' });

function testAssignTouchesOnlyEntryAndDocument() {
  withRepo((root) => {
    assignOnBranch(root, 'a', 'first');
    assert.deepEqual(changedFiles(root), [taskDoc('first'), entryFile('doc_task_0002')].sort());
    assert.match(ok(root, 'resolve-doc-id.js', 'doc_task_0002'), /first\.md/);
    assert.match(ok(root, 'resolve-doc-id.js', 'doc_task_0001'), /legacy\.md/);
    ok(root, 'doc-id-registry.js', '--verify');
    ok(root, 'doc-id-registry.js', '--check-collisions', '--base', 'origin/master');
    assert.match(ok(root, 'doc-id-registry.js', '--assign', taskDoc('first')), /Already registered/);

    // Renumbering an entry-file doc moves the file and leaves the shards alone.
    ok(root, 'doc-id-registry.js', '--renumber', taskDoc('first'));
    assert.ok(!fs.existsSync(path.join(root, entryFile('doc_task_0002'))));
    assert.deepEqual(changedFiles(root), [taskDoc('first'), entryFile('doc_task_0003')].sort());
  });
}

function testDifferentIdsMergeCleanly() {
  withRepo((root) => {
    assignOnBranch(root, 'a', 'first');
    commitAll(root, 'a');
    git(root, 'checkout', '-q', 'master');
    // The reservation ledger makes the second branch take the next number.
    assignOnBranch(root, 'b', 'second');
    commitAll(root, 'b');
    assert.ok(fs.existsSync(path.join(root, entryFile('doc_task_0003'))));
    const merge = mergeTree(root, 'a', 'b');
    assert.equal(merge.status, 0, merge.stdout);
  });
}

function testSameIdIsAnAddAddConflict() {
  withRepo((root) => {
    for (const [branch, name] of [['a', 'first'], ['b', 'second']]) {
      fs.rmSync(path.join(root, '.git', 'doc-id-reservations.json'), { force: true });
      assignOnBranch(root, branch, name);
      commitAll(root, branch);
      git(root, 'checkout', '-q', 'master');
    }
    const merge = mergeTree(root, 'a', 'b');
    assert.equal(merge.status, 1, merge.stdout);
    assert.match(merge.stdout, /add\/add.*doc_task_0002\.json/);
  });
}

function testCrossSourceDuplicatesFail() {
  withRepo((root) => {
    const legacy = legacyShard(root)[0];
    write(root, entryFile(legacy.id), `${JSON.stringify({ ...legacy, path: taskDoc('other') })}\n`);
    write(root, taskDoc('other'), '# other\n');
    for (const args of [['--verify'], ['--assign', taskDoc('other')], []]) {
      const result = node(root, 'doc-id-registry.js', ...args);
      assert.notEqual(result.status, 0, args.join(' '));
      assert.match(result.stderr, /registered twice with different paths/);
    }
    assert.deepEqual(legacyShard(root)[0], legacy, 'a failing rebuild must not rewrite the shards');
    let result = node(root, 'doc-id-registry.js', '--check-collisions', '--base', 'origin/master');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /appears twice/);

    // Same path under a second id.
    fs.rmSync(path.join(root, entryFile(legacy.id)));
    write(root, entryFile('doc_task_0009'), `${JSON.stringify({ ...legacy, id: 'doc_task_0009' })}\n`);
    result = node(root, 'doc-id-registry.js', '--check-collisions', '--base', 'origin/master');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /is registered twice/);
    assert.match(node(root, 'doc-id-registry.js', '--verify').stderr, /Duplicate path/);
  });
}

function testBaseRefEntriesRaiseTheFloor() {
  withRepo((root) => {
    git(root, 'branch', 'stale');
    write(root, entryFile('doc_task_0007'), `${JSON.stringify({ id: 'doc_task_0007', path: taskDoc('landed'), title: 'landed', category: 'task' })}\n`);
    write(root, taskDoc('landed'), '<!-- doc_id: doc_task_0007 -->\n# landed\n');
    commitAll(root, 'entry lands on master');
    git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
    git(root, 'checkout', '-q', 'stale');
    write(root, taskDoc('late'), '# late\n');
    ok(root, 'doc-id-registry.js', '--assign', taskDoc('late'));
    assert.ok(fs.existsSync(path.join(root, entryFile('doc_task_0008'))));
  });
}

function testRebuildKeepsEntriesOutOfShards() {
  withRepo((root) => {
    assignOnBranch(root, 'a', 'first');
    write(root, taskDoc('unregistered'), '# unregistered\n');
    for (const args of [['--reshard-current'], []]) {
      ok(root, 'doc-id-registry.js', ...args);
      assert.deepEqual(legacyShard(root).map((entry) => entry.id), ['doc_task_0001']);
      assert.ok(fs.existsSync(path.join(root, entryFile('doc_task_0002'))));
    }
    assert.ok(fs.existsSync(path.join(root, entryFile('doc_task_0003'))), 'a newly scanned doc gets an entry file');
  });
}

/** Known limit: renumbering a legacy record still edits the legacy shards once. */
function testRenumberLegacyDocMovesItToAnEntryFile() {
  withRepo((root) => {
    const shard = legacyShard(root);
    shard.push({ id: 'doc_task_0002', path: taskDoc('second'), title: 'second', category: 'task' });
    write(root, `${SHARDS}/registry-task.json`, JSON.stringify(shard, null, 2));
    write(root, taskDoc('second'), '<!-- doc_id: doc_task_0002 -->\n# second\n');
    commitAll(root, 'two legacy entries');
    ok(root, 'doc-id-registry.js', '--renumber', taskDoc('legacy'));
    assert.deepEqual(legacyShard(root).map((entry) => entry.id), ['doc_task_0002']);
    assert.ok(fs.existsSync(path.join(root, entryFile('doc_task_0003'))));
    assert.match(ok(root, 'resolve-doc-id.js', 'doc_task_0003'), /legacy\.md/);
  });
}

/** What a branch made with the old tooling looks like: appended shard entries. */
function legacyBranch(root, mutate) {
  git(root, 'checkout', '-q', '-b', 'old', 'master');
  const shard = legacyShard(root);
  shard.push({ id: 'doc_task_0002', path: taskDoc('old'), title: 'old', category: 'task' });
  if (mutate) mutate(shard);
  write(root, `${SHARDS}/registry-task.json`, `${JSON.stringify(shard, null, 2)}`);
  write(root, STUB, read(root, STUB).replace('"count": 1', '"count": 2'));
  write(root, taskDoc('old'), '<!-- doc_id: doc_task_0002 -->\n# old\n');
  commitAll(root, 'old style assign');
}

function testMigrateBranch() {
  withRepo((root) => {
    legacyBranch(root);
    assert.match(ok(root, 'doc-id-migrate-branch.js'), /Dry run/);
    assert.deepEqual(changedFiles(root), [], 'dry run must not write');

    ok(root, 'doc-id-migrate-branch.js', '--write');
    assert.deepEqual(changedFiles(root), [`${SHARDS}/registry-task.json`, STUB, entryFile('doc_task_0002')].sort());
    for (const file of [`${SHARDS}/registry-task.json`, STUB]) {
      assert.equal(git(root, 'diff', 'master', '--', file), '', `${file} must equal the merge base`);
    }
    assert.match(ok(root, 'resolve-doc-id.js', 'doc_task_0002'), /old\.md/);
    ok(root, 'doc-id-registry.js', '--check-collisions', '--base', 'origin/master');
  });
}

function testMigrateStopsWhenExistingEntriesChanged() {
  withRepo((root) => {
    legacyBranch(root, (shard) => { shard[0].title = 'edited'; });
    const result = node(root, 'doc-id-migrate-branch.js', '--write');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /was changed by this branch/);
    assert.deepEqual(changedFiles(root), []);
  });
}

testAssignTouchesOnlyEntryAndDocument();
testDifferentIdsMergeCleanly();
testSameIdIsAnAddAddConflict();
testCrossSourceDuplicatesFail();
testBaseRefEntriesRaiseTheFloor();
testRebuildKeepsEntriesOutOfShards();
testRenumberLegacyDocMovesItToAnEntryFile();
testMigrateBranch();
testMigrateStopsWhenExistingEntriesChanged();
console.log('[doc-id-entry-overlay.test] ok');
