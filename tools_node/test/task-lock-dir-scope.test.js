#!/usr/bin/env node
'use strict';

// PROG-2-12822: folder locks must fingerprint without EISDIR, and folder vs
// file scopes must conflict in both directions (path-segment aware).
// All state lives in temp repos; the real .task-locks directory is never touched.

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { LockAdapter } = require('../adapters/atm-3klife/lock-adapter');
const handoffDiff = require('../lib/handoff-diff-core');

delete process.env.TASK_LOCK_TRACE_JSONL;
process.env.TASK_ID_SKIP_FETCH = '1';
process.env.TASK_ID_SKIP_GH = '1';

const cleanups = [];

function makeRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dir-scope-test-'));
  cleanups.push(root);
  fs.mkdirSync(path.join(root, '.task-locks'), { recursive: true });
  const adapter = new LockAdapter({
    projectRoot: root,
    lockDir: path.join(root, '.task-locks'),
    taskCardDir: path.join(root, 'docs', 'agent-briefs', 'tasks'),
  });
  return { root, adapter };
}

function writeFile(root, rel, text) {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text, 'utf8');
  return abs;
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

// Golden value computed with the pre-change file algorithm. Existing file locks
// store this kind of hash; if it changes, every existing lock check turns stale.
test('file fingerprint is unchanged (golden, existing lock files stay valid)', () => {
  const { root } = makeRepo();
  const file = writeFile(root, 'docs/fixed.md', 'golden content\n');
  const when = new Date('2026-01-02T03:04:05.000Z');
  fs.utimesSync(file, when, when);
  const fp = handoffDiff.buildScopeFingerprint(root, ['docs/fixed.md']);
  assert.strictEqual(fp.fingerprint, 'sha256:2f70a0ae3c0867e586eaa255621cba8c8bef3069da6a21528e053866079c3da7');
});

test('folder fingerprint does not throw EISDIR', () => {
  const { root } = makeRepo();
  writeFile(root, 'assets/x/a.png', 'PNG');
  assert.doesNotThrow(() => handoffDiff.buildScopeFingerprint(root, ['assets/x']));
  const fp = handoffDiff.buildScopeFingerprint(root, ['assets/x']);
  assert.strictEqual(fp.missingCount, 0);
  assert.ok(fp.fingerprint);
});

test('missing folder is reported as missing, not thrown', () => {
  const { root } = makeRepo();
  const fp = handoffDiff.buildScopeFingerprint(root, ['assets/nope']);
  assert.strictEqual(fp.missingCount, 1);
});

test('folder fingerprint changes when a file inside changes', () => {
  const { root } = makeRepo();
  const inside = writeFile(root, 'assets/y/a.txt', 'one');
  const before = handoffDiff.buildScopeFingerprint(root, ['assets/y']).fingerprint;
  fs.writeFileSync(inside, 'twotwo', 'utf8');
  const after = handoffDiff.buildScopeFingerprint(root, ['assets/y']).fingerprint;
  assert.notStrictEqual(before, after);
});

test('folder fingerprint changes when a new file is added inside', () => {
  const { root } = makeRepo();
  writeFile(root, 'assets/z/a.txt', 'one');
  const before = handoffDiff.buildScopeFingerprint(root, ['assets/z']).fingerprint;
  writeFile(root, 'assets/z/sub/b.txt', 'two');
  const after = handoffDiff.buildScopeFingerprint(root, ['assets/z']).fingerprint;
  assert.notStrictEqual(before, after);
});

test('locking a folder blocks a task that wants a file inside it', () => {
  const { root, adapter } = makeRepo();
  writeFile(root, 'docs/guide/a.md', 'x');
  adapter.lock('PROG-2-90001', 'agent-one', ['docs/guide']);
  const result = adapter.checkCrossShard('PROG-2-90002', ['docs/guide/a.md']);
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflicts.length, 1);
});

test('locking a file blocks a task that wants the folder containing it', () => {
  const { root, adapter } = makeRepo();
  writeFile(root, 'docs/guide/a.md', 'x');
  adapter.lock('PROG-2-90003', 'agent-one', ['docs/guide/a.md']);
  const result = adapter.checkCrossShard('PROG-2-90004', ['docs/guide']);
  assert.strictEqual(result.ok, false);
});

