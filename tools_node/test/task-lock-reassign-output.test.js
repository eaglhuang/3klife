#!/usr/bin/env node
'use strict';

// PROG-2-11025: reserve collision-reassign must be machine-readable, and
// --no-reassign must fail without creating a lock file.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const SELF = __filename;

if (process.argv[2] === '--child') {
  const root = process.argv[3];
  const { main } = require('../task-lock');
  const { createLockAdapter } = require('../adapters/atm-3klife/lock-adapter');
  const { createLockAdapterConfig } = require('../adapters/atm-3klife/lock-adapter-config');
  const adapter = createLockAdapter(createLockAdapterConfig({
    projectRoot: root,
    lockDir: path.join(root, '.task-locks'),
    taskCardDir: path.join(root, 'docs', 'agent-briefs', 'tasks'),
  }));
  process.exit(main(process.argv.slice(4), adapter));
}

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'task-lock-reassign-'));
fs.mkdirSync(path.join(tempRoot, 'docs', 'agent-briefs', 'tasks'), { recursive: true });
const lockDir = path.join(tempRoot, '.task-locks');
const env = {
  ...process.env,
  TASK_ID_REMOTE_CHECK: '0',
  TASK_LOCK_TRACE_JSONL: path.join(tempRoot, 'trace.jsonl'),
  AGENT_IDENTITY: 'reassign-test-env',
};

function runCli(args) {
  const result = spawnSync(process.execPath, [SELF, '--child', tempRoot, ...args], { encoding: 'utf8', env });
  return parse(result.status, result.stdout, result.stderr);
}

function runCliAsync(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SELF, '--child', tempRoot, ...args], { env });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => resolve(parse(code, out, err)));
  });
}

function parse(status, stdout, stderr) {
  const start = stdout.indexOf('{');
  let json = null;
  if (start >= 0) {
    json = JSON.parse(stdout.slice(start));
  }
  const reassignLines = stderr.split(/\r?\n/).filter((line) => line.startsWith('TASK_ID_REASSIGNED'));
  return { status, stdout, stderr, json, reassignLines };
}

function lockFiles() {
  return fs.existsSync(lockDir) ? fs.readdirSync(lockDir).filter((f) => f.endsWith('.lock.json')).sort() : [];
}

