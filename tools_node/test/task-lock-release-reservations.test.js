#!/usr/bin/env node
'use strict';

// Tests for `task-lock.js release-reservations` (PROG-2-11024). All state lives
// in temp repos; the real .task-locks directory is never touched.

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const { LockAdapter } = require('../adapters/atm-3klife/lock-adapter');
const rr = require('../adapters/atm-3klife/lock-release-reservations');

delete process.env.TASK_LOCK_TRACE_JSONL;
process.env.TASK_ID_SKIP_FETCH = '1';
process.env.TASK_ID_SKIP_GH = '1';

const HOUR = 3600e3;
const NOW = Date.parse('2026-12-07T00:00:00.000Z');
const cleanups = [];

function makeRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-test-'));
  cleanups.push(root);
  fs.mkdirSync(path.join(root, '.task-locks'), { recursive: true });
  const adapter = new LockAdapter({
    projectRoot: root,
    lockDir: path.join(root, '.task-locks'),
    taskCardDir: path.join(root, 'docs', 'agent-briefs', 'tasks'),
  });
  return { root, adapter };
}

function lockPath(repo, id) { return path.join(repo.root, '.task-locks', `${id}.lock.json`); }

function writeLock(repo, id, overrides = {}, ageHours = 100) {
  const data = Object.assign({
    taskId: id,
    agentName: 'codex-gpt-5',
    lockedAt: new Date(NOW - ageHours * HOUR).toISOString(),
    files: [],
    scopeFingerprint: '',
    reservationOnly: true,
    reservationPrefix: 'PROG-2',
  }, overrides);
  fs.writeFileSync(lockPath(repo, id), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  return data;
}

function writeTrace(repo, events) {
  const lines = events.map((event) => JSON.stringify(Object.assign({ timestamp: new Date(NOW - 99 * HOUR).toISOString() }, event)));
  fs.appendFileSync(path.join(repo.root, '.task-locks', 'task-lock-trace.jsonl'), `${lines.join('\n')}\n`, 'utf8');
}

function readTraceEvents(repo) {
  const file = path.join(repo.root, '.task-locks', 'task-lock-trace.jsonl');
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
}

const emptyOccupancy = () => ({ enabled: true, baseRef: 'origin/master', sources: new Map(), reservations: [], warnings: [] });

function run(repo, args, extra = {}) {
  const out = [];
  const err = [];
  const code = rr.main(args, repo.adapter, Object.assign({
    now: NOW,
    log: (line) => out.push(line),
    errLog: (line) => err.push(line),
    collectRemoteOccupancy: emptyOccupancy,
  }, extra));
  return { code, out: out.join('\n'), err: err.join('\n') };
}

function planHashOf(output) {
  const match = /planHash: ([0-9a-f]{64})/.exec(output);
  assert(match, 'planHash printed');
  return match[1];
}

function rowFor(output, id) {
  return output.split('\n').find((line) => line.startsWith(`${id}\t`)) || '';
}

function snapshotDir(repo) {
  return fs.readdirSync(path.join(repo.root, '.task-locks')).sort().join(',');
}

function codesFor(repo, id, extra) {
  const result = run(repo, ['--prefix', 'PROG-2', '--ids', id], extra);
  return rowFor(result.out, id).split('\t')[5];
}

// --- default dry-run changes nothing and prints a plan -------------------------
{
  const repo = makeRepo();
  writeLock(repo, 'PROG-2-9001');
  writeLock(repo, 'PROG-2-9002', { agentName: 'claude-code-x' });
  const before = snapshotDir(repo);
  const result = run(repo, ['--prefix', 'PROG-2']);
  assert.strictEqual(result.code, 0);
  assert(/releasable=2/.test(result.out), result.out);
  assert(/notification list/.test(result.out));
  assert(/- codex-gpt-5 \(1\): PROG-2-9001/.test(result.out));
  assert.strictEqual(snapshotDir(repo), before, 'dry-run must not create or remove files');
  assert(fs.existsSync(lockPath(repo, 'PROG-2-9001')));
  assert.strictEqual(readTraceEvents(repo).length, 0);
}

// --- apply without confirm / wrong confirm refused ----------------------------
{
  const repo = makeRepo();
  writeLock(repo, 'PROG-2-9001');
  const noConfirm = run(repo, ['--prefix', 'PROG-2', '--apply']);
  assert.strictEqual(noConfirm.code, 1);
  assert(/requires --confirm/.test(noConfirm.err));
  assert(fs.existsSync(lockPath(repo, 'PROG-2-9001')));
  const wrong = run(repo, ['--prefix', 'PROG-2', '--apply', '--confirm', 'deadbeef']);
  assert.strictEqual(wrong.code, 1);
  assert(/planHash mismatch/.test(wrong.err));
  assert(fs.existsSync(lockPath(repo, 'PROG-2-9001')));
}

// --- planHash is stable and changes when lock content changes ----------------
{
  const repo = makeRepo();
  writeLock(repo, 'PROG-2-9001');
  const hashA = planHashOf(run(repo, ['--prefix', 'PROG-2']).out);
  assert.strictEqual(planHashOf(run(repo, ['--prefix', 'PROG-2']).out), hashA);
  writeLock(repo, 'PROG-2-9001', { note: 'edited' });
  const hashB = planHashOf(run(repo, ['--prefix', 'PROG-2']).out);
  assert.notStrictEqual(hashA, hashB);
  const stale = run(repo, ['--prefix', 'PROG-2', '--apply', '--confirm', hashA]);
  assert.strictEqual(stale.code, 1);
  assert(fs.existsSync(lockPath(repo, 'PROG-2-9001')), 'stale hash must not release');
}

// --- each refusal code --------------------------------------------------------
{
  const repo = makeRepo();
  // PROMOTED
  writeLock(repo, 'PROG-2-9010', { reservationOnly: undefined, files: ['a.js'], scopeFingerprint: 'abc' });
  assert(/PROMOTED/.test(codesFor(repo, 'PROG-2-9010')));
  // FILES_PRESENT
  writeLock(repo, 'PROG-2-9011', { files: ['a.js'] });
  assert(/FILES_PRESENT/.test(codesFor(repo, 'PROG-2-9011')));
  writeLock(repo, 'PROG-2-9012', { scopeFingerprint: 'abc' });
  assert(/FILES_PRESENT/.test(codesFor(repo, 'PROG-2-9012')));
  // TOO_RECENT
  writeLock(repo, 'PROG-2-9013', {}, 10);
  assert(/TOO_RECENT/.test(codesFor(repo, 'PROG-2-9013')));
  // HAS_TRACE_LOCK
  writeLock(repo, 'PROG-2-9014');
  writeTrace(repo, [{ command: 'reserve', taskId: 'PROG-2-9014', agentName: 'codex-gpt-5' }, { command: 'lock', taskId: 'PROG-2-9014', agentName: 'codex-gpt-5' }]);
  assert(/HAS_TRACE_LOCK/.test(codesFor(repo, 'PROG-2-9014')));
  // HAS_CARD (local card file)
  writeLock(repo, 'PROG-2-9015');
  fs.mkdirSync(path.join(repo.root, 'docs', 'agent-briefs', 'tasks', 'PROG'), { recursive: true });
  fs.writeFileSync(path.join(repo.root, 'docs', 'agent-briefs', 'tasks', 'PROG', 'PROG-2-9015.md'), '---\ntask_id: PROG-2-9015\n---\n');
  assert(/HAS_CARD/.test(codesFor(repo, 'PROG-2-9015')));
  // HAS_CARD (base ref) and HAS_BRANCH (branch / PR / other worktree ledger)
  writeLock(repo, 'PROG-2-9016');
  writeLock(repo, 'PROG-2-9017');
  writeLock(repo, 'PROG-2-9018');
  writeLock(repo, 'PROG-2-9019');
  const sources = new Map([
    ['PROG-2-9016', [{ kind: 'base-ref', detail: 'origin/master:docs/agent-briefs/tasks/PROG/PROG-2-9016.md' }]],
    ['PROG-2-9017', [{ kind: 'unmerged-commit', detail: 'commit abc (docs/x.md)' }]],
    ['PROG-2-9018', [{ kind: 'pull-request', detail: 'PR #1 (open)' }]],
  ]);
  const reservations = [{ taskId: 'PROG-2-9019', agentName: 'someone-agent', worktree: 'C:/elsewhere/wt', reservedAt: new Date(NOW).toISOString() }];
  const occ = () => ({ enabled: true, baseRef: 'origin/master', sources, reservations, warnings: [] });
  assert(/HAS_CARD/.test(codesFor(repo, 'PROG-2-9016', { collectRemoteOccupancy: occ })));
  assert(/HAS_BRANCH/.test(codesFor(repo, 'PROG-2-9017', { collectRemoteOccupancy: occ })));
  assert(/HAS_BRANCH/.test(codesFor(repo, 'PROG-2-9018', { collectRemoteOccupancy: occ })));
  assert(/HAS_BRANCH/.test(codesFor(repo, 'PROG-2-9019', { collectRemoteOccupancy: occ })));
  // unverifiable remote scan fails closed
  writeLock(repo, 'PROG-2-9020');
  const blind = () => ({ enabled: false, baseRef: null, sources: new Map(), reservations: [], warnings: [] });
  assert(/REMOTE_UNVERIFIED/.test(codesFor(repo, 'PROG-2-9020', { collectRemoteOccupancy: blind })));
}

// --- refused cards are never released, even with a confirmed hash -------------
{
  const repo = makeRepo();
  writeLock(repo, 'PROG-2-9030');
  writeLock(repo, 'PROG-2-9031', { files: ['x.js'] });
  const dry = run(repo, ['--prefix', 'PROG-2']);
  const applied = run(repo, ['--prefix', 'PROG-2', '--apply', '--confirm', planHashOf(dry.out)]);
  assert.strictEqual(applied.code, 0, applied.err);
  assert(!fs.existsSync(lockPath(repo, 'PROG-2-9030')));
  assert(fs.existsSync(lockPath(repo, 'PROG-2-9031')));
}

// --- check events are allowed but flagged -------------------------------------
{
  const repo = makeRepo();
  writeLock(repo, 'PROG-2-9040');
  writeTrace(repo, [{ command: 'reserve', taskId: 'PROG-2-9040', agentName: 'codex-gpt-5' }, { command: 'check', taskId: 'PROG-2-9040', agentName: 'codex-gpt-5' }]);
  const result = run(repo, ['--prefix', 'PROG-2']);
  assert(/RELEASABLE/.test(rowFor(result.out, 'PROG-2-9040')));
  assert(/had-check/.test(rowFor(result.out, 'PROG-2-9040')));
}

// --- apply: audit snapshot, trace event, ledger drop, idempotent rerun --------
{
  const repo = makeRepo();
  const original = writeLock(repo, 'PROG-2-9050');
  const dry = run(repo, ['--prefix', 'PROG-2']);
  const hash = planHashOf(dry.out);
  const dropped = [];
  const realDrop = require('../lib/task-id-remote-occupancy');
  const originalDrop = realDrop.dropSharedReservation;
  realDrop.dropSharedReservation = (root, entry) => { dropped.push(entry); return true; };
  let applied;
  try {
    applied = run(repo, ['--prefix', 'PROG-2', '--apply', '--confirm', hash, '--actor', 'Alice']);
  } finally {
    realDrop.dropSharedReservation = originalDrop;
  }
  assert.strictEqual(applied.code, 0, applied.err);
  assert(!fs.existsSync(lockPath(repo, 'PROG-2-9050')));
  assert.deepStrictEqual(dropped, [{ taskId: 'PROG-2-9050', agentName: 'codex-gpt-5' }]);
  const events = readTraceEvents(repo).filter((event) => event.command === 'release-reservation');
  assert.strictEqual(events.length, 1);
  assert.strictEqual(events[0].actor, 'Alice');
  assert.strictEqual(events[0].agentName, 'codex-gpt-5');
  assert.strictEqual(events[0].planHash, hash);
  assert.strictEqual(events[0].sharedReleased, true);
  assert.strictEqual(events[0].lockedAt, original.lockedAt);
  const auditDir = path.join(repo.root, '.task-locks', rr.AUDIT_DIR_NAME);
  const files = fs.readdirSync(auditDir);
  assert.strictEqual(files.length, 1);
  const audit = JSON.parse(fs.readFileSync(path.join(auditDir, files[0]), 'utf8'));
  assert.strictEqual(audit.planHash, hash);
  assert.deepStrictEqual(audit.entries[0].originalLock, original);
  assert.strictEqual(audit.entries[0].result, 'RELEASED');
  // restorable: raw content round-trips byte for byte
  assert.strictEqual(JSON.parse(audit.entries[0].originalLockRaw).taskId, 'PROG-2-9050');
  // fence is released
  assert(!fs.existsSync(path.join(repo.root, '.task-locks', '.task-lock-acquire.json')));
  // idempotent: rerun on the same ids is a no-op
  const again = run(repo, ['--prefix', 'PROG-2', '--ids', 'PROG-2-9050', '--apply', '--confirm', planHashOf(run(repo, ['--prefix', 'PROG-2', '--ids', 'PROG-2-9050']).out)]);
  assert.strictEqual(again.code, 0);
  assert.strictEqual(readTraceEvents(repo).filter((event) => event.command === 'release-reservation').length, 1);
  // the released owner has no lock left and later reruns find nothing
  assert(/releasable=0/.test(run(repo, ['--prefix', 'PROG-2']).out));
}

// --- promotion race: lock promoted between plan and release is skipped --------
{
  const repo = makeRepo();
  writeLock(repo, 'PROG-2-9060');
  writeLock(repo, 'PROG-2-9061', { agentName: 'claude-code-z' });
  const hash = planHashOf(run(repo, ['--prefix', 'PROG-2']).out);
  const applied = run(repo, ['--prefix', 'PROG-2', '--apply', '--confirm', hash], {
    afterPlan: (taskId) => {
      if (taskId === 'PROG-2-9060') {
        writeLock(repo, 'PROG-2-9060', { reservationOnly: undefined, files: ['src/a.js'], scopeFingerprint: 'fp' });
      }
    },
  });
  assert.strictEqual(applied.code, 0, applied.err);
  assert(/PROG-2-9060\tSKIPPED_PROMOTED/.test(applied.out), applied.out);
  assert(fs.existsSync(lockPath(repo, 'PROG-2-9060')), 'promoted lock must survive');
  assert(!fs.existsSync(lockPath(repo, 'PROG-2-9061')), 'other cards still released');
  const events = readTraceEvents(repo).filter((event) => event.command === 'release-reservation');
  assert.deepStrictEqual(events.map((event) => event.taskId), ['PROG-2-9061']);
}

// --- per-card failure does not abort the others -------------------------------
{
  const repo = makeRepo();
  writeLock(repo, 'PROG-2-9070');
  writeLock(repo, 'PROG-2-9071');
  const hash = planHashOf(run(repo, ['--prefix', 'PROG-2']).out);
  const applied = run(repo, ['--prefix', 'PROG-2', '--apply', '--confirm', hash], {
    afterPlan: (taskId) => { if (taskId === 'PROG-2-9070') throw new Error('boom'); },
  });
  assert.strictEqual(applied.code, 1);
  assert(/PROG-2-9070\tERROR: boom/.test(applied.out));
  assert(fs.existsSync(lockPath(repo, 'PROG-2-9070')));
  assert(!fs.existsSync(lockPath(repo, 'PROG-2-9071')));
  assert(!fs.existsSync(path.join(repo.root, '.task-locks', '.task-lock-acquire.json')));
}

// --- busy fence aborts without releasing --------------------------------------
{
  const repo = makeRepo();
  writeLock(repo, 'PROG-2-9080');
  const hash = planHashOf(run(repo, ['--prefix', 'PROG-2']).out);
  fs.writeFileSync(path.join(repo.root, '.task-locks', '.task-lock-acquire.json'), JSON.stringify({ taskId: 'X', agentName: 'y' }));
  const applied = run(repo, ['--prefix', 'PROG-2', '--apply', '--confirm', hash]);
  assert.strictEqual(applied.code, 1);
  assert(/busy/.test(applied.err));
  assert(fs.existsSync(lockPath(repo, 'PROG-2-9080')));
}

// --- human override vs AI names ------------------------------------------------
{
  const repo = makeRepo();
  writeLock(repo, 'PROG-2-9090', { agentName: 'Alice' });
  const ai = run(repo, ['--prefix', 'PROG-2']);
  assert(/NEEDS-CONSENT/.test(rowFor(ai.out, 'PROG-2-9090')), ai.out);
  // an AI-style --actor cannot self-escalate
  const aiActor = run(repo, ['--prefix', 'PROG-2', '--actor', 'codex-gpt-5']);
  assert(/NEEDS-CONSENT/.test(rowFor(aiActor.out, 'PROG-2-9090')));
  const refused = run(repo, ['--prefix', 'PROG-2', '--apply', '--confirm', planHashOf(ai.out)]);
  assert(fs.existsSync(lockPath(repo, 'PROG-2-9090')), 'needs-consent lock survives AI apply');
  assert.strictEqual(refused.code, 0);
  const human = run(repo, ['--prefix', 'PROG-2', '--actor', 'Bob']);
  assert(/RELEASABLE/.test(rowFor(human.out, 'PROG-2-9090')));
  assert(/override/.test(rowFor(human.out, 'PROG-2-9090')));
  const done = run(repo, ['--prefix', 'PROG-2', '--actor', 'Bob', '--apply', '--confirm', planHashOf(human.out)]);
  assert.strictEqual(done.code, 0, done.err);
  assert(!fs.existsSync(lockPath(repo, 'PROG-2-9090')));
  assert.strictEqual(readTraceEvents(repo).find((event) => event.command === 'release-reservation').humanOverride, true);
}

// --- owner with other recent activity needs consent ----------------------------
{
  const repo = makeRepo();
  writeLock(repo, 'PROG-2-9100');
  writeLock(repo, 'PROG-2-9101', {}, 5); // same owner, still fresh
  const ai = run(repo, ['--prefix', 'PROG-2']);
  assert(/NEEDS-CONSENT/.test(rowFor(ai.out, 'PROG-2-9100')), ai.out);
  const human = run(repo, ['--prefix', 'PROG-2', '--actor', 'Bob']);
  assert(/RELEASABLE/.test(rowFor(human.out, 'PROG-2-9100')));
  assert(/TOO_RECENT/.test(rowFor(human.out, 'PROG-2-9101')));
}

// --- AI cannot shorten the expiry; owner filter; ids outside prefix -----------
{
  const repo = makeRepo();
  writeLock(repo, 'PROG-2-9110', {}, 10);
  const shortAi = run(repo, ['--prefix', 'PROG-2', '--older-than', '1h']);
  assert.strictEqual(shortAi.code, 1);
  assert(/human --actor/.test(shortAi.err));
  const shortHuman = run(repo, ['--prefix', 'PROG-2', '--older-than', '1h', '--actor', 'Bob']);
  assert(/RELEASABLE/.test(rowFor(shortHuman.out, 'PROG-2-9110')));
  assert.strictEqual(run(repo, ['--prefix', 'PROG-2', '--ids', 'ATM-1-0001']).code, 1);
  assert.strictEqual(run(repo, ['--prefix', 'PROG-2', '--force']).code, 1);
  writeLock(repo, 'PROG-2-9111', { agentName: 'claude-code-y' });
  const owned = run(repo, ['--prefix', 'PROG-2', '--owner', 'claude-code-y']);
  assert(rowFor(owned.out, 'PROG-2-9111') && !rowFor(owned.out, 'PROG-2-9110'));
}

// --- end to end through task-lock.js with --root and a real git repo ----------
{
  const repo = makeRepo();
  const git = (args) => cp.spawnSync('git', args, { cwd: repo.root, encoding: 'utf8' });
  git(['init', '-q', '-b', 'master']);
  git(['config', 'user.email', 't@t']);
  git(['config', 'user.name', 't']);
  fs.writeFileSync(path.join(repo.root, '.gitignore'), '.task-locks/\n');
  fs.mkdirSync(path.join(repo.root, 'docs', 'agent-briefs', 'tasks', 'PROG'), { recursive: true });
  fs.writeFileSync(path.join(repo.root, 'docs', 'agent-briefs', 'tasks', 'PROG', '.gitkeep'), '');
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'init']);
  git(['checkout', '-q', '-b', 'feat/x']);
  fs.writeFileSync(path.join(repo.root, 'docs', 'agent-briefs', 'tasks', 'PROG', 'PROG-2-9201.md'), '---\ntask_id: PROG-2-9201\n---\n');
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'card']);
  git(['checkout', '-q', 'master']);
  writeLock(repo, 'PROG-2-9200');
  writeLock(repo, 'PROG-2-9201');
  const result = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'task-lock.js'), 'release-reservations', '--prefix', 'PROG-2', '--root', repo.root], {
    encoding: 'utf8',
    env: Object.assign({}, process.env, { TASK_ID_BASE_REF: 'master', TASK_ID_SKIP_FETCH: '1', TASK_ID_SKIP_GH: '1' }),
  });
  assert.strictEqual(result.status, 0, result.stderr);
  assert(/PROG-2-9200\tcodex-gpt-5\t\S+\t\S+\tRELEASABLE/.test(result.stdout), result.stdout);
  assert(/PROG-2-9201\t.*REFUSED\tHAS_BRANCH/.test(result.stdout), result.stdout);
  assert(fs.existsSync(lockPath(repo, 'PROG-2-9200')), 'dry-run via CLI changes nothing');
}

