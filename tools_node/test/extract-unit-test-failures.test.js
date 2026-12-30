#!/usr/bin/env node
'use strict';

const { parseFailures, formatReport } = require('../extract-unit-test-failures');

function assert(c, m) { if (!c) throw new Error(m); }

const sample = [
  '  📦 SuiteA',
  '    ✅ ok case (1ms)',
  '    ❌ broken case (5ms)',
  '       └─ expected 1 to equal 2',
  '  📦 SuiteB',
  '    ❌ other (2ms)',
  '       └─ boom',
  '  🔴  FAILED: 2 failed / 10 passed / 0 skipped',
].join('\n');

const parsed = parseFailures(sample);
assert(parsed.failures.length === 2, 'two failures');
assert(parsed.failures[0].suite === 'SuiteA' && parsed.failures[0].name === 'broken case', 'first failure');
assert(parsed.failures[0].error === 'expected 1 to equal 2', 'first error');
assert(parsed.failures[1].suite === 'SuiteB', 'second suite');
assert(parsed.summary.includes('FAILED: 2'), 'summary');

assert(formatReport('  🟢  ALL PASS: 3 passed, 0 skipped', 5).text.includes('ALL PASS'), 'pass text');

const crash = formatReport(['a', 'b', 'c', 'd'].join('\n'), 2);
assert(crash.failures.length === 0 && crash.text.includes('c\nd') && !crash.text.includes('\na\n'), 'crash tail');

console.log('extract-unit-test-failures: all assertions passed');
