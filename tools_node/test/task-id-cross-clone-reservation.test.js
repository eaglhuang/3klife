#!/usr/bin/env node
'use strict';

/**
 * Cross-clone task id reservation (refs/atm-reservations/<id> on the remote).
 * Uses a throwaway bare "origin" plus separate clones, so nothing touches the
 * real repository or remote. Covers: two clones racing for a number, remote
 * offline, push rejected, push timeout, compare-and-delete release, TTL expiry
 * keeping the ref, and the payload carrying no paths.
 */

const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.TASK_ID_SKIP_GH = '1';
delete process.env.TASK_ID_SKIP_FETCH;
delete process.env.TASK_ID_REMOTE_CHECK;
delete process.env.TASK_ID_REMOTE_RESERVATION;

const guard = require('../lib/task-id-guard');
const occupancy = require('../lib/task-id-remote-occupancy');

const PREFIX = 'PROG-9';
const REF_PREFIX = occupancy.DEFAULT_POLICY.remoteReservationRefPrefix;
const GUARD_PATH = path.join(__dirname, '..', 'lib', 'task-id-guard.js');

function git(root, ...args) {
  const result = cp.spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout.trim();
}

function remoteRefs(originDir) {
  const out = git(originDir, 'for-each-ref', '--format=%(refname) %(objectname)', REF_PREFIX);
  const map = new Map();
  for (const line of out.split('\n').filter(Boolean)) {
    const [ref, sha] = line.split(' ');
    map.set(ref.slice(REF_PREFIX.length), sha);
  }
  return map;
}

function setup() {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'task-id-xclone-')));
  const originDir = path.join(base, 'origin.git');
  git(base, 'init', '-q', '--bare', '-b', 'master', originDir);
  const seed = path.join(base, 'seed');
  git(base, 'clone', '-q', originDir, seed);
  git(seed, 'config', 'user.email', 'test@example.invalid');
  git(seed, 'config', 'user.name', 'task-id-test');
  fs.mkdirSync(path.join(seed, 'docs', 'agent-briefs', 'tasks', 'PROG'), { recursive: true });
  fs.writeFileSync(path.join(seed, '.gitignore'), '.task-locks/\n', 'utf8');
  fs.writeFileSync(path.join(seed, 'docs', 'agent-briefs', 'tasks', 'PROG', `${PREFIX}-0001.md`), `---\nid: ${PREFIX}-0001\n---\n`, 'utf8');
  git(seed, 'add', '-A');
  git(seed, 'commit', '-q', '-m', 'base');
  git(seed, 'branch', '-M', 'master');
  git(seed, 'push', '-q', 'origin', 'master');
  const clones = {};
  for (const name of ['cloneA', 'cloneB']) {
    const dir = path.join(base, name);
    git(base, 'clone', '-q', originDir, dir);
    git(dir, 'config', 'user.email', 'test@example.invalid');
    git(dir, 'config', 'user.name', 'task-id-test');
    clones[name] = dir;
  }
  return { base, originDir, ...clones };
}

// A timed-out hook can keep a child git process alive for a few seconds on Windows;
// cleanup of the throwaway tree is best effort and must not fail the test.
function removeTree(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
  } catch {
    // leftover temp dir only
  }
}

function withEnv(fn) {
  const env = setup();
  occupancy.invalidateOccupancyCache();
  try {
    return fn(env);
  } finally {
    occupancy.invalidateOccupancyCache();
    removeTree(env.base);
  }
}

function reserve(root, agent, options = {}) {
  occupancy.invalidateOccupancyCache();
  return guard.reserveNextTaskId(root, PREFIX, agent, { quiet: true, noCache: true, ...options });
}

function ledgerEntries(root) {
  const common = git(root, 'rev-parse', '--git-common-dir');
  const file = path.resolve(root, common, occupancy.DEFAULT_POLICY.reservationLedgerFile);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).reservations : [];
}

