/**
 * doc-id-registry.js — 文件代號 Registry 建構 / 驗證 / 新增指定文件
 *
 * Usage:
 *   node tools_node/doc-id-registry.js                    # 掃描、分類、輸出 registry
 *   node tools_node/doc-id-registry.js --verify           # 驗證 registry 完整性
 *   node tools_node/doc-id-registry.js --reshard-current  # 依現有 registry 安全重建 shards，不重掃 repo
 *   node tools_node/doc-id-registry.js --assign <path>    # 為新文件分配 doc_id
 *   node tools_node/doc-id-registry.js --renumber <path>  # 撞號時把該文件改配下一個空號
 *   node tools_node/doc-id-registry.js --check-collisions [--base <ref>]
 *                                                         # 檢查本變更是否與 base（預設 origin/master）撞號
 *
 * 取號規則（防多代理撞號）：
 *   下一號 = max(本地 registry, origin/master registry, 本機所有 worktree 的有效預約) + 1。
 *   --assign / --renumber 會先嘗試 fetch origin/master，並在 git common dir 記錄預約。
 *   規則參數見 tools_node/lib/doc-id-allocation-policy.json。
 *
 * 輸出:
 *   docs/doc-id-registry.json            — machine-readable index stub
 *   docs/doc-id-registry-shards/*.json   — machine-readable registry shards
 *   docs/doc-id-registry.md              — human-readable index table
 */
'use strict';

const fs = require('fs');
const path = require('path');

const registryStore = require('./lib/doc-id-registry-loader');
const registryQueue = require('./lib/doc-id-registry-queue');
const allocationGuard = require('./lib/doc-id-allocation-guard');
const { createDocumentIndexAdapter } = require('./adapters/atm-3klife/document-index-adapter');
const {
  CATEGORIES,
  CAT_LABEL,
  classify,
  parseCategoryToken,
  isInSkippedSubtree,
  scanAllMarkdown,
  parseDocIdMeta,
  readInjectedDocId,
  deriveEntryShape,
  readTitle,
} = require('./lib/doc-id-classify');
const { writeServerDocsReference } = require('./lib/doc-id-markdown-report');
const {
  loadExistingRegistrySafely,
  initializeNextNumbers,
  allocateNextDocId,
  previewAssignment,
  writeRegistry,
  registryWithAllocationFloor,
  injectDocId,
} = require('./lib/doc-id-store');

const ROOT = path.resolve(__dirname, '..');
const REGISTRY_JSON = registryStore.REGISTRY_JSON;

const documentIndexAdapter = createDocumentIndexAdapter({
  profilePath: path.join(ROOT, 'tools_node', 'adapters', 'atm-3klife', 'doc-index-profile.json'),
});