async function main() {
  // 1. free id => not reassigned
  let r = runCli(['reserve', 'ZZ-9-0010', 'agent-a']);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.json.reassigned, false);
  assert.strictEqual(r.json.requestedId, 'ZZ-9-0010');
  assert.strictEqual(r.json.assignedId, 'ZZ-9-0010');
  assert.strictEqual(r.json.reason, 'NONE');
  assert.strictEqual(r.reassignLines.length, 0);

  // 2. occupied => reassigned, one stderr line, exit 0
  r = runCli(['reserve', 'ZZ-9-0010', 'agent-b']);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.json.reassigned, true);
  assert.strictEqual(r.json.requestedId, 'ZZ-9-0010');
  assert.notStrictEqual(r.json.assignedId, 'ZZ-9-0010');
  assert.strictEqual(r.json.reason, 'ID_OCCUPIED');
  assert.ok(r.json.detail, 'detail should carry the collision text');
  assert.strictEqual(r.json.collision, r.json.detail, 'legacy collision field kept');
  assert.strictEqual(r.json.taskId, r.json.assignedId, 'legacy taskId field kept');
  assert.strictEqual(r.reassignLines.length, 1);
  assert.strictEqual(r.reassignLines[0], `TASK_ID_REASSIGNED requested=ZZ-9-0010 assigned=${r.json.assignedId} reason=ID_OCCUPIED`);
  const reassignedId = r.json.assignedId;

  // trace records the reassignment
  const trace = fs.readFileSync(env.TASK_LOCK_TRACE_JSONL, 'utf8');
  assert.ok(trace.includes('reserve-reassign') && trace.includes(reassignedId), 'trace should record reassign');

  // 3. occupied + --no-reassign => exit 1, TASK_ID_COLLISION, no new lock file
  const before = lockFiles();
  r = runCli(['reserve', 'ZZ-9-0010', 'agent-c', '--no-reassign']);
  assert.strictEqual(r.status, 1);
  assert.ok(r.stderr.includes('TASK_ID_COLLISION'), r.stderr);
  assert.ok(r.stderr.includes('ZZ-9-0010'));
  assert.deepStrictEqual(lockFiles(), before);
  assert.strictEqual(r.json, null);

  // --no-reassign with a free id still works
  r = runCli(['reserve', 'ZZ-9-0500', 'agent-c', '--no-reassign']);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.json.reassigned, false);
  assert.strictEqual(r.json.assignedId, 'ZZ-9-0500');

  // 4. --strict-exit => 3 on reassign, 0 when not reassigned
  r = runCli(['reserve', 'ZZ-9-0010', 'agent-d', '--strict-exit']);
  assert.strictEqual(r.status, 3);
  assert.strictEqual(r.json.reassigned, true);
  assert.strictEqual(r.reassignLines.length, 1);
  r = runCli(['reserve', 'ZZ-9-0600', 'agent-d', '--strict-exit']);
  assert.strictEqual(r.status, 0);

  // 5. prefix-only => never reassigned
  r = runCli(['reserve', 'ZZ-9', 'agent-e']);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.json.reassigned, false);
  assert.strictEqual(r.json.requestedId, 'ZZ-9');
  assert.ok(/^ZZ-9-\d{4,}$/.test(r.json.assignedId));
  assert.strictEqual(r.reassignLines.length, 0);

  // 6. two concurrent reserves of the same fresh id => distinct ids, one warned
  // The id fence is fail-fast by design: the loser of the fence race gets
  // TASK_ID_RESERVATION_BUSY and must retry, exactly as a real agent would.
  const reserveWithBusyRetry = async (agent) => {
    let result = await runCliAsync(['reserve', 'ZZ-9-0900', agent]);
    for (let attempt = 0; attempt < 5 && result.status !== 0 && /reservation busy/.test(result.stderr); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      result = await runCliAsync(['reserve', 'ZZ-9-0900', agent]);
    }
    return result;
  };
  const [x, y] = await Promise.all([reserveWithBusyRetry('agent-x'), reserveWithBusyRetry('agent-y')]);
  assert.strictEqual(x.status, 0, x.stderr);
  assert.strictEqual(y.status, 0, y.stderr);
  assert.notStrictEqual(x.json.assignedId, y.json.assignedId);
  const reassigned = [x, y].filter((item) => item.json.reassigned);
  assert.strictEqual(reassigned.length, 1);
  assert.strictEqual(reassigned[0].reassignLines.length, 1);
  assert.strictEqual([x, y].filter((item) => !item.json.reassigned)[0].reassignLines.length, 0);

  // 7. ambient (non-env) identity without explicit agent is still refused
  const ambient = spawnSync(process.execPath, [SELF, '--child', tempRoot, 'reserve', 'ZZ-9-0700'], {
    encoding: 'utf8',
    env: { ...env, AGENT_IDENTITY: '', ATM_ACTOR_ID: '' },
  });
  assert.strictEqual(ambient.status, 1);

  // 8. retries exhausted => exit 1 with requestedId in the error
  const { main: lockMain } = require('../task-lock');
  const exhausted = Object.assign(new Error('task id reservation collision for "ZZ-9-0010": retries exhausted'), { code: 'TASK_ID_COLLISION' });
  const fake = {
    getDefaultAgentName: () => 'x',
    reserve: () => { throw exhausted; },
  };
  const origErr = console.error;
  let captured = '';
  console.error = (m) => { captured += `${m}\n`; };
  let status;
  try { status = lockMain(['reserve', 'ZZ-9-0010', 'agent-z'], fake); } finally { console.error = origErr; }
  assert.strictEqual(status, 1);
  assert.ok(captured.includes('TASK_ID_COLLISION') && captured.includes('requestedId=ZZ-9-0010'), captured);

  fs.rmSync(tempRoot, { recursive: true, force: true });
  console.log('task-lock reassign output tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
