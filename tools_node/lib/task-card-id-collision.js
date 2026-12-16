'use strict';

/**
 * Report-only guard for hand-filled card ids.
 *
 * A card file ADDED by the change (git diff --diff-filter=A against the base)
 * is checked against:
 *   1. base-ref: another card file with the same id already on the base ref;
 *   2. open-pr: another open pull request that also adds a card with that id
 *      (best effort; skipped when the PR list is unavailable).
 * Cards that already exist on the base are never examined, so old cards and
 * edits to them are not blocked. Scan roots and the id shape are data (policy
 * file), not control flow.
 */

const cp = require('child_process');
const path = require('path');
const policy = require('./task-card-id-collision-policy.json');

function git(root, args) {
  const result = cp.spawnSync('git', ['-c', 'core.quotepath=off', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${(result.stderr || '').trim()}`);
  return result.stdout;
}

function cardIdOf(file) {
  const base = path.posix.basename(file.replace(/\\/g, '/'));
  const stem = policy.cardFileSuffixes.reduce((name, suffix) => (name.endsWith(suffix) ? name.slice(0, -suffix.length) : name), base);
  return new RegExp(policy.cardIdPattern).test(stem) ? stem : '';
}

function inScanRoot(file) {
  return policy.scanRoots.some((dir) => file.startsWith(`${dir}/`));
}

function addedCards(root, baseRef) {
  const out = git(root, ['diff', '--name-only', '--diff-filter=A', `${baseRef}...HEAD`, '--', ...policy.scanRoots]);
  return out.split('\n').filter(Boolean).filter(inScanRoot).map((file) => ({ file, id: cardIdOf(file) })).filter((card) => card.id);
}

function baseCardIndex(root, baseRef) {
  const index = new Map();
  for (const file of git(root, ['ls-tree', '-r', '--name-only', baseRef, '--', ...policy.scanRoots]).split('\n').filter(Boolean)) {
    const id = cardIdOf(file);
    if (!id) continue;
    if (!index.has(id)) index.set(id, []);
    index.get(id).push(file);
  }
  return index;
}

function findNewCardIdCollisions(root, baseRef, options = {}) {
  const added = addedCards(root, baseRef);
  const base = baseCardIndex(root, baseRef);
  const findings = [];
  const warnings = [];
  let otherPrs = null;
  if (added.length > 0) {
    if (typeof options.listOpenPrCards !== 'function') {
      warnings.push('cross-PR collision check NOT RUN (未檢查): open PR lookup disabled; only the base ref was compared');
    } else {
      try {
        otherPrs = options.listOpenPrCards();
      } catch (error) {
        warnings.push(`cross-PR collision check NOT RUN (未檢查): open PR lookup failed (${error.message}); only the base ref was compared`);
      }
    }
  }
  for (const card of added) {
    for (const file of base.get(card.id) || []) {
      findings.push({ id: card.id, file: card.file, kind: 'base-ref', other: file });
    }
    for (const pr of otherPrs || []) {
      if ((pr.cardFiles || []).some((file) => cardIdOf(file) === card.id && file !== card.file) || (pr.cardIds || []).includes(card.id)) {
        findings.push({ id: card.id, file: card.file, kind: 'open-pr', other: `#${pr.number}` });
      }
    }
  }
  return { added: added.length, findings, warnings, crossPrChecked: otherPrs !== null };
}

module.exports = { findNewCardIdCollisions, cardIdOf, addedCards };
