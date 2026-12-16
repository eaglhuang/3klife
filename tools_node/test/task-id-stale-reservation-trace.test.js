#!/usr/bin/env node
'use strict';

process.env.TASK_ID_REMOTE_CHECK = '0';
delete process.env.TASK_LOCK_TRACE_JSONL;

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { reserveTaskId } = require('../lib/task-id-guard');

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'stale-reservation-trace-')));
const lockDir = path.join(root, '.task-locks');
fs.mkdirSync(lockDir, { recursive: true });
fs.mkdirSync(path.join(root, 'docs', 'agent-briefs', 'tasks'), { recursive: true });
const id = 'PROG-9-0042';
const old = new Date(Date.now() - 400 * 3600 * 1000).toISOString();
fs.writeFileSync(path.join(lockDir, `${id}.lock.json`), JSON.stringify({
  taskId: id, agentName: 'old-owner', lockedAt: old, files: [], reservationOnly: true, reservationPrefix: 'PROG-9',
}), 'utf8');

reserveTaskId(root, id, 'new-owner', { prefix: 'PROG-9', quiet: true });

const lock = JSON.parse(fs.readFileSync(path.join(lockDir, `${id}.lock.json`), 'utf8'));
assert.equal(lock.agentName, 'new-owner', 'the expired reservation was replaced');

const tracePath = path.join(lockDir, 'task-lock-trace.jsonl');
assert.ok(fs.existsSync(tracePath), 'the silent deletion must leave a trace');
const events = fs.readFileSync(tracePath, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
const event = events.find((entry) => entry.command === 'expire-reservation');
assert.ok(event, 'expire-reservation event recorded');
assert.equal(event.taskId, id);
assert.equal(event.agentName, 'old-owner');
assert.equal(event.lockedAt, old);
assert.equal(event.reassignedTo, 'new-owner');
assert.equal(event.reason, 'stale-reservation-reused');

try {
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
} catch {
  // temp dir only
}
console.log('task-id stale reservation trace test passed');
