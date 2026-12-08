/**
 * doc-id-store.js — doc-id registry 的配號與寫入
 * （自 tools_node/doc-id-registry.js 抽出，行為不變）
 */
'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const registryStore = require('./doc-id-registry-loader');
const allocationGuard = require('./doc-id-allocation-guard');
const {
  ROOT,
  CAT_PREFIX,
  parseDocIdMeta,
  writeTextAtomicSync,
} = require('./doc-id-classify');
const { writeRegistryMarkdown } = require('./doc-id-markdown-report');

const REGISTRY_JSON = registryStore.REGISTRY_JSON;
const REGISTRY_SHARD_DIR = registryStore.SHARD_DIR;

function loadExistingRegistrySafely() {
  if (!fs.existsSync(REGISTRY_JSON)) {
    return { registry: {} };
  }

  try {
    return registryStore.loadDocIdRegistryRaw();
  } catch (error) {
    console.warn(`⚠️  Failed to load existing doc-id registry, fallback to fresh numbering: ${error.message}`);
    return { registry: {} };
  }
}

function initializeNextNumbers(existingRegistry, reservedIds) {
  const nextNumbers = {};

  function consume(docId) {
    const parsed = parseDocIdMeta(docId);
    if (!parsed) return;
    nextNumbers[parsed.prefix] = Math.max(nextNumbers[parsed.prefix] || 1, parsed.number + 1);
  }

  Object.keys(existingRegistry || {}).forEach(consume);
  Array.from(reservedIds || []).forEach(consume);

  return nextNumbers;
}

function allocateNextDocId(nextNumbers, category, subtype) {
  const prefix = category === 'server'
    ? `${CAT_PREFIX[category]}_${subtype || 'other'}`
    : CAT_PREFIX[category];
  const nextNumber = nextNumbers[prefix] || 1;
  if (nextNumber > 9999) {
    throw new Error(
      `\u26d4  doc_id namespace exhausted for prefix '${prefix}' (next=${nextNumber}, max=9999).\n` +
      '   Root cause: generated/local/artifact paths are being scanned as permanent docs.\n' +
      '   Fix: check SCAN_SKIP_DIR_NAMES / SCAN_SKIP_SUBTREES in doc-id-registry.js.'
    );
  }
  nextNumbers[prefix] = nextNumber + 1;
  return `${prefix}_${String(nextNumber).padStart(4, '0')}`;
}

function previewAssignment(registry, relPath, classified) {
  for (const [id, entry] of Object.entries(registry || {})) {
    if (entry.path === relPath) {
      return { id, reason: 'already-registered' };
    }
  }

  const prefix = classified.category === 'server'
    ? `${CAT_PREFIX[classified.category]}_${classified.subtype || 'other'}`
    : CAT_PREFIX[classified.category];

  const numbers = Object.keys(registry || {})
    .map((docId) => parseDocIdMeta(docId))
    .filter((parsed) => parsed && parsed.prefix === prefix)
    .map((parsed) => parsed.number);

  const nextNumber = numbers.length ? Math.max(...numbers) + 1 : 1;
  return {
    id: `${prefix}_${String(nextNumber).padStart(4, '0')}`,
    reason: 'predicted-next',
  };
}

function writeRegistryJsonSharded(registry, generatedDate) {
  const sourcePayload = registryStore.buildRegistrySourcePayload(registry, generatedDate);
  writeTextAtomicSync(REGISTRY_JSON, JSON.stringify(sourcePayload, null, 2));

  cp.execFileSync(
    process.execPath,
    [path.join(ROOT, 'tools_node', 'shard-manager.js'), 'shard', path.relative(ROOT, REGISTRY_SHARD_DIR)],
    {
      cwd: ROOT,
      stdio: 'inherit',
    }
  );

  console.log('✅ Written: docs/doc-id-registry.json (sharded index stub)');
  return sourcePayload;
}

function writeRegistry(registry, options = {}) {
  const generatedDate = options.generatedDate || new Date().toISOString().split('T')[0];
  writeRegistryJsonSharded(registry, generatedDate);
  if (options.writeMd !== false) {
    writeRegistryMarkdown(registry, generatedDate);
  }
}

/**
 * Adds base-ref and reserved ids as placeholders so the adapter's
 * "max + 1" allocation stays above ids taken on other branches/worktrees.
 * Placeholders carry an empty path, so they never match a real document.
 */
function registryWithAllocationFloor(registry, extraIds = []) {
  const floor = allocationGuard.computeAllocationFloor(ROOT);
  const allocationRegistry = { ...registry };
  for (const id of [...floor.ids, ...extraIds]) {
    if (!allocationRegistry[id]) {
      allocationRegistry[id] = { path: '', title: '', category: '' };
    }
  }
  if (!floor.baseRef) {
    console.warn('⚠️  Base ref unavailable; allocating from local registry and reservations only. Run --check-collisions before opening a PR.');
  }
  return { allocationRegistry, floor };
}

function injectDocId(fullPath, docId, dryRun) {
  const content = fs.readFileSync(fullPath, 'utf8');

  const hasFrontmatter = content.startsWith('---\n') || content.startsWith('---\r\n');
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  let nextContent;

  if (/<!--\s*doc_id:\s*\S+\s*-->/.test(content)) {
    const current = content.match(/<!--\s*doc_id:\s*(\S+)\s*-->/);
    if (current && current[1] === docId) {
      return 'kept (HTML comment already matches)';
    }
    nextContent = content.replace(/<!--\s*doc_id:\s*\S+\s*-->/, `<!-- doc_id: ${docId} -->`);
  } else if (hasFrontmatter) {
    const lines = content.split(eol);
    const frontmatterEndIndex = lines.findIndex((line, index) => index > 0 && line.trim() === '---');
    let replaced = false;

    for (let index = 1; index < (frontmatterEndIndex === -1 ? lines.length : frontmatterEndIndex); index += 1) {
      if (/^doc_id:\s*/.test(lines[index])) {
        if (lines[index].trim() === `doc_id: ${docId}`) {
          return 'kept (YAML already matches)';
        }
        lines[index] = `doc_id: ${docId}`;
        replaced = true;
        break;
      }
    }

    if (!replaced) {
      lines.splice(1, 0, `doc_id: ${docId}`);
    }
    nextContent = lines.join(eol);
  } else if (/\bdoc_id:\s*\S/m.test(content)) {
    const current = content.match(/\bdoc_id:\s*(\S+)/m);
    if (current && current[1] === docId) {
      return 'kept (doc_id already matches)';
    }
    nextContent = content.replace(/\bdoc_id:\s*\S+/m, `doc_id: ${docId}`);
  } else {
    nextContent = `<!-- doc_id: ${docId} -->\n${content}`;
  }

  if (!dryRun) {
    writeTextAtomicSync(fullPath, nextContent);
    return `injected (${hasFrontmatter ? 'YAML' : 'HTML comment'})`;
  }

  return `would inject (${hasFrontmatter ? 'YAML' : 'HTML comment'})`;
}

module.exports = {
  loadExistingRegistrySafely,
  initializeNextNumbers,
  allocateNextDocId,
  previewAssignment,
  writeRegistry,
  registryWithAllocationFloor,
  injectDocId,
};