function buildRegistry() {
  const existingRegistryRaw = loadExistingRegistrySafely();
  const existingRegistry = existingRegistryRaw.registry || {};
  const existingIdsByPath = new Map(
    Object.entries(existingRegistry).map(([id, entry]) => [entry.path, id])
  );

  const candidates = [];
  const injectedIdGroups = new Map();
  const warnings = [];

  for (const fullPath of scanAllMarkdown()) {
    const relPath = path.relative(ROOT, fullPath).replace(/\\/g, '/');
    const classified = parseCategoryToken(classify(relPath));
    if (!classified.category) {
      continue;
    }

    const injectedDocId = readInjectedDocId(fullPath);
    const existingId = existingIdsByPath.get(relPath) || '';
    const injectedMeta = injectedDocId ? parseDocIdMeta(injectedDocId) : null;

    if (injectedDocId) {
      if (!injectedMeta) {
        warnings.push(`Ignored invalid injected doc_id ${injectedDocId} in ${relPath}`);
      } else {
        if (!injectedIdGroups.has(injectedDocId)) {
          injectedIdGroups.set(injectedDocId, []);
        }
        injectedIdGroups.get(injectedDocId).push({ relPath, existingId });
      }
    }

    candidates.push({
      fullPath,
      relPath,
      category: classified.category,
      subtype: classified.subtype,
      existingId,
      injectedDocId: injectedMeta ? injectedDocId : '',
      preservedId: '',
      title: readTitle(fullPath),
    });
  }

  const preferredInjectedOwnerById = new Map();
  for (const [docId, group] of injectedIdGroups.entries()) {
    const sortedGroup = [...group].sort((left, right) => left.relPath.localeCompare(right.relPath));
    const strongOwner = sortedGroup.find((candidate) => candidate.existingId === docId);
    preferredInjectedOwnerById.set(docId, (strongOwner || sortedGroup[0]).relPath);
  }

  const reservedIds = new Set();
  candidates.sort((left, right) => left.relPath.localeCompare(right.relPath));
  for (const candidate of candidates) {
    let preservedId = '';

    if (candidate.injectedDocId) {
      const preferredOwner = preferredInjectedOwnerById.get(candidate.injectedDocId);
      if (preferredOwner === candidate.relPath && !reservedIds.has(candidate.injectedDocId)) {
        preservedId = candidate.injectedDocId;
      } else if (preferredOwner && preferredOwner !== candidate.relPath) {
        warnings.push(`Duplicate injected doc_id ${candidate.injectedDocId} in ${candidate.relPath}; keeping ${preferredOwner} as owner.`);
      }
    }

    if (!preservedId && candidate.existingId && !reservedIds.has(candidate.existingId)) {
      preservedId = candidate.existingId;
    }

    candidate.preservedId = preservedId;
    if (preservedId) {
      reservedIds.add(preservedId);
    }
  }

  const nextNumbers = initializeNextNumbers(existingRegistry, reservedIds);
  const registry = {};

  for (const item of candidates) {
    const id = item.preservedId || allocateNextDocId(nextNumbers, item.category, item.subtype);
    const existingEntry = existingRegistry[id] || null;
    const entryShape = deriveEntryShape(id, item, existingEntry);
    const entry = {
      path: item.relPath,
      title: item.title,
      category: entryShape.category,
    };
    if (entryShape.category === 'server') {
      entry.subtype = entryShape.subtype || item.subtype || 'other';
    }
    registry[id] = entry;
  }

  if (warnings.length) {
    console.warn(`⚠️  doc-id preserve warnings (${warnings.length}):`);
    warnings.slice(0, 20).forEach((warning) => console.warn(`   ${warning}`));
    if (warnings.length > 20) {
      console.warn(`   ... and ${warnings.length - 20} more`);
    }
  }

  return registry;
}

function verifyRegistry() {
  if (!fs.existsSync(REGISTRY_JSON)) {
    console.error('Registry not found. Run without --verify first.');
    process.exit(1);
  }

  const { registry } = registryStore.loadDocIdRegistryRaw();
  const errors = [];
  const warnings = [];
  const seenIds = new Set();
  const seenPaths = new Set();

  for (const [id, data] of Object.entries(registry)) {
    if (seenIds.has(id)) errors.push(`Duplicate doc_id: ${id}`);
    if (seenPaths.has(data.path)) errors.push(`Duplicate path: ${data.path} (${id})`);
    seenIds.add(id);
    seenPaths.add(data.path);

    // Validate doc_id format (must parse cleanly)
    const parsed = parseDocIdMeta(id);
    if (!parsed) {
      errors.push(`Invalid doc_id format (does not match schema): ${id}`);
      continue;
    }
    if (parsed.number > 9999) {
      errors.push(`doc_id exceeds 4-digit limit: ${id} (number=${parsed.number}) — run a clean rebuild after fixing scan exclusions`);
    }

    // Warn about paths that are inside excluded subtrees
    const absPath = path.join(ROOT, data.path).replace(/\\/g, '/');
    if (isInSkippedSubtree(absPath)) {
      warnings.push(`Registered path is inside an excluded subtree: ${data.path} (${id})`);
    }

    const fullPath = path.join(ROOT, data.path);
    if (!fs.existsSync(fullPath)) {
      errors.push(`File not found: ${data.path} (${id})`);
      continue;
    }

    const content = fs.readFileSync(fullPath, 'utf8');
    const hasId = content.includes(`doc_id: ${id}`) || content.includes(`doc_id : ${id}`);
    if (!hasId) {
      warnings.push(`Missing injected doc_id in: ${data.path} (${id})`);
    }
  }

  if (errors.length) {
    console.error(`\n❌ ${errors.length} error(s):`);
    errors.forEach((error) => console.error(`   ${error}`));
  }
  if (warnings.length) {
    console.warn(`\n⚠️  ${warnings.length} warning(s) — files not yet injected:`);
    warnings.slice(0, 20).forEach((warning) => console.warn(`   ${warning}`));
    if (warnings.length > 20) {
      console.warn(`   ... and ${warnings.length - 20} more`);
    }
  }
  if (!errors.length && !warnings.length) {
    console.log(`✅ Registry OK — ${seenIds.size} entries, all files have doc_id.`);
  }

  return errors.length === 0;
}