function testSecondCloneSkipsUnpushedReservation() {
  withEnv(({ cloneA, cloneB, originDir }) => {
    const a = reserve(cloneA, 'agentA');
    const b = reserve(cloneB, 'agentB');
    assert.equal(a.taskId, `${PREFIX}-0002`);
    assert.equal(b.taskId, `${PREFIX}-0003`, 'clone B must not reuse the id clone A reserved but never pushed');
    assert.deepEqual([...remoteRefs(originDir).keys()].sort(), [`${PREFIX}-0002`, `${PREFIX}-0003`]);
  });
}

function testDirectRaceHasExactlyOneWinnerAndNeverOverwrites() {
  withEnv(({ cloneA, cloneB, originDir }) => {
    const policy = occupancy.DEFAULT_POLICY;
    const id = `${PREFIX}-0002`;
    const when = new Date().toISOString();
    const first = occupancy.claimRemoteReservation(cloneA, { taskId: id, agentName: 'agentA', reservedAt: when }, policy);
    const second = occupancy.claimRemoteReservation(cloneB, { taskId: id, agentName: 'agentB', reservedAt: when }, policy);
    assert.equal(first.status, 'claimed');
    assert.equal(second.status, 'taken');
    assert.equal(second.agentName, 'agentA');
    assert.equal(remoteRefs(originDir).get(id), first.sha, 'the existing ref must never be overwritten');

    const outcome = occupancy.recordSharedReservation(cloneB, { taskId: id, agentName: 'agentB' });
    assert.equal(outcome.ok, false);
    assert.equal(outcome.holder.remote, true);
    assert.equal(ledgerEntries(cloneB).some((entry) => entry.taskId === id), false, 'a lost race must not leave a ledger entry');
  });
}

function runChildReserve(root, agent) {
  return new Promise((resolve, reject) => {
    const code = `const g=require(${JSON.stringify(GUARD_PATH)});`
      + `const r=g.reserveNextTaskId(${JSON.stringify(root)},${JSON.stringify(PREFIX)},${JSON.stringify(agent)},{quiet:true,noCache:true});`
      + 'console.log(r.taskId);';
    const child = cp.spawn(process.execPath, ['-e', code], { env: { ...process.env, TASK_ID_SKIP_GH: '1' } });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (status) => (status === 0 ? resolve(out.trim()) : reject(new Error(err || `exit ${status}`))));
  });
}

async function testConcurrentCloneProcessesGetDistinctIds() {
  const env = setup();
  try {
    const ids = await Promise.all([runChildReserve(env.cloneA, 'agentA'), runChildReserve(env.cloneB, 'agentB')]);
    assert.notEqual(ids[0], ids[1], `two clones reserving at the same time got the same id: ${ids.join(',')}`);
  } finally {
    removeTree(env.base);
  }
}

function testOfflineFallsBackWithExplicitWarning() {
  withEnv(({ cloneA, base }) => {
    git(cloneA, 'remote', 'set-url', 'origin', path.join(base, 'missing.git'));
    const result = reserve(cloneA, 'agentA');
    assert.equal(result.taskId, `${PREFIX}-0002`);
    assert.match(result.crossCloneWarning, /not claimed across clones/);
    assert.equal(ledgerEntries(cloneA).find((entry) => entry.taskId === result.taskId).remoteRefSha, undefined);
  });
}

