#!/usr/bin/env node
'use strict';

/**
 * Usage: node tools_node/validate-task-card-id-collision.js [--base <ref>] [--pr <number>] [--strict] [--no-gh]
 *
 * Report-only by default: prints GitHub ::warning:: lines for a NEW card whose id
 * already exists on the base or is also added by another open PR, and exits 0.
 * --strict exits 1 on findings. Existing cards are never examined.
 */

const cp = require('child_process');
const path = require('path');
const { findNewCardIdCollisions, cardIdOf } = require('./lib/task-card-id-collision');
const { DEFAULT_POLICY } = require('./lib/task-id-remote-occupancy');

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const root = path.resolve(__dirname, '..');
const baseRef = value('--base', 'origin/master');
const selfPr = Number(value('--pr', process.env.PR_NUMBER || 0)) || 0;

function listOpenPrCards() {
  const candidates = [process.env.GH_PATH, ...(DEFAULT_POLICY.ghExecutableCandidates || ['gh'])].filter(Boolean);
  let result = null;
  for (const executable of candidates) {
    result = cp.spawnSync(executable, ['pr', 'list', '--state', 'open', '--limit', '300', '--json', 'number,files'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 120000, windowsHide: true });
    if (!(result.error && result.error.code === 'ENOENT')) break;
  }
  if (!result || result.status !== 0) throw new Error((result && (result.error ? result.error.message : (result.stderr || '').trim())) || 'gh failed');
  return JSON.parse(result.stdout)
    .filter((pr) => pr.number !== selfPr)
    .map((pr) => ({ number: pr.number, cardIds: (pr.files || []).map((file) => cardIdOf(file.path)).filter(Boolean) }));
}

const result = findNewCardIdCollisions(root, baseRef, { listOpenPrCards: flag('--no-gh') || process.env.TASK_ID_SKIP_GH === '1' ? null : listOpenPrCards });
for (const warning of result.warnings) console.log(`::warning::[card-id-collision] ${warning}`);
for (const finding of result.findings) {
  console.log(`::warning file=${finding.file}::[card-id-collision] new card id ${finding.id} is already used (${finding.kind}: ${finding.other}). Reserve a fresh id with task-lock reserve.`);
}
const crossPr = result.added === 0 ? 'n/a (no new cards)' : (result.crossPrChecked ? 'checked' : 'NOT CHECKED (未檢查)');
console.log(`[card-id-collision] new cards checked: ${result.added}, collisions: ${result.findings.length}, cross-PR: ${crossPr}${flag('--strict') ? ' (strict)' : ' (report-only)'}`);
process.exit(flag('--strict') && result.findings.length > 0 ? 1 : 0);