async function renumberFile(filePath) {
  const absPath = path.resolve(filePath);
  if (!fs.existsSync(absPath)) {
    console.error(`File not found: ${filePath}`);
    process.exit(1);
  }
  const relPath = path.relative(ROOT, absPath).replace(/\\/g, '/');
  const classified = parseCategoryToken(classify(relPath));

  return registryQueue.runQueuedRegistryWrite({ action: 'renumber', path: relPath }, async () => {
    const current = registryStore.loadDocIdRegistryRaw();
    const registry = { ...current.registry };
    const oldId = Object.keys(registry).find((id) => registry[id] && registry[id].path === relPath);
    if (!oldId) {
      console.error(`Not registered: ${relPath}. Use --assign instead.`);
      process.exit(1);
    }
    const oldEntry = registry[oldId];
    delete registry[oldId];

    const { allocationRegistry } = registryWithAllocationFloor(registry, [oldId]);
    const assignment = documentIndexAdapter.assignId(relPath, classified, allocationRegistry);
    const newId = assignment.id;
    registry[newId] = oldEntry;
    writeRegistry(registry, {
      generatedDate: new Date().toISOString().split('T')[0],
      writeMd: false,
    });
    writeServerDocsReference(registry);
    const injectResult = injectDocId(absPath, newId, false);
    allocationGuard.reserveDocId(ROOT, { id: newId, path: relPath });

    console.log(`✅ Renumbered: ${oldId} → ${newId}`);
    console.log(`   Path:     ${relPath}`);
    console.log(`   Inject:   ${injectResult}`);
    console.log('   Update any references to the old doc_id in documents you changed.');
    return newId;
  });
}

function checkCollisionsCommand(baseArg) {
  const baseRef = baseArg || allocationGuard.resolveBaseRef(ROOT);
  if (!baseRef) {
    console.error('❌ Base ref unavailable. Fetch origin/master or pass --base <ref>.');
    process.exit(1);
  }
  const report = allocationGuard.checkCollisions(ROOT, baseRef);
  if (report.ok) {
    console.log(`✅ No new doc_id collisions against ${baseRef}.`);
    return true;
  }
  console.error(`❌ ${report.errors.length} doc_id collision(s) against ${baseRef}:`);
  report.errors.forEach((message) => console.error(`   ${message}`));
  if (report.suggestions.length) {
    console.error(`   Next free id(s): ${report.suggestions.join(', ')}`);
  }
  console.error('   Fix: node tools_node/doc-id-registry.js --renumber <path-of-your-new-doc>');
  process.exitCode = 1;
  return false;
}

async function assignFile(filePath) {
  const absPath = path.resolve(filePath);
  if (!fs.existsSync(absPath)) {
    console.error(`File not found: ${filePath}`);
    process.exit(1);
  }
  if (!fs.existsSync(REGISTRY_JSON)) {
    console.error('Registry not found. Run node tools_node/doc-id-registry.js first.');
    process.exit(1);
  }

  const relPath = path.relative(ROOT, absPath).replace(/\\/g, '/');
  const classified = parseCategoryToken(classify(relPath));
  const optimisticCurrent = registryStore.loadDocIdRegistryRaw();
  const optimistic = previewAssignment(optimisticCurrent.registry || {}, relPath, classified);

  return registryQueue.runQueuedRegistryWrite({
    action: 'assign',
    path: relPath,
    optimisticId: optimistic.id,
  }, async () => {
    const current = registryStore.loadDocIdRegistryRaw();
    const registry = { ...current.registry };

    const assignment = documentIndexAdapter.assignId(relPath, classified, registryWithAllocationFloor(registry).allocationRegistry);
    if (assignment.reason === 'already-registered') {
      console.log(`Already registered: ${relPath} → ${assignment.id}`);
      const syncResult = injectDocId(absPath, assignment.id, false);
      console.log(`   Sync:     ${syncResult}`);
      if (optimistic.id && optimistic.id !== assignment.id) {
        console.log(`   Queue:    predicted ${optimistic.id}, observed ${assignment.id} after waiting for earlier writes`);
      }
      return assignment.id;
    }

    const newId = assignment.id;
    const title = readTitle(absPath);
    const entry = {
      path: relPath,
      title,
      category: classified.category,
    };
    if (classified.category === 'server') {
      entry.subtype = classified.subtype || 'other';
    }

    registry[newId] = entry;
    writeRegistry(registry, {
      generatedDate: new Date().toISOString().split('T')[0],
      writeMd: false,
    });
    writeServerDocsReference(registry);

    const injectResult = injectDocId(absPath, newId, false);
    allocationGuard.reserveDocId(ROOT, { id: newId, path: relPath });

    console.log(`✅ Assigned: ${newId}`);
    console.log(`   Path:     ${relPath}`);
    console.log(`   Title:    ${title}`);
    console.log(`   Category: ${CAT_LABEL[classified.category]}${classified.category === 'server' ? ` (${entry.subtype})` : ''}`);
    console.log(`   Inject:   ${injectResult}`);
    if (optimistic.id && optimistic.id !== newId) {
      console.log(`   Queue:    predicted ${optimistic.id}, final ${newId} after earlier writes were applied`);
    }
    console.log('');
    console.log('   Rebuild registry.md to reflect changes:');
    console.log('   node tools_node/doc-id-registry.js');
    return newId;
  });
}