function installHook(originDir, body) {
  const hook = path.join(originDir, 'hooks', 'pre-receive');
  fs.mkdirSync(path.dirname(hook), { recursive: true });
  fs.writeFileSync(hook, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
}

function testPushRejectedFallsBackWithWarning() {
  withEnv(({ cloneA, originDir }) => {
    installHook(originDir, 'while read old new ref; do case "$ref" in refs/atm-reservations/*) echo "no reservation refs" >&2; exit 1;; esac; done');
    const result = reserve(cloneA, 'agentA');
    assert.equal(result.taskId, `${PREFIX}-0002`);
    assert.match(result.crossCloneWarning, /not claimed across clones/);
    assert.equal(remoteRefs(originDir).size, 0);
  });
}

function testPushTimeoutFallsBackWithWarning() {
  withEnv(({ cloneA, originDir }) => {
    installHook(originDir, 'sleep 4');
    const policy = { ...occupancy.DEFAULT_POLICY, remoteReservationTimeoutMs: 400 };
    const started = Date.now();
    const outcome = occupancy.recordSharedReservation(cloneA, { taskId: `${PREFIX}-0002`, agentName: 'agentA' }, policy);
    assert.equal(outcome.ok, true);
    assert.match(outcome.warning, /not claimed across clones/);
    assert.ok(Date.now() - started < 3500, 'a stuck remote must be cut off by the timeout');
  });
}

function testReleaseIsCompareAndDeleteAndTtlKeepsRef() {
  withEnv(({ cloneA, originDir }) => {
    const policy = occupancy.DEFAULT_POLICY;
    const a = reserve(cloneA, 'agentA');
    const sha = remoteRefs(originDir).get(a.taskId);
    assert.ok(sha);

    assert.equal(occupancy.releaseRemoteReservation(cloneA, { taskId: a.taskId, sha: 'a'.repeat(40) }, policy).ok, false);
    assert.equal(remoteRefs(originDir).get(a.taskId), sha, 'a stale expected value must not delete the ref');

    // TTL expiry alone must not delete the ref or the ledger entry backing it.
    const common = path.resolve(cloneA, git(cloneA, 'rev-parse', '--git-common-dir'));
    const file = path.join(common, policy.reservationLedgerFile);
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    data.reservations[0].reservedAt = new Date(Date.now() - 400 * 3600 * 1000).toISOString();
    fs.writeFileSync(file, JSON.stringify(data), 'utf8');
    occupancy.recordSharedReservation(cloneA, { taskId: `${PREFIX}-0050`, agentName: 'agentA' });
    assert.equal(remoteRefs(originDir).get(a.taskId), sha, 'TTL expiry must not delete the remote ref');
    assert.ok(ledgerEntries(cloneA).some((entry) => entry.taskId === a.taskId));

    // Once the card has landed on the base ref, the next ledger write releases it.
    occupancy.recordSharedReservation(cloneA, { taskId: `${PREFIX}-0051`, agentName: 'agentA' }, undefined, { landedIds: new Set([a.taskId]) });
    assert.equal(remoteRefs(originDir).has(a.taskId), false, 'a landed card releases its reservation ref');
  });
}

function testDropSharedReleasesOwnRef() {
  withEnv(({ cloneA, originDir }) => {
    const a = reserve(cloneA, 'agentA');
    assert.equal(remoteRefs(originDir).has(a.taskId), true);
    guard.releaseReservedTaskId(cloneA, a.taskId, 'agentA', { dropShared: true });
    assert.equal(remoteRefs(originDir).has(a.taskId), false);
  });
}

function testPayloadHasNoPathsOrMailboxData() {
  withEnv(({ cloneA, originDir }) => {
    const a = reserve(cloneA, 'agentA');
    const sha = remoteRefs(originDir).get(a.taskId);
    const body = git(originDir, 'cat-file', 'commit', sha);
    assert.equal(body.includes(cloneA.replace(/\\/g, '/')), false);
    assert.equal(body.includes(os.userInfo().username), false);
    assert.equal(body.includes('example.invalid'), false);
    const message = body.split('\n\n').slice(1).join('\n\n').trim();
    assert.deepEqual(Object.keys(JSON.parse(message)).sort(), ['agentName', 'reservedAt', 'taskId']);
  });
}

async function main() {
  testSecondCloneSkipsUnpushedReservation();
  testDirectRaceHasExactlyOneWinnerAndNeverOverwrites();
  await testConcurrentCloneProcessesGetDistinctIds();
  testOfflineFallsBackWithExplicitWarning();
  testPushRejectedFallsBackWithWarning();
  testPushTimeoutFallsBackWithWarning();
  testReleaseIsCompareAndDeleteAndTtlKeepsRef();
  testDropSharedReleasesOwnRef();
  testPayloadHasNoPathsOrMailboxData();
  console.log('[task-id-cross-clone-reservation.test] ok');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