test('similar prefix does not conflict (a/b vs a/bc)', () => {
  const { root, adapter } = makeRepo();
  writeFile(root, 'a/bc/x.txt', 'x');
  adapter.lock('PROG-2-90005', 'agent-one', ['a/b']);
  assert.strictEqual(adapter.checkCrossShard('PROG-2-90006', ['a/bc/x.txt']).ok, true);
  assert.strictEqual(adapter.checkCrossShard('PROG-2-90006', ['a/bc']).ok, true);
});

test('backslash and trailing slash are normalized before conflict check', () => {
  const { root, adapter } = makeRepo();
  writeFile(root, 'docs/win/a.md', 'x');
  adapter.lock('PROG-2-90007', 'agent-one', ['docs\\win\\']);
  const result = adapter.checkCrossShard('PROG-2-90008', ['docs/win/a.md']);
  assert.strictEqual(result.ok, false);
});

test('unrelated paths do not conflict', () => {
  const { root, adapter } = makeRepo();
  writeFile(root, 'docs/one/a.md', 'x');
  writeFile(root, 'docs/two/a.md', 'x');
  adapter.lock('PROG-2-90009', 'agent-one', ['docs/one']);
  assert.strictEqual(adapter.checkCrossShard('PROG-2-90010', ['docs/two/a.md']).ok, true);
});

test('conflict is case-insensitive (Assets/a vs assets/a)', () => {
  const { root, adapter } = makeRepo();
  writeFile(root, 'assets/a/x.txt', 'x');
  adapter.lock('PROG-2-91001', 'agent-one', ['Assets/a']);
  assert.strictEqual(adapter.checkCrossShard('PROG-2-91002', ['assets/a']).ok, false);
});

test('conflict normalizes ../ segments (a/x/../b vs a/b/c.ts)', () => {
  const { root, adapter } = makeRepo();
  writeFile(root, 'a/b/c.ts', 'x');
  adapter.lock('PROG-2-91003', 'agent-one', ['a/x/../b']);
  assert.strictEqual(adapter.checkCrossShard('PROG-2-91004', ['a/b/c.ts']).ok, false);
});

test('conflict normalizes ./ prefix (./a vs a/f.md)', () => {
  const { root, adapter } = makeRepo();
  writeFile(root, 'a/f.md', 'x');
  adapter.lock('PROG-2-91005', 'agent-one', ['./a']);
  assert.strictEqual(adapter.checkCrossShard('PROG-2-91006', ['a/f.md']).ok, false);
});

test('conflict normalizes duplicate slashes', () => {
  const { root, adapter } = makeRepo();
  writeFile(root, 'a/f.md', 'x');
  adapter.lock('PROG-2-91007', 'agent-one', ['a//f.md']);
  assert.strictEqual(adapter.checkCrossShard('PROG-2-91008', ['a/f.md']).ok, false);
});

test('mtime-only change keeps folder fingerprint (content hash, not mtime)', () => {
  const { root } = makeRepo();
  const inside = writeFile(root, 'assets/m/a.txt', 'same');
  const before = handoffDiff.buildScopeFingerprint(root, ['assets/m']).fingerprint;
  const later = new Date('2030-01-01T00:00:00.000Z');
  fs.utimesSync(inside, later, later);
  const after = handoffDiff.buildScopeFingerprint(root, ['assets/m']).fingerprint;
  assert.strictEqual(after, before);
});

test('same-size content change changes folder fingerprint', () => {
  const { root } = makeRepo();
  const inside = writeFile(root, 'assets/c/a.txt', 'aaaa');
  const before = handoffDiff.buildScopeFingerprint(root, ['assets/c']).fingerprint;
  fs.writeFileSync(inside, 'bbbb', 'utf8');
  const after = handoffDiff.buildScopeFingerprint(root, ['assets/c']).fingerprint;
  assert.notStrictEqual(after, before);
});

test('over file-count limit falls back to name+size (same-size edit missed)', () => {
  const { root } = makeRepo();
  const dir = path.join(root, 'assets', 'big');
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < handoffDiff.FOLDER_MAX_FILES + 1; i += 1) {
    fs.writeFileSync(path.join(dir, `f${i}.txt`), 'a', 'utf8');
  }
  const before = handoffDiff.buildScopeFingerprint(root, ['assets/big']).fingerprint;
  fs.writeFileSync(path.join(dir, 'f0.txt'), 'b', 'utf8');
  const after = handoffDiff.buildScopeFingerprint(root, ['assets/big']).fingerprint;
  assert.strictEqual(after, before);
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
