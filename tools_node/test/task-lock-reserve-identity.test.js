#!/usr/bin/env node
'use strict';

const assert = require('assert');
const { main } = require('../task-lock');

function fakeAdapter(sourceKey) {
    const calls = [];
    return {
        calls,
        getDefaultAgentName: () => 'codex-gpt-5.4-mini',
        getDefaultAgentSource: () => 'test',
        getDefaultAgentSourceKey: () => sourceKey,
        reserve: (id, agent) => { calls.push([id, agent]); return { taskId: id, agentName: agent }; },
    };
}

function quiet(fn) {
    const log = console.log;
    const err = console.error;
    console.log = () => {};
    console.error = () => {};
    try { return fn(); } finally { console.log = log; console.error = err; }
}

// ambient default (Codex originator) must be refused
let a = fakeAdapter('originator');
assert.strictEqual(quiet(() => main(['reserve', 'PROG-2'], a)), 1);
assert.strictEqual(a.calls.length, 0);

// git-config default is also ambient
a = fakeAdapter('git-config');
assert.strictEqual(quiet(() => main(['reserve', 'PROG-2'], a)), 1);
assert.strictEqual(a.calls.length, 0);

// explicit agent name always works
a = fakeAdapter('originator');
assert.strictEqual(quiet(() => main(['reserve', 'PROG-2', 'ClaudeCode_x'], a)), 0);
assert.deepStrictEqual(a.calls, [['PROG-2', 'ClaudeCode_x']]);

// AGENT_IDENTITY env is a deliberate choice
a = fakeAdapter('env');
assert.strictEqual(quiet(() => main(['reserve', 'PROG-2'], a)), 0);
assert.strictEqual(a.calls.length, 1);

console.log('task-lock reserve identity tests passed');
