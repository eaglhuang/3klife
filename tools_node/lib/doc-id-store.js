/**
 * doc-id-store.js — doc-id registry 的配號與寫入
 * （自 tools_node/doc-id-registry.js 抽出）
 *
 * PROG-2-11156：舊分片已有的 id 留在舊分片；其餘一筆一檔寫到
 * docs/doc-id-registry-entries/（見 doc-id-entry-store.js）。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const registryStore = require('./doc-id-registry-loader');
const allocationGuard = require('./doc-id-allocation-guard');
const entryStore = require('./doc-id-entry-store');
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
    // Never renumber from scratch because two sources disagree.
    if (error.code === entryStore.SOURCE_CONFLICT_CODE) throw error;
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

function readLegacyRegistry() {
  if (!fs.existsSync(REGISTRY_JSON)) return null;
  try {
    return registryStore.loadLegacyDocIdRegistryRaw().registry;
  } catch (error) {
    console.warn(`⚠️  Legacy doc-id shards unreadable, rewriting them: ${error.message}`);
    return null;
  }
}

/**
 * Bring the per-entry files in line with `registry` and return the part that
 * belongs to the legacy shards, plus whether that part differs from disk.
 */
function syncEntryFiles(registry) {
  if (!fs.existsSync(REGISTRY_JSON)) return { legacyRegistry: registry, legacyChanged: true };

  const current = readLegacyRegistry();
  const overlayIds = new Set(entryStore.readEntries(ROOT).map((record) => record.id));
  const legacyRegistry = {};
  for (const [id, entry] of Object.entries(registry)) {
    const isLegacy = current ? Boolean(current[id]) : !overlayIds.has(id);
    if (isLegacy) {
      legacyRegistry[id] = entry;
    } else if (entryStore.writeEntry(ROOT, { id, ...entry })) {
      console.log(`✅ Written: ${entryStore.entryRelPath(id)}`);
    }
  }
  for (const id of overlayIds) {
    if (!registry[id]) entryStore.removeEntry(ROOT, id);
  }

  const snapshot = (map) => JSON.stringify(registryStore.registryToEntries(map));
  return { legacyRegistry, legacyChanged: !current || snapshot(current) !== snapshot(legacyRegistry) };
}

function writeRegistry(registry, options = {}) {
  const generatedDate = options.generatedDate || new Date().toISOString().split('T')[0];
  const { legacyRegistry, legacyChanged } = syncEntryFiles(registry);
  // --assign / --renumber (writeMd: false) leave the shards and stub alone unless
  // a legacy record changed; rebuild and reshard always rewrite them.
  if (legacyChanged || options.writeMd !== false) {
    writeRegistryJsonSharded(legacyRegistry, generatedDate);
  }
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