async function reshardCurrentRegistry() {
  if (!fs.existsSync(REGISTRY_JSON)) {
    console.error('Registry not found. Run node tools_node/doc-id-registry.js first.');
    process.exit(1);
  }

  await registryQueue.runQueuedRegistryWrite({
    action: 'reshard-current',
  }, async () => {
    const current = registryStore.loadDocIdRegistryRaw();
    writeRegistry(current.registry, {
      generatedDate: current.generated || new Date().toISOString().split('T')[0],
      writeMd: true,
    });
    writeServerDocsReference(current.registry);
    console.log('✅ Resharded current doc-id registry without rescanning markdown files.');
  });
}

async function rebuildRegistryFromScan() {
  await registryQueue.runQueuedRegistryWrite({
    action: 'full-rebuild',
    preserveExistingId: true,
  }, async () => {
    console.log('🔍 Scanning and classifying .md files...');
    console.log('');
    const registry = buildRegistry();

    const catCounts = {};
    for (const [, data] of Object.entries(registry)) {
      catCounts[data.category] = (catCounts[data.category] || 0) + 1;
    }
    const total = Object.values(catCounts).reduce((sum, count) => sum + count, 0);

    console.log('📊 Classification summary:');
    for (const [category, prefix, label] of CATEGORIES) {
      const count = catCounts[category] || 0;
      console.log(`   ${prefix.padEnd(18)} (${label}): ${count}`);
    }
    console.log(`   ${'TOTAL'.padEnd(18)}: ${total}`);
    console.log('');

    writeRegistry(registry);
    writeServerDocsReference(registry);
    console.log('');
    console.log('✅ Generated: docs/doc-id-registry.json');
    console.log('✅ Generated: docs/doc-id-registry.md');
    console.log(`✅ Entries:   ${Object.keys(registry).length}`);
  });
}

const args = process.argv.slice(2);

async function main() {
  if (args[0] === '--verify') {
    verifyRegistry();
    return;
  }

  if (args[0] === '--reshard-current') {
    await reshardCurrentRegistry();
    return;
  }

  if (args[0] === '--assign') {
    if (!args[1]) {
      console.error('Usage: node tools_node/doc-id-registry.js --assign <path>');
      process.exit(1);
    }
    await assignFile(args[1]);
    return;
  }

  if (args[0] === '--renumber') {
    if (!args[1]) {
      console.error('Usage: node tools_node/doc-id-registry.js --renumber <path>');
      process.exit(1);
    }
    await renumberFile(args[1]);
    return;
  }

  if (args[0] === '--check-collisions') {
    const baseIndex = args.indexOf('--base');
    checkCollisionsCommand(baseIndex >= 0 ? args[baseIndex + 1] : null);
    return;
  }

  await rebuildRegistryFromScan();
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
}

module.exports = {
  classify,
  buildRegistry,
  injectDocId,
  assignFile,
  renumberFile,
  checkCollisionsCommand,
  verifyRegistry,
  reshardCurrentRegistry,
  parseDocIdMeta,
  main,
};
