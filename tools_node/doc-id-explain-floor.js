#!/usr/bin/env node
'use strict';

/**
 * doc-id-explain-floor.js (PROG-2-11026)
 *
 * Dry-run explanation of the doc_id allocation floor: prints each source's
 * per-prefix max id and the final floor/next id. Never writes the reservation
 * ledger or any registry file.
 *
 * Usage: node tools_node/doc-id-explain-floor.js [--json] [--no-fetch] [--no-open-prs]
 */

const path = require('path');
const guard = require('./lib/doc-id-allocation-guard');
const worktreeFloor = require('./lib/doc-id-worktree-floor');

function maxOf(ids) {
  return worktreeFloor.maxByPrefix(ids, guard.floorHelpers());
}

function explainFloor(root, policy = guard.DEFAULT_POLICY, options = {}) {
  const helpers = guard.floorHelpers();
  const now = options.now || Date.now();
  const sources = [];
  const warnings = [];

  let local = [];
  try { local = guard.readShardEntries(root, null, policy); } catch (error) { warnings.push(`cannot read local registry: ${error.message}`); }
  sources.push({ kind: 'local-registry', label: path.resolve(root), maxByPrefix: maxOf(local.map((e) => e.id)) });

  const baseRef = guard.resolveBaseRef(root, policy, { baseRef: options.baseRef, skipFetch: options.skipFetch });
  const baseEntries = baseRef ? guard.readShardEntries(root, baseRef, policy) || [] : [];
  if (!baseRef) warnings.push('base ref unavailable; base registry source is empty.');
  sources.push({ kind: 'base-ref', label: baseRef || '(unresolved)', maxByPrefix: maxOf(baseEntries.map((e) => e.id)) });

  // Read-only ledger view: prune in memory, never write back.
  const ledgerPath = guard.reservationLedgerPath(root, policy);
  const baseIds = new Set(baseEntries.map((e) => e.id));
  const reservations = ledgerPath ? guard.pruneReservations(guard.readLedger(ledgerPath), baseIds, now) : [];
  sources.push({ kind: 'reservation-ledger', label: ledgerPath || '(none)', maxByPrefix: maxOf(reservations.map((e) => e.id)) });

  const extra = worktreeFloor.collectExtraFloor(root, policy, helpers, { ...options, noCache: true, warn: false });
  for (const source of extra.sources) sources.push({ kind: source.kind, label: source.label, maxByPrefix: source.maxByPrefix });
  warnings.push(...extra.warnings);

  const floor = {};
  for (const source of sources) {
    for (const [prefix, max] of Object.entries(source.maxByPrefix)) floor[prefix] = Math.max(floor[prefix] || 0, max);
  }
  const next = {};
  for (const [prefix, max] of Object.entries(floor)) next[prefix] = guard.formatDocId(prefix, max + 1);
  return { sources, floor, next, warnings };
}

function render(report) {
  const lines = [];
  for (const source of report.sources) {
    const body = Object.keys(source.maxByPrefix).sort().map((p) => `${p}=${source.maxByPrefix[p]}`).join(' ') || '(none)';
    lines.push(`[${source.kind}] ${source.label}: ${body}`);
  }
  lines.push('');
  lines.push('Final floor (max per prefix) -> next free id:');
  for (const prefix of Object.keys(report.floor).sort()) lines.push(`  ${prefix}: ${report.floor[prefix]} -> ${report.next[prefix]}`);
  for (const warning of report.warnings) lines.push(`WARN ${warning}`);
  return lines.join('\n');
}

function main(argv) {
  const root = path.resolve(__dirname, '..');
  const report = explainFloor(root, guard.DEFAULT_POLICY, {
    skipFetch: argv.includes('--no-fetch'),
    skipOpenPrs: argv.includes('--no-open-prs'),
  });
  console.log(argv.includes('--json') ? JSON.stringify(report, null, 2) : render(report));
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { explainFloor, render };
