/**
 * doc-id-entry-store.js (PROG-2-11156)
 *
 * One file per registry entry:
 *   docs/doc-id-registry-entries/<category>/<first two digits>/<doc_id>.json
 * New registrations are written here so parallel branches stop editing the same
 * lines. Legacy shards stay frozen and are read together with these files.
 * The file name is the doc_id, so two branches taking the same id get a git
 * add/add conflict.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const POLICY = require('./doc-id-allocation-policy.json');

const ENTRY_ID_RE = /^doc_(server_[a-z]+|[a-z]+)_(\d{4})$/i;
const SOURCE_CONFLICT_CODE = 'DOC_ID_SOURCE_CONFLICT';

function normalizePath(value) {
  return String(value || '').replace(/\\/g, '/');
}

function entryRelPath(docId, entryDir = POLICY.entryDir) {
  const match = ENTRY_ID_RE.exec(String(docId || ''));
  if (!match) throw new Error(`Invalid doc_id for an entry file: ${docId}`);
  const category = match[1].startsWith('server_') ? 'server' : match[1];
  return `${normalizePath(entryDir)}/${category}/${match[2].slice(0, 2)}/${docId}.json`;
}

/** doc_id named by an entry file path, or '' when the path is not an entry file. */
function idFromEntryPath(filePath) {
  const name = path.posix.basename(normalizePath(filePath));
  if (!name.endsWith('.json')) return '';
  const id = name.slice(0, -'.json'.length);
  return ENTRY_ID_RE.test(id) ? id : '';
}

function parseEntry(text, filePath) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`Unreadable doc-id entry file ${filePath}: ${error.message}`);
  }
  const id = idFromEntryPath(filePath);
  if (!raw || raw.id !== id || !raw.path) {
    throw new Error(`Invalid doc-id entry file ${filePath}: "id" must match the file name and "path" is required.`);
  }
  const record = {
    id,
    path: normalizePath(raw.path),
    title: String(raw.title || '').trim(),
    category: String(raw.category || '').trim(),
  };
  if (raw.subtype) record.subtype = String(raw.subtype).trim();
  return record;
}

function sortById(records) {
  return records.sort((left, right) => left.id.localeCompare(right.id));
}

/** Entry records in the working tree of `root`. */
function readEntries(root, entryDir = POLICY.entryDir) {
  const records = [];
  if (!entryDir) return records;
  const walk = (relDir) => {
    const absDir = path.join(root, relDir);
    if (!fs.existsSync(absDir)) return;
    for (const item of fs.readdirSync(absDir, { withFileTypes: true })) {
      const rel = `${relDir}/${item.name}`;
      if (item.isDirectory()) walk(rel);
      else if (idFromEntryPath(rel)) records.push(parseEntry(fs.readFileSync(path.join(root, rel), 'utf8'), rel));
    }
  };
  walk(normalizePath(entryDir));
  return sortById(records);
}

/** Entry file paths at a git ref (names only), or null when the ref is unreadable. */
function listEntryFilesAtRef(root, ref, entryDir = POLICY.entryDir, options = {}) {
  if (!entryDir) return [];
  const result = cp.spawnSync('git', ['-c', 'core.quotepath=off', 'ls-tree', '-r', '--name-only', ref, '--', `${normalizePath(entryDir)}/`], {
    cwd: root, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: options.timeout, windowsHide: true,
  });
  if (result.status !== 0) return null;
  return result.stdout.split('\n').map((line) => line.trim()).filter(idFromEntryPath);
}

/** Entry records at a git ref, read with a single `git cat-file --batch`. */
function readEntriesAtRef(root, ref, entryDir = POLICY.entryDir) {
  const files = listEntryFilesAtRef(root, ref, entryDir);
  if (files === null) return null;
  if (!files.length) return [];
  const result = cp.spawnSync('git', ['cat-file', '--batch'], {
    cwd: root,
    input: files.map((file) => `${ref}:${file}\n`).join(''),
    maxBuffer: 512 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.status !== 0) throw new Error(`git cat-file failed while reading doc-id entries at ${ref}`);
  const output = result.stdout;
  let offset = 0;
  return sortById(files.map((file) => {
    const headerEnd = output.indexOf(0x0a, offset);
    const size = Number(output.slice(offset, headerEnd).toString('utf8').split(' ')[2]);
    if (!Number.isFinite(size)) throw new Error(`Cannot read doc-id entry ${file} at ${ref}`);
    const text = output.slice(headerEnd + 1, headerEnd + 1 + size).toString('utf8');
    offset = headerEnd + 1 + size + 1;
    return parseEntry(text, file);
  }));
}

function serializeEntry(record) {
  const ordered = { id: record.id, path: normalizePath(record.path), title: String(record.title || '').trim(), category: record.category };
  if (record.subtype) ordered.subtype = record.subtype;
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

/** Write one entry file; returns false when it already has the same content. */
function writeEntry(root, record, entryDir = POLICY.entryDir) {
  const target = path.join(root, entryRelPath(record.id, entryDir));
  const content = serializeEntry(record);
  if (fs.existsSync(target) && fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') === content) return false;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temp = `${target}.tmp-${process.pid}`;
  fs.writeFileSync(temp, content, 'utf8');
  fs.renameSync(temp, target);
  return true;
}

function removeEntry(root, docId, entryDir = POLICY.entryDir) {
  fs.rmSync(path.join(root, entryRelPath(docId, entryDir)), { force: true });
}

/**
 * Legacy shard records plus entry records. The same id with the same path is one
 * record (the legacy one); the same id with different paths is an error.
 */
function mergeSources(legacy, overlay) {
  const byId = new Map(legacy.map((record) => [record.id, record]));
  const conflicts = [];
  for (const record of overlay) {
    const existing = byId.get(record.id);
    if (!existing) byId.set(record.id, record);
    else if (normalizePath(existing.path) !== record.path) conflicts.push(`${record.id}: ${existing.path} (legacy shards) vs ${record.path} (entry file)`);
  }
  if (conflicts.length) {
    const error = new Error(`doc_id registered twice with different paths:\n  ${conflicts.join('\n  ')}\n`
      + 'Fix: delete the entry file of your new document, then run node tools_node/doc-id-registry.js --assign <path>.');
    error.code = SOURCE_CONFLICT_CODE;
    throw error;
  }
  return sortById([...byId.values()]);
}

module.exports = {
  SOURCE_CONFLICT_CODE,
  entryRelPath,
  idFromEntryPath,
  readEntries,
  listEntryFilesAtRef,
  readEntriesAtRef,
  serializeEntry,
  writeEntry,
  removeEntry,
  mergeSources,
};