// --- apply waits for a busy lock fence, then reports 0 released if it stays busy ---
{
  const repo = makeRepo();
  writeLock(repo, 'PROG-2-9300');
  const hash = planHashOf(run(repo, ['--prefix', 'PROG-2']).out);
  const fencePath = path.join(repo.root, '.task-locks', '.task-lock-acquire.json');
  const holder = { taskId: 'other', agentName: 'other-agent', files: [], acquiredAt: new Date().toISOString(), pid: process.pid };
  fs.writeFileSync(fencePath, JSON.stringify(holder), 'utf8');

  // Stays busy past the wait: nothing released, explicit message, lock and plan untouched.
  const started = Date.now();
  const busy = run(repo, ['--prefix', 'PROG-2', '--apply', '--confirm', hash], { fenceWaitMs: 400 });
  assert.strictEqual(busy.code, 1);
  assert(Date.now() - started >= 350, 'apply waited for the fence before giving up');
  assert(/0 of 1 reservations released/.test(busy.err), busy.err);
  assert(/rerun later/.test(busy.err), busy.err);
  assert(fs.existsSync(lockPath(repo, 'PROG-2-9300')), 'nothing released while the fence is busy');
  const auditDir = path.join(repo.root, '.task-locks', 'release-audit');
  assert(fs.readdirSync(auditDir).some((name) => /ABORTED_FENCE_BUSY/.test(fs.readFileSync(path.join(auditDir, name), 'utf8'))), 'audit snapshot records the aborted attempt');

  // Freed during the wait: apply succeeds with the same plan hash and approval rules.
  const freer = cp.spawn(process.execPath, ['-e', 'setTimeout(()=>{try{require("fs").unlinkSync(process.argv[1])}catch{}},500)', fencePath], { stdio: 'ignore' });
  const ok = run(repo, ['--prefix', 'PROG-2', '--apply', '--confirm', hash], { fenceWaitMs: 8000 });
  freer.kill();
  assert.strictEqual(ok.code, 0, ok.err);
  assert(!fs.existsSync(lockPath(repo, 'PROG-2-9300')), 'released once the fence became free');

  // The wrong confirm hash is still refused before any waiting.
  writeLock(repo, 'PROG-2-9301');
  const refusedFast = Date.now();
  const wrong = run(repo, ['--prefix', 'PROG-2', '--apply', '--confirm', 'deadbeef'], { fenceWaitMs: 8000 });
  assert.notStrictEqual(wrong.code, 0);
  assert(Date.now() - refusedFast < 3000, 'plan check does not depend on the fence');
}

for (const dir of cleanups) fs.rmSync(dir, { recursive: true, force: true });
console.log('task-lock release-reservations tests passed');
