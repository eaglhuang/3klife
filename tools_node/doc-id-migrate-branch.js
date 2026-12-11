#!/usr/bin/env node
'use strict';

/**
 * doc-id-migrate-branch.js (PROG-2-11156)
 *
 * Moves the doc_ids a branch added to the legacy shards into per-entry files and
 * restores the legacy shards and stub to the merge base, so the branch stops
 * conflicting on the registry. Stops without writing when the branch also
 * changed or removed existing entries, or when a new id is already taken.
 *
 * Usage: node tools_node/doc-id-migrate-branch.js [--base <ref>] [--write]
 *   Dry-run by default. Default base: doc-id-allocation-policy.json "baseRef".
 *   Run it before merging the base branch (or after resolving that merge so the
 *   shards hold both sides). The markdown report is not touched.
 */

const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const POLICY = require('./lib/doc-id-allocation-policy.json');
const entryStore = require('./lib/doc-id-entry-store');

const STUB_PATH = 'docs/doc-id-registry.json';
const SHARD_FILE_RE = /^registry-[a-z0-9-]+\.json$/i;

function git(root, args, options = {}) {
  const result = cp.spawnSync('git', ['-c', 'core.quotepath=off', ...args], {
    cwd: root, maxBuffer: 512 * 1024 * 1024, windowsHide: true, encoding: options.encoding === undefined ? 'utf8' : options.encoding,
  });
  if (result.status !== 0) return null;
  return result.stdout;
}

function lines(text) {
  return String(text || '').split('\n').map((line) => line.trim()).filter(Boolean);
}

/** Full legacy shard records from the working tree (ref = null) or a git ref. */
function readLegacyRecords(root, ref, policy) {
  const shardDir = policy.shardDir;
  let files;
  if (ref) {
    files = lines(git(root, ['ls-tree', '--name-only', ref, '--', `${shardDir}/`]));
  } else {
    const absDir = path.join(root, shardDir);
    files = fs.existsSync(absDir) ? fs.readdirSync(absDir).map((name) => `${shardDir}/${name}`) : [];
  }
  const records = [];
  for (const file of files.filter((name) => SHARD_FILE_RE.test(path.posix.basename(name))).sort()) {
    const text = ref ? git(root, ['show', `${ref}:${file}`]) : fs.readFileSync(path.join(root, file), 'utf8');
    if (text === null) throw new Error(`Cannot read ${file} at ${ref}`);
    const raw = JSON.parse(text);
    records.push(...(Array.isArray(raw) ? raw : raw.entries || []));
  }
  return records;
}

function recordKey(record) {
  return JSON.stringify([record.path, record.title, record.category, record.subtype || '']);
}

function planMigration(root, options = {}) {
  const policy = options.policy || POLICY;
  const baseRef = options.base || policy.baseRef;
  const mergeBase = String(git(root, ['merge-base', 'HEAD', baseRef]) || '').trim();
  if (!mergeBase) throw new Error(`Cannot find the merge base of HEAD and ${baseRef}.`);

  const before = new Map(readLegacyRecords(root, mergeBase, policy).map((record) => [record.id, record]));
  const after = new Map();
  const problems = [];
  for (const record of readLegacyRecords(root, null, policy)) {
    const seen = after.get(record.id);
    if (seen && recordKey(seen) !== recordKey(record)) problems.push(`${record.id} appears twice in the shards (${seen.path} and ${record.path}).`);
    after.set(record.id, record);
  }

  for (const [id, record] of before) {
    if (!after.has(id)) problems.push(`${id} (${record.path}) was removed by this branch.`);
    else if (recordKey(after.get(id)) !== recordKey(record)) problems.push(`${id} (${record.path}) was changed by this branch.`);
  }

  // What the base ref already holds for the ids this branch added.
  const landed = new Map([
    ...readLegacyRecords(root, baseRef, policy),
    ...(entryStore.readEntriesAtRef(root, baseRef, policy.entryDir) || []),
  ].map((record) => [record.id, record]));
  const local = new Map(entryStore.readEntries(root, policy.entryDir).map((record) => [record.id, record]));

  const add = [];
  const alreadyOnBase = [];
  for (const [id, record] of after) {
    if (before.has(id)) continue;
    const taken = landed.get(id) || local.get(id);
    if (taken && taken.path !== record.path) {
      problems.push(`${id} is taken by ${taken.path}; this branch uses it for ${record.path}. Renumber it first (--renumber).`);
    } else if (landed.has(id)) {
      alreadyOnBase.push(id);
    } else {
      add.push(record);
    }
  }

  const registryPaths = [`${policy.shardDir}/`, STUB_PATH];
  const restore = [...new Set([
    ...lines(git(root, ['diff', '--name-only', '--no-renames', mergeBase, '--', ...registryPaths])),
    ...lines(git(root, ['ls-files', '--others', '--exclude-standard', '--', ...registryPaths])),
  ])].sort();

  return { baseRef, mergeBase, add, alreadyOnBase, restore, problems };
}

function applyMigration(root, plan, policy = POLICY) {
  for (const record of plan.add) entryStore.writeEntry(root, record, policy.entryDir);
  for (const file of plan.restore) {
    const target = path.join(root, file);
    const original = git(root, ['show', `${plan.mergeBase}:${file}`], { encoding: null });
    if (original === null) {
      fs.rmSync(target, { force: true });
    } else {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, original);
    }
  }
}

function migrateBranch(root, options = {}) {
  const plan = planMigration(root, options);
  const nothingToMove = !plan.add.length && !plan.alreadyOnBase.length;
  const written = Boolean(options.write) && !plan.problems.length && !nothingToMove;
  if (written) applyMigration(root, plan, options.policy || POLICY);
  return { ...plan, ok: !plan.problems.length, nothingToMove, written };
}

function main(argv) {
  const baseIndex = argv.indexOf('--base');
  const root = path.resolve(__dirname, '..');
  const report = migrateBranch(root, {
    base: baseIndex >= 0 ? argv[baseIndex + 1] : undefined,
    write: argv.includes('--write'),
  });

  console.log(`Base: ${report.baseRef} (merge base ${report.mergeBase.slice(0, 12)})`);
  if (!report.ok) {
    console.error('Stopped, nothing was written. Handle these by hand:');
    report.problems.forEach((problem) => console.error(`  ${problem}`));
    process.exitCode = 1;
    return;
  }
  if (report.nothingToMove) {
    console.log('No new legacy entries on this branch; nothing to do.');
    return;
  }
  report.add.forEach((record) => console.log(`  entry file: ${entryStore.entryRelPath(record.id)} (${record.path})`));
  report.alreadyOnBase.forEach((id) => console.log(`  already on base: ${id}`));
  report.restore.forEach((file) => console.log(`  restore to merge base: ${file}`));
  console.log(report.written ? 'Written. Review with git status, then commit.' : 'Dry run. Add --write to apply.');
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { planMigration, migrateBranch };
