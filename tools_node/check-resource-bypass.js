#!/usr/bin/env node
/**
 * check-resource-bypass.js — 擋「新增」繞過資源管理器的寫法（接口見 assets/scripts/core/systems/ResourceScope.ts）。
 * 既有的不擋；基準逐檔記錄，只准減不准增（做法同 check-ui-selfdraw.js）。
 *
 *   node tools_node/check-resource-bypass.js            檢查，有新增 exit 1
 *   node tools_node/check-resource-bypass.js --update   基準往下調；有新增時拒絕
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { stripComments } = require('./check-api-bypass');

const ROOT = path.resolve(__dirname, '..');
const BASELINE = path.join(__dirname, 'resource-bypass-baseline.json');
const SCAN_DIR = 'assets/scripts';
/** 管理器本體 */
const ALLOW = new Set([
  'assets/scripts/core/systems/ResourceManager.ts',
  'assets/scripts/core/systems/ResourceLegacyBackend.ts',
  'assets/scripts/core/systems/ResourceFinalBackend.ts',
  'assets/scripts/core/systems/PoolSystem.ts',
]);

const RULES = [
  { id: 'L1', desc: '直接 resources.load', re: /\bresources\s*\??\.\s*(?:load|loadDir|preload|preloadDir)\s*(?:<[^()]*>)?\s*\(/g },
  { id: 'L2', desc: '直接 assetManager／分包 load', re: /\b(?:assetManager\s*\??\.\s*(?:load\w*|preload\w*)|\w*[Bb]undle\w*\s*[?!]?\.\s*(?:load|loadDir|preload|preloadDir))\s*(?:<[^()]*>)?\s*\(/g },
  { id: 'R1', desc: '自己 addRef', re: /\.\s*addRef\s*\??\.?\s*\(/g },
  { id: 'R2', desc: '自己 decRef', re: /\.\s*decRef\s*\??\.?\s*\(/g },
  { id: 'R3', desc: '自己 releaseAsset', re: /\.\s*releaseAsset\s*\??\.?\s*\(/g },
  { id: 'N1', desc: '自建 NodePool', re: /\bnew\s+NodePool\b/g },
];

function scanSource(source) {
  const code = stripComments(source);
  const out = {};
  for (const rule of RULES) {
    const n = (code.match(rule.re) || []).length;
    if (n > 0) out[rule.id] = n;
  }
  return out;
}

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

function scanProject() {
  const result = {};
  for (const file of walk(path.join(ROOT, SCAN_DIR), [])) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    if (ALLOW.has(rel)) continue;
    const counts = scanSource(fs.readFileSync(file, 'utf8'));
    if (Object.keys(counts).length > 0) result[rel] = counts;
  }
  return result;
}

function compare(current, base) {
  const added = [];
  const reduced = [];
  for (const file of new Set([...Object.keys(current), ...Object.keys(base)])) {
    for (const { id } of RULES) {
      const now = (current[file] || {})[id] || 0;
      const was = (base[file] || {})[id] || 0;
      if (now > was) added.push({ file, id, was, now });
      else if (now < was) reduced.push({ file, id, was, now });
    }
  }
  return { added, reduced };
}

function main(argv) {
  const baseline = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : null;
  const current = scanProject();
  const { added, reduced } = compare(current, baseline ? baseline.perFile : {});
  const line = (x) => `  ${x.file}  [${x.id} ${RULES.find((r) => r.id === x.id).desc}]  ${x.was} -> ${x.now}`;
  if (argv.includes('--update')) {
    if (baseline && added.length > 0) {
      console.error(`[resource-bypass] 拒絕更新，有新增：\n${added.map(line).join('\n')}`);
      return 1;
    }
    const perFile = Object.fromEntries(Object.keys(current).sort().map((k) => [k, current[k]]));
    const comment = '繞過資源管理器的待搬名單（check-resource-bypass.js）。只准往下調。';
    fs.writeFileSync(BASELINE, `${JSON.stringify({ $comment: comment, perFile }, null, 2)}\n`, 'utf8');
    console.log(`[resource-bypass] 基準已寫入：${Object.keys(perFile).length} 檔`);
    return 0;
  }
  if (!baseline) {
    console.error('[resource-bypass] 找不到 tools_node/resource-bypass-baseline.json');
    return 1;
  }
  if (added.length > 0) {
    console.error(`[resource-bypass] 失敗，新增了繞過資源管理器的寫法：\n${added.map(line).join('\n')}`);
    console.error('改用 services().resource.scope(...)，接口見 assets/scripts/core/systems/ResourceScope.ts。');
    return 1;
  }
  console.log(`[resource-bypass] 通過，沒有新增${reduced.length > 0 ? `；減少 ${reduced.length} 處，請執行 --update 下調基準` : ''}`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { scanSource, scanProject, compare, RULES };
